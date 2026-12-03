import { randomBytes } from 'node:crypto';
import bcrypt from 'bcryptjs';
import { env } from '../config/env.js';
import { AKSI_AUDIT, PERAN } from '../constants/index.js';
import { hashSha256 } from '../utils/hash.js';
import { AppError, galatKonflik, galatLogin, galatSesi } from '../utils/AppError.js';
import { catatAudit } from '../repositories/audit.repository.js';
import { menuUntukProfil } from './menu.service.js';
import {
  cariHashUser,
  cariUser,
  cariUserByEmail,
  perbaruiLoginTerakhir,
  simpanUser,
  ubahSandi
} from '../repositories/user.repository.js';
import {
  buatReset,
  buatSesi,
  cabutSesi,
  cabutSesiUser,
  cariResetAktif,
  cariSesiAktif,
  rotasiSesi,
  tandaiResetDipakai
} from '../repositories/session.repository.js';
import {
  buatChallenge,
  cariChallenge,
  tambahPercobaanChallenge,
  tandaiChallengeDipakai
} from '../repositories/totp.repository.js';
import {
  konfirmasiEnrollment,
  mulaiEnrollment,
  nonaktifkanTotpSendiri,
  pastikanTotpAktif,
  regenerateRecoveryCodes,
  statusTotp,
  verifikasiLoginTotp,
  verifikasiRecoveryTotp,
  wajibTotp
} from './totp.service.js';

const tokenAcak = () => randomBytes(32).toString('hex');
const masaBerlaku = () => new Date(Date.now() + env.masaSesiMs);

export const profilPublik = (user) => ({
  id: user.id,
  uid: user.id,
  email: user.email,
  nama: user.nama,
  role: user.role,
  roleId: user.roleId ?? null,
  bidang: user.bidang,
  aksesData: user.aksesData === 'SEMUA' ? 'SEMUA' : 'SENDIRI',
  aktif: user.aktif,
  totpEnabled: Boolean(user.totpEnabled),
  izin: user.izin || []
});

// Sertakan pohon menu (parent/child) yang boleh dilihat sesuai izin profil.
const denganMenu = async (profile) => ({ ...profile, menu: await menuUntukProfil(profile) });

const buatSesiLogin = async (userId, { userAgent = '', ip = '' } = {}) => {
  const profil = await cariUser(userId);
  if (!profil || !profil.aktif) {
    throw galatLogin('Akun belum aktif atau profil belum disiapkan admin.');
  }

  const token = tokenAcak();
  await buatSesi({
    userId,
    tokenHash: hashSha256(token),
    userAgent,
    ip,
    expiresAt: masaBerlaku()
  });
  await perbaruiLoginTerakhir(userId);

  return {
    cookie: token,
    user: { id: profil.id, email: profil.email },
    profile: await denganMenu(profilPublik(profil))
  };
};

const buatTantangan = async (userId, purpose, { userAgent = '', ip = '' } = {}) => {
  const token = tokenAcak();
  const expiresAt = new Date(Date.now() + env.TOTP_CHALLENGE_TTL_MINUTES * 60000);
  await buatChallenge({
    userId,
    tokenHash: hashSha256(token),
    purpose,
    expiresAt,
    ip,
    userAgent
  });
  return { challengeToken: token, expiresAt: expiresAt.toISOString() };
};

const pastikanPercobaan = async (tantangan) => {
  if (Number(tantangan.attempts) >= env.TOTP_MAX_ATTEMPTS) {
    await tandaiChallengeDipakai(tantangan.id);
    throw new AppError(
      429,
      'TOTP_TERLALU_BANYAK',
      'Terlalu banyak percobaan. Ulangi proses masuk.'
    );
  }
  await tambahPercobaanChallenge(tantangan.id);
};

