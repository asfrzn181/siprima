import { Router } from 'express';
import {
  csrf,
  login,
  logout,
  mintaReset,
  refresh,
  register,
  reset,
  sesi,
  totpAktifkan,
  totpKodePemulihan,
  totpNonaktifkan,
  totpPemulihan,
  totpSetup,
  totpStatus,
  totpVerifikasi,
  ubahSandi
} from '../controllers/auth.controller.js';
import { IZIN } from '../constants/index.js';
import { ssoCallback, ssoLogin, ssoStatus } from '../controllers/sso.controller.js';
import { wajibLogin } from '../middlewares/auth.js';
import { verifikasiCsrf } from '../middlewares/csrf.js';
import { batasiLogin, batasiTotp } from '../middlewares/rateLimit.js';
import { wajibIzin } from '../middlewares/role.js';
import { validasi } from '../middlewares/validate.js';
import {
  skemaLogin,
  skemaLupaSandi,
  skemaRegister,
  skemaResetSandi,
  skemaTotpKode,
  skemaTotpNonaktif,
  skemaTotpPemulihan,
  skemaTotpSandi,
  skemaTotpVerifikasi,
  skemaUbahSandi
} from '../validators/auth.validator.js';

export const authRouter = Router();

authRouter.get('/csrf', csrf);
// Integrasi SSO OIDC (Authorization Code + PKCE). Login lokal tetap tersedia.
authRouter.get('/sso/status', ssoStatus);
authRouter.get('/sso/login', ssoLogin);
authRouter.get('/sso/callback', ssoCallback);
authRouter.post('/login', batasiLogin, verifikasiCsrf, validasi(skemaLogin), login);
authRouter.post('/register', batasiLogin, verifikasiCsrf, validasi(skemaRegister), register);
authRouter.post('/refresh', verifikasiCsrf, refresh);
authRouter.post('/logout', verifikasiCsrf, logout);
authRouter.get('/session', wajibLogin, sesi);

// Login tahap 2: token pre-auth hanya berlaku untuk endpoint ini, bukan sesi.
authRouter.post(
  '/totp/verify',
  batasiTotp,
  verifikasiCsrf,
  validasi(skemaTotpVerifikasi),
  totpVerifikasi
);
authRouter.post(
  '/totp/recovery',
  batasiTotp,
  verifikasiCsrf,
  validasi(skemaTotpPemulihan),
  totpPemulihan
);
// Pengaturan 2FA untuk pengguna yang sudah punya sesi.
authRouter.get('/totp/status', wajibLogin, totpStatus);
authRouter.post('/totp/setup', wajibLogin, batasiTotp, verifikasiCsrf, totpSetup);
authRouter.post(
  '/totp/activate',
  wajibLogin,
  batasiTotp,
  verifikasiCsrf,
  validasi(skemaTotpKode),
  totpAktifkan
);
authRouter.post(
  '/totp/disable',
  wajibLogin,
  batasiTotp,
  verifikasiCsrf,
  validasi(skemaTotpNonaktif),
  totpNonaktifkan
);
authRouter.post(
  '/totp/recovery-codes',
  wajibLogin,
  batasiTotp,
  verifikasiCsrf,
  validasi(skemaTotpSandi),
  totpKodePemulihan
);

authRouter.put(
  '/password',
  wajibLogin,
  verifikasiCsrf,
  wajibIzin(IZIN.SANDI_UBAH),
  validasi(skemaUbahSandi),
  ubahSandi
);
authRouter.post('/password/forgot', batasiLogin, verifikasiCsrf, validasi(skemaLupaSandi), mintaReset);
authRouter.post('/password/reset', batasiLogin, verifikasiCsrf, validasi(skemaResetSandi), reset);
