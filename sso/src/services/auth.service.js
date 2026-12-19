import { env } from '../config/env.js';
import { AppError } from '../utils/AppError.js';
import { buatPembatas } from '../utils/rateLimit.js';
import {
  DUMMY_PASSWORD_HASH,
  dekripsi,
  hashPassword,
  verifikasiPassword
} from '../utils/crypto.js';
import {
  aktifkanTotp,
  cariUserByEmail,
  cariUserById,
  cariUserLoginById,
  catatTotpBerhasil,
  catatTotpGagal,
  nonaktifkanTotp,
  normalisasiEmail,
  perbaruiLoginTerakhir,
  perbaruiSandiUser,
  resetGagalTotp,
  simpanPendingTotp
} from '../repositories/user.repository.js';
import {
  buatSesi,
  cabutSesi,
  cabutSesiSelain,
  cariSesiAktif
} from '../repositories/session.repository.js';
import { aksesBidangUser, izinUser, peranGlobalUser, peranUser } from '../repositories/rbac.repository.js';
import { bidangUser } from '../repositories/bidang.repository.js';
import {
  buatChallenge,
  cariChallenge,
  hapusRecoveryCodes,
  hitungRecoveryAktif,
  pakaiRecoveryCode,
  simpanRecoveryCodes,
  tambahPercobaanChallenge,
  tandaiChallengeDipakai
} from '../repositories/totp.repository.js';
import { catatAudit } from '../repositories/audit.repository.js';
import {
  buatQr,
  buatRecoveryCodes,
  buatSecret,
  buatUri,
  dekripsiSecret,
  enkripsiSecret,
  hashRecoveryCode,
  pastikanTotpAktif,
  totpAktif,
  verifikasiKode
} from './totp.service.js';

const pembatasLogin = buatPembatas({
  windowMs: env.loginRateWindowMs,
  max: env.loginRateMax
});

const pembatasOtp = buatPembatas({
  windowMs: env.loginRateWindowMs,
  max: env.totpRateMax
});

export { totpAktif };

const kunciLogin = (email, ip) => `${ip || ''}|${normalisasiEmail(email)}`;

const pesanLoginGagal = 'Email atau kata sandi salah.';

// Memverifikasi email + kata sandi saja. Tidak membuat sesi dan tidak
// memeriksa/menampilkan apa pun tentang TOTP sebelum kata sandi benar.
export const autentikasiPassword = async ({ email, password }, meta = {}) => {
  const emailBersih = normalisasiEmail(email);
  const sandi = String(password || '');

  if (!emailBersih || !sandi) {
    throw new AppError(400, 'INPUT_TIDAK_LENGKAP', 'Email dan kata sandi wajib diisi.');
  }
  if (sandi.length > 200 || emailBersih.length > 255) {
    throw new AppError(400, 'INPUT_TIDAK_VALID', 'Email atau kata sandi tidak valid.');
  }

  const kunci = kunciLogin(emailBersih, meta.ip);
  const batas = pembatasLogin.cek(kunci);
  if (!batas.boleh) {
    throw new AppError(
      429,
      'TERLALU_BANYAK_PERCOBAAN',
      `Terlalu banyak percobaan masuk. Coba lagi dalam ${batas.sisaDetik} detik.`
    );
  }

  const user = await cariUserByEmail(emailBersih);
  if (!user) {
    // Samakan biaya verifikasi agar email tidak mudah ditebak dari waktu respons.
    await verifikasiPassword(sandi, DUMMY_PASSWORD_HASH);
    pembatasLogin.tambah(kunci);
    throw new AppError(401, 'LOGIN_GAGAL', pesanLoginGagal);
  }

  const cocok = await verifikasiPassword(sandi, user.password_hash);
  if (!cocok || !user.aktif) {
    pembatasLogin.tambah(kunci);
    throw new AppError(401, 'LOGIN_GAGAL', pesanLoginGagal);
  }

  pembatasLogin.hapus(kunci);
  return user;
};

