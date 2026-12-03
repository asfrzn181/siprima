import { env } from '../config/env.js';
import {
  aktifkanTotpSendiri,
  buatKodePemulihanBaru,
  enrollConfirm,
  enrollStart,
  konfirmasiResetPassword,
  login as loginService,
  logout as logoutService,
  matikanTotpSendiri,
  mintaResetPassword,
  refresh as refreshService,
  register as registerService,
  sesiSaatIni,
  setupTotp,
  statusTotpSendiri,
  ubahSandiSendiri,
  verifikasiKodePemulihan,
  verifikasiTotp
} from '../services/auth.service.js';
import { kirimSukses } from '../utils/response.js';

const opsiSesi = () => ({
  httpOnly: true,
  secure: env.produksi,
  sameSite: 'lax',
  path: '/',
  maxAge: env.masaSesiMs
});

const meta = (req) => ({
  userAgent: req.get('user-agent') || '',
  ip: req.ip || ''
});

const pasangSesi = (res, cookie) => res.cookie(env.SESSION_COOKIE_NAME, cookie, opsiSesi());

export const login = async (req, res) => {
  const hasil = await loginService(req.body, meta(req));
  if (hasil.totpRequired || hasil.enrollmentRequired) {
    return kirimSukses(res, {
      message: hasil.totpRequired
        ? 'Masukkan kode dari aplikasi autentikator.'
        : 'Akun ini wajib mengaktifkan autentikasi dua faktor.',
      data: hasil
    });
  }

  pasangSesi(res, hasil.cookie);
  return kirimSukses(res, {
    message: 'Berhasil masuk.',
    data: { user: hasil.user, profile: hasil.profile }
  });
};

export const logout = async (req, res) => {
  await logoutService(req.cookies?.[env.SESSION_COOKIE_NAME]);
  res.clearCookie(env.SESSION_COOKIE_NAME, { ...opsiSesi(), maxAge: undefined });
  return kirimSukses(res, { message: 'Berhasil keluar.', data: null });
};

export const sesi = async (req, res) =>
  kirimSukses(res, { message: 'Sesi aktif.', data: await sesiSaatIni(req) });

export const csrf = (_req, res) =>
  kirimSukses(res, { message: 'Token CSRF.', data: { token: res.locals.csrfToken } });

export const register = async (req, res) =>
  kirimSukses(res, {
    status: 201,
    message: 'Pendaftaran diterima. Akun menunggu aktivasi admin.',
    data: await registerService(req.body)
  });

export const refresh = async (req, res) => {
  const hasil = await refreshService(req.cookies?.[env.SESSION_COOKIE_NAME], meta(req));
  res.cookie(env.SESSION_COOKIE_NAME, hasil.cookie, opsiSesi());
  return kirimSukses(res, {
    message: 'Sesi diperbarui.',
    data: { user: hasil.user, profile: hasil.profile }
  });
};

export const mintaReset = async (req, res) =>
  kirimSukses(res, {
    message: 'Jika email terdaftar, tautan reset telah dibuat.',
    data: await mintaResetPassword(req.body.email)
  });

export const reset = async (req, res) =>
  kirimSukses(res, {
    message: 'Kata sandi berhasil diperbarui.',
    data: await konfirmasiResetPassword(req.body.token, req.body.password)
  });

export const ubahSandi = async (req, res) =>
  kirimSukses(res, {
    message: 'Kata sandi berhasil diperbarui.',
    data: await ubahSandiSendiri(req.profile, req.body)
  });

export const totpVerifikasi = async (req, res) => {
  const hasil = await verifikasiTotp(req.body, meta(req));
  pasangSesi(res, hasil.cookie);
  return kirimSukses(res, {
    message: 'Verifikasi berhasil.',
    data: { user: hasil.user, profile: hasil.profile }
  });
};

export const totpPemulihan = async (req, res) => {
  const hasil = await verifikasiKodePemulihan(req.body, meta(req));
  pasangSesi(res, hasil.cookie);
  return kirimSukses(res, {
    message: 'Kode pemulihan diterima.',
    data: { user: hasil.user, profile: hasil.profile }
  });
};

export const totpEnrollMulai = async (req, res) =>
  kirimSukses(res, {
    message: 'Pindai QR code dengan aplikasi autentikator.',
    data: await enrollStart(req.body)
  });

export const totpEnrollKonfirmasi = async (req, res) => {
  const hasil = await enrollConfirm(req.body, meta(req));
  pasangSesi(res, hasil.cookie);
  return kirimSukses(res, {
    message: 'Autentikasi dua faktor aktif.',
    data: {
      user: hasil.user,
      profile: hasil.profile,
      recoveryCodes: hasil.recoveryCodes
    }
  });
};

export const totpStatus = async (req, res) =>
  kirimSukses(res, { message: 'Status autentikasi dua faktor.', data: await statusTotpSendiri(req.profile) });

export const totpSetup = async (req, res) =>
  kirimSukses(res, {
    message: 'Pindai QR code dengan aplikasi autentikator.',
    data: await setupTotp(req.profile)
  });

export const totpAktifkan = async (req, res) =>
  kirimSukses(res, {
    message: 'Autentikasi dua faktor aktif.',
    data: await aktifkanTotpSendiri(req.profile, req.body.code)
  });

export const totpNonaktifkan = async (req, res) =>
  kirimSukses(res, {
    message: 'Autentikasi dua faktor dinonaktifkan.',
    data: await matikanTotpSendiri(req.profile, req.body)
  });

export const totpKodePemulihan = async (req, res) =>
  kirimSukses(res, {
    message: 'Kode pemulihan baru dibuat. Simpan sekarang; tidak akan ditampilkan lagi.',
    data: await buatKodePemulihanBaru(req.profile, req.body.password)
  });