export const login = async ({ email, password }, meta = {}) => {
  const user = await cariUserByEmail(email);
  if (!user || !user.aktif) throw galatLogin();
  const cocok = await bcrypt.compare(password, user.passwordHash);
  if (!cocok) throw galatLogin();

  if (!env.TOTP_ENABLED) return buatSesiLogin(user.id, meta);

  // Sudah aktif: sesi penuh hanya dibuat setelah kode TOTP valid.
  if (user.totpEnabled) {
    const tantangan = await buatTantangan(user.id, 'login', meta);
    return { totpRequired: true, ...tantangan };
  }

  // Wajib mendaftar (kebijakan admin/semua atau setelah reset admin).
  if (user.totpResetRequired || wajibTotp(user)) {
    const tantangan = await buatTantangan(user.id, 'enroll', meta);
    return { enrollmentRequired: true, ...tantangan };
  }

  return buatSesiLogin(user.id, meta);
};

export const verifikasiTotp = async ({ challengeToken, code }, meta = {}) => {
  pastikanTotpAktif();
  const tantangan = await cariChallenge(hashSha256(challengeToken), 'login');
  if (!tantangan) {
    throw new AppError(
      401,
      'TOTP_CHALLENGE_TIDAK_VALID',
      'Sesi verifikasi tidak valid atau sudah kedaluwarsa. Silakan masuk ulang.'
    );
  }

  await pastikanPercobaan(tantangan);
  await verifikasiLoginTotp(tantangan.user_id, code);
  await tandaiChallengeDipakai(tantangan.id);
  return buatSesiLogin(tantangan.user_id, meta);
};

export const verifikasiKodePemulihan = async ({ challengeToken, code }, meta = {}) => {
  pastikanTotpAktif();
  const tantangan = await cariChallenge(hashSha256(challengeToken), 'login');
  if (!tantangan) {
    throw new AppError(
      401,
      'TOTP_CHALLENGE_TIDAK_VALID',
      'Sesi verifikasi tidak valid atau sudah kedaluwarsa. Silakan masuk ulang.'
    );
  }

  await pastikanPercobaan(tantangan);
  await verifikasiRecoveryTotp(tantangan.user_id, code);
  await tandaiChallengeDipakai(tantangan.id);
  return buatSesiLogin(tantangan.user_id, meta);
};

export const enrollStart = async ({ challengeToken }) => {
  pastikanTotpAktif();
  const tantangan = await cariChallenge(hashSha256(challengeToken), 'enroll');
  if (!tantangan) {
    throw new AppError(
      401,
      'TOTP_CHALLENGE_TIDAK_VALID',
      'Sesi pendaftaran tidak valid atau sudah kedaluwarsa. Silakan masuk ulang.'
    );
  }
  const user = await cariUser(tantangan.user_id);
  if (!user || !user.aktif) throw galatLogin('Akun tidak aktif.');
  return mulaiEnrollment(user);
};

export const enrollConfirm = async ({ challengeToken, code }, meta = {}) => {
  pastikanTotpAktif();
  const tantangan = await cariChallenge(hashSha256(challengeToken), 'enroll');
  if (!tantangan) {
    throw new AppError(
      401,
      'TOTP_CHALLENGE_TIDAK_VALID',
      'Sesi pendaftaran tidak valid atau sudah kedaluwarsa. Silakan masuk ulang.'
    );
  }

  await pastikanPercobaan(tantangan);
  const recoveryCodes = await konfirmasiEnrollment(tantangan.user_id, code);
  await tandaiChallengeDipakai(tantangan.id);
  const sesi = await buatSesiLogin(tantangan.user_id, meta);
  await catatAudit({
    uid: tantangan.user_id,
    nama: tantangan.nama,
    aksi: AKSI_AUDIT.AKTIFKAN_TOTP,
    koleksi: 'users',
    docId: tantangan.user_id
  });
  return { ...sesi, recoveryCodes };
};

export const setupTotp = async (aktor) => {
  pastikanTotpAktif();
  const user = await cariUser(aktor.uid);
  if (!user) throw galatLogin('Akun tidak ditemukan.');
  return mulaiEnrollment(user);
};

export const aktifkanTotpSendiri = async (aktor, code) => {
  pastikanTotpAktif();
  const recoveryCodes = await konfirmasiEnrollment(aktor.uid, code);
  await catatAudit({
    uid: aktor.uid,
    nama: aktor.nama,
    aksi: AKSI_AUDIT.AKTIFKAN_TOTP,
    koleksi: 'users',
    docId: aktor.uid
  });
  return { recoveryCodes };
};