export const selesaikanLogin = async (user, meta = {}, aksi = 'login.password') => {
  const sessionToken = await buatSesi(user.id, meta);
  await perbaruiLoginTerakhir(user.id);
  await catatAudit({
    userId: user.id,
    email: user.email,
    aksi,
    detail: `Masuk sebagai ${user.role || 'user'}`,
    ...meta
  });
  return { user, sessionToken };
};

export const buatTantanganLogin = async (user, meta = {}) => {
  const challenge = await buatChallenge(
    user.id,
    'login',
    env.challengeTtlMenit * 60,
    meta
  );
  return { challengeToken: challenge.token, expiresSeconds: challenge.expiresSeconds };
};

export const verifikasiLangkahKedua = async ({ challengeToken, code, mode }, meta = {}) => {
  const kunciIp = `otp|${meta.ip || ''}`;
  const batas = pembatasOtp.cek(kunciIp);
  if (!batas.boleh) {
    throw new AppError(
      429,
      'TERLALU_BANYAK_PERCOBAAN',
      `Terlalu banyak percobaan kode. Coba lagi dalam ${batas.sisaDetik} detik.`
    );
  }

  const kode = String(code || '').trim();
  if (mode === 'totp' && !/^\d{6}$/.test(kode)) {
    throw new AppError(400, 'KODE_TIDAK_VALID', 'Masukkan 6 digit kode autentikator.');
  }
  if (mode === 'recovery' && kode.replace(/[^A-Za-z0-9]/g, '').length < 8) {
    throw new AppError(400, 'KODE_TIDAK_VALID', 'Masukkan kode pemulihan yang valid.');
  }
  if (!['totp', 'recovery'].includes(mode)) {
    throw new AppError(400, 'MODE_TIDAK_VALID', 'Metode verifikasi tidak dikenal.');
  }

  const challenge = await cariChallenge(challengeToken, 'login');
  if (!challenge) {
    throw new AppError(
      401,
      'TANTANGAN_TIDAK_VALID',
      'Sesi verifikasi tidak valid atau sudah kedaluwarsa. Silakan masuk ulang.'
    );
  }

  const user = await cariUserLoginById(challenge.user_id);
  if (!user || !user.aktif) {
    throw new AppError(
      401,
      'TANTANGAN_TIDAK_VALID',
      'Sesi verifikasi tidak valid atau sudah kedaluwarsa. Silakan masuk ulang.'
    );
  }

  if (user.totp_terkunci) {
    throw new AppError(
      429,
      'TOTP_TERKUNCI',
      'Terlalu banyak percobaan kode. Coba lagi setelah beberapa menit.'
    );
  }

  if (!totpAktif() || !user.totp_enabled || !user.totp_secret_enc) {
    throw new AppError(400, 'TOTP_TIDAK_AKTIF', 'Autentikasi dua faktor tidak aktif untuk akun ini.');
  }

  let berhasil = false;
  if (mode === 'totp') {
    const secret = dekripsiSecret(user.totp_secret_enc);
    const hasil = await verifikasiKode({
      secret,
      token: kode,
      lastStep: user.totp_last_step
    });
    if (hasil.valid) {
      await catatTotpBerhasil(user.id, hasil.timeStep);
      berhasil = true;
    }
  } else {
    const hash = hashRecoveryCode(kode);
    if (await pakaiRecoveryCode(user.id, hash)) {
      await resetGagalTotp(user.id);
      berhasil = true;
    }
  }

  if (!berhasil) {
    pembatasOtp.tambah(kunciIp);
    await catatTotpGagal(user.id, env.totpMaxAttempts, env.totpLockMenit * 60);
    await tambahPercobaanChallenge(challenge.id);
    const masihAda = await cariChallenge(challengeToken, 'login');
    if (!masihAda) {
      throw new AppError(
        429,
        'TERLALU_BANYAK_PERCOBAAN',
        'Terlalu banyak percobaan kode. Silakan masuk ulang.'
      );
    }
    throw new AppError(
      401,
      mode === 'totp' ? 'KODE_TOTP_SALAH' : 'KODE_PEMULIHAN_SALAH',
      mode === 'totp'
        ? 'Kode autentikator salah. Periksa waktu di ponsel Anda.'
        : 'Kode pemulihan salah atau sudah pernah dipakai.'
    );
  }

  await tandaiChallengeDipakai(challenge.id);
  pembatasOtp.hapus(kunciIp);

  const terkini = await cariUserById(user.id);
  return selesaikanLogin(
    terkini,
    meta,
    mode === 'totp' ? 'login.totp' : 'login.recovery'
  );
};

