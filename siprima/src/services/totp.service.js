import { createCipheriv, createDecipheriv, createHash, randomBytes } from 'node:crypto';
import bcrypt from 'bcryptjs';
import QRCode from 'qrcode';
import { generateSecret, generateURI, verify } from 'otplib';
import { env } from '../config/env.js';
import { AppError } from '../utils/AppError.js';
import { cariHashUser } from '../repositories/user.repository.js';
import {
  aktifkanTotp,
  ambilTotpUser,
  catatTotpBerhasil,
  catatTotpGagal,
  cariRecoveryAktif,
  hapusChallengeUser,
  hapusRecoveryCodes,
  hitungRecoveryTersisa,
  nonaktifkanTotp,
  pakaiRecovery,
  resetTotpGagal,
  simpanRecoveryCodes,
  simpanSecretPending
} from '../repositories/totp.repository.js';

const ALGORITMA = 'aes-256-gcm';
const VERSI = 'v1';
const ALFABET_PEMULIHAN = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

export const totpAktif = () => env.TOTP_ENABLED;

export const pastikanTotpAktif = () => {
  if (!env.TOTP_ENABLED) {
    throw new AppError(400, 'TOTP_NONAKTIF', 'Autentikasi dua faktor sedang tidak aktif.');
  }
};

const kunciEnkripsi = () => {
  const mentah = String(env.TOTP_ENCRYPTION_KEY || '').trim();
  const kunci = /^[0-9a-fA-F]{64}$/.test(mentah)
    ? Buffer.from(mentah, 'hex')
    : Buffer.from(mentah, 'base64');
  if (kunci.length !== 32) {
    throw new AppError(
      500,
      'TOTP_KUNCI_TIDAK_VALID',
      'Kunci enkripsi TOTP tidak valid. Hubungi administrator.'
    );
  }
  return kunci;
};

export const enkripsiSecret = (secret) => {
  const iv = randomBytes(12);
  const cipher = createCipheriv(ALGORITMA, kunciEnkripsi(), iv);
  const terenkripsi = Buffer.concat([cipher.update(String(secret), 'utf8'), cipher.final()]);
  return [
    VERSI,
    iv.toString('base64'),
    cipher.getAuthTag().toString('base64'),
    terenkripsi.toString('base64')
  ].join(':');
};

export const dekripsiSecret = (teks) => {
  const bagian = String(teks || '').split(':');
  if (bagian.length !== 4 || bagian[0] !== VERSI) {
    throw new AppError(500, 'TOTP_SECRET_RUSAK', 'Secret autentikasi tidak dapat dibaca.');
  }
  try {
    const decipher = createDecipheriv(ALGORITMA, kunciEnkripsi(), Buffer.from(bagian[1], 'base64'));
    decipher.setAuthTag(Buffer.from(bagian[2], 'base64'));
    return Buffer.concat([
      decipher.update(Buffer.from(bagian[3], 'base64')),
      decipher.final()
    ]).toString('utf8');
  } catch {
    throw new AppError(500, 'TOTP_SECRET_RUSAK', 'Secret autentikasi tidak dapat dibaca.');
  }
};

export const buatSecret = () => generateSecret();

export const buatUri = ({ email, secret }) =>
  generateURI({ issuer: env.TOTP_ISSUER, label: String(email || ''), secret });

export const buatQr = (uri) =>
  QRCode.toDataURL(uri, { errorCorrectionLevel: 'M', margin: 1, width: 240 });

export const wajibTotp = (user = {}) => {
  if (!env.TOTP_ENABLED) return false;
  if (env.TOTP_ENFORCE === 'semua') return true;
  if (env.TOTP_ENFORCE === 'admin') {
    return user.role === 'admin' || Number(user.roleId ?? user.role_id) === 1;
  }
  return false;
};

export const verifikasiKode = async ({ secret, token, lastStep = null, epoch = null }) => {
  const kode = String(token || '').trim();
  if (!/^\d{6}$/.test(kode)) return { valid: false, timeStep: null };
  try {
    const opsi = {
      secret,
      token: kode,
      algorithm: 'sha1',
      digits: 6,
      period: 30,
      epochTolerance: 30
    };
    if (epoch !== null && epoch !== undefined) opsi.epoch = Number(epoch);
    if (lastStep !== null && lastStep !== undefined && lastStep !== '') {
      opsi.afterTimeStep = Number(lastStep);
    }
    const hasil = await verify(opsi);
    return {
      valid: Boolean(hasil?.valid),
      timeStep: hasil?.timeStep === undefined ? null : Number(hasil.timeStep)
    };
  } catch {
    return { valid: false, timeStep: null };
  }
};

