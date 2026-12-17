import { createHash, timingSafeEqual } from 'node:crypto';
import { env } from '../config/env.js';
import { randomToken, samaAman } from './crypto.js';
import { AppError } from './AppError.js';

const POLA_CSRF = /^[A-Za-z0-9_-]{32,128}$/;

export const opsiCookieSesi = Object.freeze({
  httpOnly: true,
  sameSite: 'lax',
  secure: env.https,
  path: env.cookiePath
});

export const ambilTokenSesi = (req) => {
  const nilai = req.cookies?.[env.cookieNames.session];
  return typeof nilai === 'string' ? nilai : '';
};

export const ambilTokenChallenge = (req) => {
  const nilai = req.cookies?.[env.cookieNames.challenge];
  return typeof nilai === 'string' ? nilai : '';
};

export const pasangCookieChallenge = (res, token) => {
  res.cookie(env.cookieNames.challenge, token, {
    ...opsiCookieSesi,
    maxAge: env.challengeTtlMenit * 60 * 1000
  });
};

export const hapusCookieChallenge = (res) => {
  res.clearCookie(env.cookieNames.challenge, opsiCookieSesi);
};

export const pasangCookieSesi = (res, token) => {
  res.cookie(env.cookieNames.session, token, { ...opsiCookieSesi, maxAge: env.sessionMs });
};

export const hapusCookieSesi = (res) => {
  res.clearCookie(env.cookieNames.session, opsiCookieSesi);
};

export const pastikanCsrf = (req, res) => {
  const ada = req.cookies?.[env.cookieNames.csrf];
  if (typeof ada === 'string' && POLA_CSRF.test(ada)) return ada;

  const token = randomToken(32);
  res.cookie(env.cookieNames.csrf, token, { ...opsiCookieSesi, maxAge: env.sessionMs });
  return token;
};

export const rotasiCsrf = (_req, res) => {
  const token = randomToken(32);
  res.cookie(env.cookieNames.csrf, token, { ...opsiCookieSesi, maxAge: env.sessionMs });
  return token;
};

export const verifikasiCsrf = (req) => {
  const cookie = req.cookies?.[env.cookieNames.csrf];
  const body = req.body?._csrf;
  if (
    typeof cookie !== 'string' ||
    typeof body !== 'string' ||
    !POLA_CSRF.test(cookie) ||
    !samaAman(cookie, body)
  ) {
    throw new AppError(
      403,
      'CSRF_TIDAK_VALID',
      'Sesi formulir tidak valid. Muat ulang halaman lalu coba lagi.'
    );
  }
};

export const hapusCookieProvider = (res) => {
  const nama = [
    env.cookieNames.oidcSession,
    `${env.cookieNames.oidcSession}.sig`,
    env.cookieNames.oidcInteraction,
    `${env.cookieNames.oidcInteraction}.sig`,
    env.cookieNames.oidcResume,
    `${env.cookieNames.oidcResume}.sig`
  ];
  for (const item of nama) {
    res.clearCookie(item, opsiCookieSesi);
  }
};

export const hapusCookieCsrf = (res) => {
  res.clearCookie(env.cookieNames.csrf, opsiCookieSesi);
};

export const metaReq = (req) => ({
  ip: req.ip || req.socket?.remoteAddress || '',
  userAgent: req.get('user-agent') || ''
});

export const tanpaCache = (_req, res, next) => {
  res.setHeader('Cache-Control', 'no-store');
  next();
};

// Path tujuan hanya boleh path internal di bawah basePath SSO.
export const jalurAman = (next, bawaan) => {
  const teks = typeof next === 'string' ? next.trim() : '';
  if (!teks || !teks.startsWith('/') || teks.startsWith('//') || teks.includes('\\')) {
    return bawaan;
  }
  const prefix = env.basePath ? `${env.basePath}/` : '/';
  if (!teks.startsWith(prefix)) return bawaan;
  // Buang karakter kontrol dan batasi panjang.
  if (/[\u0000-\u001f\u007f]/.test(teks) || teks.length > 300) return bawaan;
  return teks;
};

export const sidikToken = (token) => createHash('sha256').update(String(token)).digest('hex');

export const samaPersis = (a, b) => {
  const kiri = Buffer.from(String(a ?? ''), 'utf8');
  const kanan = Buffer.from(String(b ?? ''), 'utf8');
  return kiri.length === kanan.length && timingSafeEqual(kiri, kanan);
};