export const sesiSaatIni = async (token) => cariSesiAktif(token);

export const akhiriSesi = async (token, user = null, meta = {}) => {
  await cabutSesi(token);
  if (user) {
    await catatAudit({
      userId: user.id,
      email: user.email,
      aksi: 'logout',
      detail: 'Keluar dari SSO',
      ...meta
    });
  }
};

// ---------------------------------------------------------------------------
// Pengaturan 2FA dari halaman akun (hanya untuk pengguna yang sudah login).
// ---------------------------------------------------------------------------

export const mulaiAktivasiTotp = async (user, meta = {}) => {
  pastikanTotpAktif();
  const terkini = await cariUserById(user.id);
  if (!terkini || !terkini.aktif) {
    throw new AppError(401, 'SESI_TIDAK_VALID', 'Sesi tidak valid. Silakan masuk kembali.');
  }
  if (terkini.totp_enabled) {
    throw new AppError(409, 'TOTP_SUDAH_AKTIF', 'Autentikasi dua faktor sudah aktif.');
  }

  const secret = buatSecret();
  const pendingEnc = enkripsiSecret(secret);
  await simpanPendingTotp(terkini.id, pendingEnc);
  const otpauthUri = buatUri({ email: terkini.email, secret });
  const qrDataUrl = await buatQr(otpauthUri);
  await catatAudit({
    userId: terkini.id,
    email: terkini.email,
    aksi: 'totp.setup',
    detail: 'Memulai pendaftaran autentikator',
    ...meta
  });
  return { secret, otpauthUri, qrDataUrl };
};

export const konfirmasiAktivasiTotp = async (user, code, meta = {}) => {
  pastikanTotpAktif();
  const terkini = await cariUserById(user.id);
  if (!terkini || !terkini.aktif) {
    throw new AppError(401, 'SESI_TIDAK_VALID', 'Sesi tidak valid. Silakan masuk kembali.');
  }
  if (terkini.totp_enabled) {
    throw new AppError(409, 'TOTP_SUDAH_AKTIF', 'Autentikasi dua faktor sudah aktif.');
  }
  if (!terkini.totp_pending_enc) {
    throw new AppError(400, 'TOTP_BELUM_DIMULAI', 'Mulai pendaftaran autentikator terlebih dahulu.');
  }

  const secret = dekripsiSecret(terkini.totp_pending_enc);
  const hasil = await verifikasiKode({ secret, token: code, lastStep: null });
  if (!hasil.valid) {
    await catatTotpGagal(terkini.id, env.totpMaxAttempts, env.totpLockMenit * 60);
    throw new AppError(400, 'KODE_TOTP_SALAH', 'Kode autentikator salah. Periksa waktu di ponsel Anda.');
  }

  const aktif = await aktifkanTotp(terkini.id, terkini.totp_pending_enc, hasil.timeStep);
  if (!aktif.affectedRows) {
    throw new AppError(409, 'TOTP_GAGAL_DIAKTIFKAN', 'Autentikasi dua faktor gagal diaktifkan.');
  }

  const recoveryCodes = buatRecoveryCodes();
  await simpanRecoveryCodes(terkini.id, recoveryCodes.map(hashRecoveryCode));
  await catatAudit({
    userId: terkini.id,
    email: terkini.email,
    aksi: 'totp.activate',
    detail: 'Autentikasi dua faktor diaktifkan',
    ...meta
  });
  return { recoveryCodes };
};