export const matikanTotpSendiri = async (aktor, data) => {
  pastikanTotpAktif();
  await nonaktifkanTotpSendiri(aktor.uid, data);
  await catatAudit({
    uid: aktor.uid,
    nama: aktor.nama,
    aksi: AKSI_AUDIT.NONAKTIFKAN_TOTP,
    koleksi: 'users',
    docId: aktor.uid
  });
  return { berhasil: true };
};

export const buatKodePemulihanBaru = async (aktor, password) => {
  pastikanTotpAktif();
  return { recoveryCodes: await regenerateRecoveryCodes(aktor.uid, password) };
};

export const statusTotpSendiri = async (aktor) => statusTotp(aktor.uid);

export const sesiSaatIni = async (req) => ({
  user: req.user,
  profile: await denganMenu(profilPublik(req.profile))
});

export const logout = async (token) => {
  if (token) await cabutSesi(hashSha256(token));
};

export const refresh = async (token, { userAgent = '', ip = '' } = {}) => {
  if (!token) throw galatSesi('Anda belum masuk.');
  const sesi = await cariSesiAktif(hashSha256(token));
  if (!sesi) throw galatSesi();
  const user = await cariUser(sesi.user_id);
  if (!user || !user.aktif) throw galatSesi();

  const baru = tokenAcak();
  await rotasiSesi(sesi.id, { tokenHash: hashSha256(baru), expiresAt: masaBerlaku() });
  return {
    cookie: baru,
    user: { id: user.id, email: user.email },
    profile: await denganMenu(profilPublik(user)),
    meta: { userAgent, ip }
  };
};

export const register = async (data) => {
  const email = String(data.email || '').trim().toLowerCase();
  if (await cariUserByEmail(email)) throw galatKonflik('Email sudah dipakai.');
  const passwordHash = await bcrypt.hash(data.password, env.BCRYPT_ROUNDS);
  const hasil = await simpanUser({
    email,
    passwordHash,
    nama: data.nama,
    role: PERAN.BIDANG,
    bidang: data.bidang || '',
    aktif: false
  });
  return profilPublik(hasil);
};

export const mintaResetPassword = async (email) => {
  const user = await cariUserByEmail(email);
  if (!user) return { token: null };
  const token = tokenAcak();
  await buatReset({
    userId: user.id,
    tokenHash: hashSha256(token),
    expiresAt: new Date(Date.now() + env.PASSWORD_RESET_TTL_MINUTES * 60000)
  });
  return { token: env.AUTH_EXPOSE_RESET_TOKEN ? token : null };
};

export const konfirmasiResetPassword = async (token, password) => {
  const reset = await cariResetAktif(hashSha256(token));
  if (!reset) {
    throw new AppError(400, 'TOKEN_RESET_TIDAK_VALID', 'Token reset tidak valid atau sudah kedaluwarsa.');
  }
  const passwordHash = await bcrypt.hash(password, env.BCRYPT_ROUNDS);
  await ubahSandi(reset.user_id, passwordHash);
  await tandaiResetDipakai(reset.id);
  await cabutSesiUser(reset.user_id);
  return { berhasil: true };
};

export const ubahSandiSendiri = async (aktor, { sandiLama, sandiBaru }) => {
  const hash = await cariHashUser(aktor.uid);
  if (!hash || !(await bcrypt.compare(sandiLama, hash))) {
    throw new AppError(400, 'SANDI_LAMA_SALAH', 'Kata sandi lama tidak sesuai.');
  }
  const passwordHash = await bcrypt.hash(sandiBaru, env.BCRYPT_ROUNDS);
  await ubahSandi(aktor.uid, passwordHash);
  await catatAudit({
    uid: aktor.uid,
    nama: aktor.nama,
    aksi: AKSI_AUDIT.UBAH_SANDI,
    koleksi: 'users',
    docId: aktor.uid
  });
  return { berhasil: true };
};
