import { env } from '../config/env.js';

export const opsiSesi = () => ({
  httpOnly: true,
  secure: env.produksi,
  sameSite: 'lax',
  path: '/',
  maxAge: env.masaSesiMs
});

export const pasangSesi = (res, cookie) =>
  res.cookie(env.SESSION_COOKIE_NAME, cookie, opsiSesi());

export const hapusSesi = (res) =>
  res.clearCookie(env.SESSION_COOKIE_NAME, { ...opsiSesi(), maxAge: undefined });