export const buatRecoveryCodes = (jumlah = env.TOTP_RECOVERY_CODES) => {
  const daftar = [];
  for (let i = 0; i < jumlah; i += 1) {
    const acak = randomBytes(8);
    let teks = '';
    for (let j = 0; j < 8; j += 1) teks += ALFABET_PEMULIHAN[acak[j] % ALFABET_PEMULIHAN.length];
    daftar.push(`${teks.slice(0, 4)}-${teks.slice(4)}`);
  }
  return daftar;
};

export const hashRecoveryCode = (kode) =>
  createHash('sha256')
    .update(String(kode || '').replace(/[^A-Za-z0-9]/g, '').toUpperCase())
    .digest('hex');

const catatGagal = (userId) =>
  catatTotpGagal(userId, env.TOTP_MAX_ATTEMPTS, env.TOTP_LOCK_MINUTES);

export const mulaiEnrollment = async (user) => {
  pastikanTotpAktif();
  const data = await ambilTotpUser(user.id);
  if (!data) throw new AppError(404, 'PENGGUNA_TIDAK_DITEMUKAN', 'Pengguna tidak ditemukan.');
  if (data.totp_enabled) {
    throw new AppError(409, 'TOTP_SUDAH_AKTIF', 'Autentikasi dua faktor sudah aktif.');
  }

  const secret = buatSecret();
  await simpanSecretPending(user.id, enkripsiSecret(secret));
  const otpauthUri = buatUri({ email: data.email, secret });
  return { secret, otpauthUri, qrDataUrl: await buatQr(otpauthUri) };
};

export const konfirmasiEnrollment = async (userId, kode) => {
  pastikanTotpAktif();
  const data = await ambilTotpUser(userId);
  if (!data) throw new AppError(404, 'PENGGUNA_TIDAK_DITEMUKAN', 'Pengguna tidak ditemukan.');
  if (data.totp_enabled) {
    throw new AppError(409, 'TOTP_SUDAH_AKTIF', 'Autentikasi dua faktor sudah aktif.');
  }
  if (!data.totp_secret_enc) {
    throw new AppError(400, 'TOTP_BELUM_DIMULAI', 'Mulai pendaftaran autentikasi dua faktor terlebih dahulu.');
  }

  const secret = dekripsiSecret(data.totp_secret_enc);
  const hasil = await verifikasiKode({ secret, token: kode, lastStep: null });
  if (!hasil.valid) {
    await catatGagal(userId);
    throw new AppError(400, 'KODE_TOTP_SALAH', 'Kode autentikasi salah. Periksa waktu di ponsel Anda.');
  }

  const tersimpan = await aktifkanTotp(userId, hasil.timeStep);
  if (!tersimpan) {
    throw new AppError(409, 'TOTP_GAGAL_DIAKTIFKAN', 'Autentikasi dua faktor gagal diaktifkan.');
  }

  const kodePemulihan = buatRecoveryCodes();
  await simpanRecoveryCodes(userId, kodePemulihan.map(hashRecoveryCode));
  return kodePemulihan;
};

export const verifikasiLoginTotp = async (userId, kode) => {
  pastikanTotpAktif();
  const data = await ambilTotpUser(userId);
  if (!data || !data.totp_enabled || !data.totp_secret_enc) {
    throw new AppError(400, 'TOTP_TIDAK_AKTIF', 'Autentikasi dua faktor tidak aktif untuk akun ini.');
  }
  if (data.terkunci) {
    throw new AppError(
      429,
      'TOTP_TERKUNCI',
      'Terlalu banyak percobaan kode. Coba lagi setelah beberapa menit.'
    );
  }

  const secret = dekripsiSecret(data.totp_secret_enc);
  const hasil = await verifikasiKode({ secret, token: kode, lastStep: data.totp_last_step });
  if (!hasil.valid) {
    await catatGagal(userId);
    throw new AppError(400, 'KODE_TOTP_SALAH', 'Kode autentikasi salah atau sudah dipakai.');
  }

  const tersimpan = await catatTotpBerhasil(userId, hasil.timeStep);
  if (!tersimpan) {
    throw new AppError(400, 'KODE_TOTP_DIPAKAI', 'Kode sudah dipakai. Tunggu kode berikutnya.');
  }
};

