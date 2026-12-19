import express from 'express';
import cookieParser from 'cookie-parser';
import { env } from './config/env.js';
import { buatProvider } from './oidc/provider.js';
import { buatWebRouter } from './routes/web.js';
import { buatAdminRouter } from './routes/admin.js';
import { buatInteractionRouter } from './routes/interaction.js';
import { pesanGalat } from './utils/AppError.js';
import { urlSso } from './views/layout.js';
import { halamanGalat } from './views/pages.js';

// Hanya path milik oidc-provider yang diteruskan ke callback Koa-nya.
const POLA_RUTE_OIDC = [
  /^\/auth(?:\/|$)/,
  /^\/token(?:\/|$)/,
  /^\/me(?:\/|$)/,
  /^\/jwks(?:\/|$)/,
  /^\/\.well-known(?:\/|$)/,
  /^\/session\/end(?:\/|$)/
];

const apakahRuteOidc = (jalur) => POLA_RUTE_OIDC.some((pola) => pola.test(jalur));

export const buatApp = async () => {
  const provider = await buatProvider();
  const app = express();

  app.disable('x-powered-by');
  if (env.trustProxy > 0) app.set('trust proxy', env.trustProxy);

  // Aplikasi dipasang di bawah basePath (mis. /sso). Passenger/cPanel kadang
  // sudah menghapus prefix, jadi normalisasi agar route internal (tanpa prefix)
  // dan callback oidc-provider selalu melihat path yang sama.
  if (env.basePath) {
    app.use((req, res, next) => {
      const [jalur, query = ''] = req.url.split('?');
      if (jalur === env.basePath) {
        if (req.method === 'GET' || req.method === 'HEAD') {
          return res.redirect(301, `${env.basePath}/${query ? `?${query}` : ''}`);
        }
        req.url = `/${query ? `?${query}` : ''}`;
        return next();
      }
      if (req.url.startsWith(`${env.basePath}/`)) {
        req.url = req.url.slice(env.basePath.length);
      }
      return next();
    });
  }

  // Header keamanan dasar. Halaman SSO tidak memakai JavaScript sama sekali.
  app.use((_req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('X-Frame-Options', 'DENY');
    res.setHeader('Referrer-Policy', 'no-referrer');
    res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=()');
    res.setHeader(
      'Content-Security-Policy',
      "default-src 'self'; img-src 'self' data:; style-src 'self' 'unsafe-inline'; script-src 'none'; form-action 'self'; frame-ancestors 'none'; base-uri 'self'"
    );
    next();
  });

  // Hanya parsing cookie; body parser TIDAK dipasang global agar body
  // application/x-www-form-urlencoded untuk POST /token tetap utuh untuk
  // oidc-provider. Parser form dipasang per-route di router web/interaksi.
  app.use(cookieParser());

  app.use(buatWebRouter());
  app.use(buatAdminRouter());
  app.use(buatInteractionRouter(provider));

  const callbackProvider = provider.callback();
  app.use((req, res, next) => {
    if (!apakahRuteOidc(req.path)) return next();
    return callbackProvider(req, res, next);
  });

  app.use((req, res) => {
    if (req.path.startsWith('/api/')) {
      return res.status(404).json({ ok: false, pesan: 'Endpoint tidak ditemukan.' });
    }
    return res
      .status(404)
      .type('html')
      .send(
        halamanGalat({
          judul: 'Halaman tidak ditemukan',
          pesan: 'Halaman yang Anda cari tidak tersedia di SSO.',
          hrefKembali: urlSso('/'),
          labelKembali: 'Kembali ke SSO'
        })
      );
  });

  // eslint-disable-next-line no-unused-vars
  app.use((galat, req, res, next) => {
    if (res.headersSent) return next(galat);
    const status =
      Number.isInteger(galat?.status) && galat.status >= 400 && galat.status < 600
        ? galat.status
        : 500;
    if (status >= 500) {
      console.error('[sso] galat tidak tertangani:', galat);
    }
    const pesan =
      status < 500
        ? pesanGalat(galat, 'Permintaan tidak valid.')
        : 'Terjadi kesalahan pada server SSO. Silakan coba lagi.';

    if (req.path.startsWith('/api/') || req.accepts(['html', 'json']) === 'json') {
      return res.status(status).json({ ok: false, pesan });
    }
    return res
      .status(status)
      .type('html')
      .send(
        halamanGalat({
          judul: status === 404 ? 'Tidak ditemukan' : 'Terjadi kesalahan',
          pesan,
          hrefKembali: urlSso('/'),
          labelKembali: 'Kembali ke SSO'
        })
      );
  });

  return { app, provider };
};