export const nonaktifkanTotpSendiri = async (user, { password, code }, meta = {}) => {
  pastikanTotpAktif();
  const terkini = await cariUserById(user.id);
  if (!terkini || !terkini.aktif) {
    throw new AppError(401, 'SESI_TIDAK_VALID', 'Sesi tidak valid. Silakan masuk kembali.');
  }

  const cocok = await verifikasiPassword(password, terkini.password_hash);
  if (!cocok) {
    throw new AppError(401, 'SANDI_SALAH', 'Kata sandi salah.');
  }
  if (!terkini.totp_enabled || !terkini.totp_secret_enc) {
    throw new AppError(400, 'TOTP_TIDAK_AKTIF', 'Autentikasi dua faktor tidak aktif.');
  }

  const cek = await cariUserLoginById(terkini.id);
  if (cek?.totp_terkunci) {
    throw new AppError(429, 'TOTP_TERKUNCI', 'Terlalu banyak percobaan kode. Coba lagi nanti.');
  }

  const secret = dekripsiSecret(terkini.totp_secret_enc);
  const hasil = await verifikasiKode({ secret, token: code, lastStep: terkini.totp_last_step });
  if (!hasil.valid) {
    await catatTotpGagal(terkini.id, env.totpMaxAttempts, env.totpLockMenit * 60);
    throw new AppError(400, 'KODE_TOTP_SALAH', 'Kode autentikator salah.');
  }

  await nonaktifkanTotp(terkini.id);
  await hapusRecoveryCodes(terkini.id);
  await catatAudit({
    userId: terkini.id,
    email: terkini.email,
    aksi: 'totp.disable',
    detail: 'Autentikasi dua faktor dinonaktifkan sendiri',
    ...meta
  });
};

export const ringkasanAkun = async (user) => {
  const terkini = await cariUserById(user.id);
  const recoveryTersisa = terkini?.totp_enabled ? await hitungRecoveryAktif(terkini.id) : 0;
  const [peran, peranGlobal, izin, bidang, aksesBidang] = await Promise.all([
    peranUser(terkini.id),
    peranGlobalUser(terkini.id),
    izinUser(terkini.id),
    bidangUser(terkini.id),
    aksesBidangUser(terkini.id)
  ]);
  return {
    user: terkini,
    peran,
    peranGlobal,
    bidang,
    aksesBidang,
    izin,
    admin: peranGlobal.some((role) => role.slug === 'admin'),
    totpEnabled: Boolean(terkini?.totp_enabled),
    recoveryTersisa
  };
};

export const gantiSandiSendiri = async (
  user,
  { passwordLama, passwordBaru, passwordUlang },
  meta = {},
  tokenSesi = ''
) => {
  const terkini = await cariUserById(user.id);
  if (!terkini || !terkini.aktif) {
    throw new AppError(401, 'SESI_TIDAK_VALID', 'Sesi tidak valid. Silakan masuk kembali.');
  }
  const baru = String(passwordBaru || '');
  if (baru.length < 10 || baru.length > 200) {
    throw new AppError(400, 'SANDI_TIDAK_VALID', 'Kata sandi baru harus 10-200 karakter.');
  }
  if (baru !== String(passwordUlang || '')) {
    throw new AppError(400, 'KONFIRMASI_SANDI', 'Ulangi kata sandi baru dengan benar.');
  }
  const cocok = await verifikasiPassword(String(passwordLama || ''), terkini.password_hash);
  if (!cocok) {
    throw new AppError(401, 'SANDI_SALAH', 'Kata sandi saat ini salah.');
  }
  await perbaruiSandiUser(terkini.id, await hashPassword(baru));
  await cabutSesiSelain(terkini.id, tokenSesi);
  await catatAudit({
    userId: terkini.id,
    email: terkini.email,
    aksi: 'account.password_change',
    detail: 'Mengubah kata sandi sendiri',
    ...meta
  });
};

export { hashPassword, verifikasiPassword };