export const verifikasiRecoveryTotp = async (userId, kode) => {
  pastikanTotpAktif();
  const data = await ambilTotpUser(userId);
  if (!data || !data.totp_enabled) {
    throw new AppError(400, 'TOTP_TIDAK_AKTIF', 'Autentikasi dua faktor tidak aktif untuk akun ini.');
  }
  if (data.terkunci) {
    throw new AppError(
      429,
      'TOTP_TERKUNCI',
      'Terlalu banyak percobaan kode. Coba lagi setelah beberapa menit.'
    );
  }

  const row = await cariRecoveryAktif(userId, hashRecoveryCode(kode));
  if (!row) {
    await catatGagal(userId);
    throw new AppError(400, 'KODE_PEMULIHAN_SALAH', 'Kode pemulihan salah atau sudah dipakai.');
  }

  const terpakai = await pakaiRecovery(row.id);
  if (!terpakai.affectedRows) {
    await catatGagal(userId);
    throw new AppError(400, 'KODE_PEMULIHAN_SALAH', 'Kode pemulihan salah atau sudah dipakai.');
  }
  await resetTotpGagal(userId);
};

const pastikanSandi = async (userId, sandi) => {
  const hash = await cariHashUser(userId);
  if (!hash || !(await bcrypt.compare(String(sandi || ''), hash))) {
    throw new AppError(400, 'SANDI_SALAH', 'Kata sandi tidak sesuai.');
  }
};

export const nonaktifkanTotpSendiri = async (userId, { password, code }) => {
  pastikanTotpAktif();
  const data = await ambilTotpUser(userId);
  if (!data || !data.totp_enabled || !data.totp_secret_enc) {
    throw new AppError(400, 'TOTP_TIDAK_AKTIF', 'Autentikasi dua faktor tidak aktif untuk akun ini.');
  }
  // Jangan izinkan mematikan 2FA bila kebijakan mewajibkannya.
  if (wajibTotp({ role: data.role, roleId: data.role_id })) {
    throw new AppError(
      409,
      'TOTP_WAJIB',
      'Autentikasi dua faktor diwajibkan untuk akun ini dan tidak dapat dinonaktifkan.'
    );
  }
  await pastikanSandi(userId, password);

  const secret = dekripsiSecret(data.totp_secret_enc);
  // Pakai lastStep agar kode yang baru dipakai untuk login tidak bisa dipakai
  // ulang untuk mematikan 2FA.
  const hasil = await verifikasiKode({ secret, token: code, lastStep: data.totp_last_step });
  if (!hasil.valid) {
    await catatGagal(userId);
    throw new AppError(400, 'KODE_TOTP_SALAH', 'Kode autentikasi salah atau sudah dipakai.');
  }

  await nonaktifkanTotp(userId);
  await hapusRecoveryCodes(userId);
  await hapusChallengeUser(userId);
};

export const regenerateRecoveryCodes = async (userId, password) => {
  pastikanTotpAktif();
  const data = await ambilTotpUser(userId);
  if (!data || !data.totp_enabled) {
    throw new AppError(400, 'TOTP_TIDAK_AKTIF', 'Autentikasi dua faktor tidak aktif untuk akun ini.');
  }
  await pastikanSandi(userId, password);
  const kodePemulihan = buatRecoveryCodes();
  await simpanRecoveryCodes(userId, kodePemulihan.map(hashRecoveryCode));
  return kodePemulihan;
};

export const statusTotp = async (userId) => {
  // Jangan menyentuh tabel TOTP saat fitur dimatikan, supaya aplikasi tetap
  // berjalan normal meski migration 015 belum dijalankan.
  if (!env.TOTP_ENABLED) {
    return { featureEnabled: false, enabled: false, enforced: false, recoveryCodesLeft: 0 };
  }
  const data = await ambilTotpUser(userId);
  return {
    featureEnabled: true,
    enabled: Boolean(data?.totp_enabled),
    enforced: Boolean(data && wajibTotp({ role: data.role, roleId: data.role_id })),
    recoveryCodesLeft: await hitungRecoveryTersisa(userId)
  };
};
