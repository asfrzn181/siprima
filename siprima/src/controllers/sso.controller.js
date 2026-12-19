import { timingSafeEqual } from 'node:crypto';
import { env } from '../config/env.js';
import { AKSI_AUDIT, PERAN } from '../constants/index.js';
import { catatError } from '../config/logger.js';
import { catatAudit } from '../repositories/audit.repository.js';
import { buatSesiLogin } from '../services/auth.service.js';
import {
  GalatSso,
  NAMA_COOKIE_STATE,
  buatPermintaanOtorisasi,
  dekripsiState,
  jalurTujuanAman,
  selesaikanAkunSso,
  tukarCode,
  verifikasiIdToken
} from '../services/sso.service.js';
import { pasangSesi } from '../utils/cookieSesi.js';
import { kirimSukses } from '../utils/response.js';

const KODE_GALAT = new Set([
  'sso_peran',
  'sso_bidang',
  'sso_akun',
  'sso_email',
  'sso_dibatalkan',
  'sso_gagal',
  'sso_nonaktif'
]);

const opsiCookieState = (maxAge) => ({
  httpOnly: true,
  secure: env.produksi,
  sameSite: 'lax',
  path: '/',
  ...(maxAge === undefined ? {} : { maxAge })
});

const urlAplikasi = (jalur) => `${env.BASE_PATH || ''}${jalur}`;

const urlGalat = (kode) => {
  const aman = KODE_GALAT.has(kode) ? kode : 'sso_gagal';
  return `${urlAplikasi('/index.html')}?sso_error=${encodeURIComponent(aman)}`;
};

const samaPersis = (kiri, kanan) => {
  const a = Buffer.from(String(kiri || ''), 'utf8');
  const b = Buffer.from(String(kanan || ''), 'utf8');
  return a.length === b.length && a.length > 0 && timingSafeEqual(a, b);
};

const meta = (req) => ({
  userAgent: req.get('user-agent') || '',
  ip: req.ip || ''
});

export const ssoStatus = (_req, res) =>
  kirimSukses(res, {
    message: 'Status integrasi SSO.',
    data: { enabled: Boolean(env.SSO_ENABLED) }
  });

export const ssoLogin = (req, res) => {
  if (!env.SSO_ENABLED) return res.redirect(302, urlGalat('sso_nonaktif'));

  const next = jalurTujuanAman(req.query.next, env.BASE_PATH);
  const hasil = buatPermintaanOtorisasi(next);
  res.cookie(NAMA_COOKIE_STATE, hasil.cookieValue, opsiCookieState(hasil.maxAgeMs));
  return res.redirect(302, hasil.url);
};

export const ssoCallback = async (req, res) => {
  res.clearCookie(NAMA_COOKIE_STATE, opsiCookieState());

  if (!env.SSO_ENABLED) return res.redirect(302, urlGalat('sso_nonaktif'));

  const state = dekripsiState(req.cookies?.[NAMA_COOKIE_STATE]);
  if (!state) return res.redirect(302, urlGalat('sso_gagal'));

  if (req.query.error) {
    if (req.query.state && !samaPersis(req.query.state, state.state)) {
      return res.redirect(302, urlGalat('sso_gagal'));
    }
    const kode = req.query.error === 'access_denied' ? 'sso_dibatalkan' : 'sso_gagal';
    return res.redirect(302, urlGalat(kode));
  }

  if (!req.query.code || !samaPersis(req.query.state, state.state)) {
    return res.redirect(302, urlGalat('sso_gagal'));
  }

  try {
    const token = await tukarCode({
      code: String(req.query.code),
      codeVerifier: String(state.verifier || '')
    });
    const klaim = await verifikasiIdToken(token.id_token, { nonce: state.nonce });
    const akun = await selesaikanAkunSso(klaim);
    const sesi = await buatSesiLogin(akun.id, meta(req));

    try {
      await catatAudit({
        uid: sesi.user.id,
        nama: sesi.profile.nama,
        aksi: AKSI_AUDIT.MASUK_SSO,
        koleksi: 'users',
        docId: sesi.user.id,
        sesudah: {
          email: sesi.user.email,
          role: sesi.profile.role,
          bidang: sesi.profile.bidang || null,
          dibuat: akun.dibuat
        }
      });
    } catch (galat) {
      catatError(galat, { fitur: 'sso', tahap: 'audit' });
    }

    pasangSesi(res, sesi.cookie);
    const bawaan =
      sesi.profile.role === PERAN.BIDANG ? '/surat-keluar.html' : '/dashboard.html';
    const tujuan = jalurTujuanAman(state.next, env.BASE_PATH) || urlAplikasi(bawaan);
    return res.redirect(302, tujuan);
  } catch (galat) {
    if (galat instanceof GalatSso) return res.redirect(302, urlGalat(galat.kode));
    catatError(galat, { fitur: 'sso', tahap: 'callback' });
    return res.redirect(302, urlGalat('sso_gagal'));
  }
};
