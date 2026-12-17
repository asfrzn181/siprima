import path from 'node:path';
import { fileURLToPath } from 'node:url';
import dotenv from 'dotenv';

const akarSso = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');

// Selalu baca .env dari folder sso/, bukan dari cwd pemanggil.
dotenv.config({ path: path.join(akarSso, '.env'), quiet: true });

const gagal = (pesan) => {
  throw new Error(`Konfigurasi SSO tidak valid:\n- ${pesan}`);
};

const boolean = (nilai, bawaan, nama) => {
  if (nilai === undefined || nilai === '') return bawaan;
  const teks = String(nilai).trim().toLowerCase();
  if (['true', '1', 'yes', 'on'].includes(teks)) return true;
  if (['false', '0', 'no', 'off'].includes(teks)) return false;
  return gagal(`${nama} harus true/false.`);
};

const angka = (nilai, bawaan, nama, { min = 0, max = Number.MAX_SAFE_INTEGER } = {}) => {
  if (nilai === undefined || nilai === '') return bawaan;
  const hasil = Number(nilai);
  if (!Number.isInteger(hasil) || hasil < min || hasil > max) {
    return gagal(`${nama} harus bilangan bulat ${min}..${max}.`);
  }
  return hasil;
};

const kunci32 = (nilai, nama) => {
  const teks = String(nilai || '').trim();
  if (!teks) return gagal(`${nama} wajib diisi (32 byte acak, hex 64 karakter atau base64).`);
  const kunci = /^[0-9a-fA-F]{64}$/.test(teks) ? Buffer.from(teks, 'hex') : Buffer.from(teks, 'base64');
  if (kunci.length !== 32) {
    return gagal(`${nama} harus tepat 32 byte (hex 64 karakter atau base64).`);
  }
  return kunci;
};

const urlPublik = (nilai) => {
  const mentah = String(nilai || '').trim();
  if (!mentah) return gagal('SSO_PUBLIC_URL wajib diisi, mis. https://asfrzn.web.id/sso.');
  if (mentah.endsWith('?') || mentah.endsWith('#')) {
    return gagal('SSO_PUBLIC_URL tidak boleh memiliki query atau fragment.');
  }

  let url;
  try {
    url = new URL(mentah);
  } catch {
    return gagal('SSO_PUBLIC_URL harus berupa URL absolut yang valid.');
  }
  if (!['http:', 'https:'].includes(url.protocol) || !url.hostname) {
    return gagal('SSO_PUBLIC_URL harus memakai http:// atau https:// dengan host.');
  }
  if (url.username || url.password) {
    return gagal('SSO_PUBLIC_URL tidak boleh memuat kredensial.');
  }
  if (url.search || url.hash) {
    return gagal('SSO_PUBLIC_URL tidak boleh memiliki query atau fragment.');
  }

  const pathname = url.pathname.replace(/\/+$/, '');
  const issuer = `${url.protocol}//${url.host}${pathname}`;
  const basePath = pathname === '/' ? '' : pathname;

  return Object.freeze({
    issuer,
    basePath,
    cookiePath: basePath || '/',
    origin: url.origin,
    https: url.protocol === 'https:',
    host: url.host
  });
};

const publik = urlPublik(process.env.SSO_PUBLIC_URL || 'http://localhost:3100/sso');

const dbName = String(process.env.DB_NAME || 'siprima_sso').trim();
if (!/^[A-Za-z0-9_]+$/.test(dbName)) {
  gagal('DB_NAME hanya boleh berisi huruf, angka, dan garis bawah.');
}

const cookieSecret = String(process.env.SSO_COOKIE_SECRET || '').trim();
if (cookieSecret.length < 32) {
  gagal('SSO_COOKIE_SECRET wajib diisi minimal 32 karakter acak.');
}

const encryptionKey = kunci32(process.env.SSO_ENCRYPTION_KEY, 'SSO_ENCRYPTION_KEY');

const jwksMentah = String(process.env.SSO_JWKS_PATH || './data/jwks.json').trim();
const jwksPath = path.isAbsolute(jwksMentah) ? jwksMentah : path.resolve(akarSso, jwksMentah);

const sessionJam = angka(process.env.SSO_SESSION_HOURS, 12, 'SSO_SESSION_HOURS', { min: 1, max: 168 });

const env = Object.freeze({
  ...publik,
  nodeEnv: process.env.NODE_ENV || 'development',
  produksi: process.env.NODE_ENV === 'production',
  port: angka(process.env.PORT, 3100, 'PORT', { min: 1, max: 65535 }),
  trustProxy: angka(process.env.SSO_TRUST_PROXY, 0, 'SSO_TRUST_PROXY', { min: 0, max: 10 }),

  akarSso,
  cookieSecret,
  encryptionKey,
  jwksPath,

  cookieNames: Object.freeze({
    session: 'sso_session',
    csrf: 'sso_csrf',
    challenge: 'sso_challenge',
    oidcSession: 'sso_oidc_session',
    oidcInteraction: 'sso_oidc_interaction',
    oidcResume: 'sso_oidc_resume'
  }),

  sessionJam,
  sessionMs: sessionJam * 60 * 60 * 1000,
  bcryptRounds: angka(process.env.SSO_BCRYPT_ROUNDS, 12, 'SSO_BCRYPT_ROUNDS', { min: 8, max: 15 }),

  totpEnabled: boolean(process.env.SSO_TOTP_ENABLED, true, 'SSO_TOTP_ENABLED'),
  totpIssuer: String(process.env.SSO_TOTP_ISSUER || 'SiPrima SSO').trim() || 'SiPrima SSO',
  challengeTtlMenit: angka(process.env.SSO_CHALLENGE_TTL_MINUTES, 5, 'SSO_CHALLENGE_TTL_MINUTES', {
    min: 1,
    max: 30
  }),
  totpMaxAttempts: angka(process.env.SSO_TOTP_MAX_ATTEMPTS, 5, 'SSO_TOTP_MAX_ATTEMPTS', {
    min: 1,
    max: 20
  }),
  totpLockMenit: angka(process.env.SSO_TOTP_LOCK_MINUTES, 10, 'SSO_TOTP_LOCK_MINUTES', {
    min: 1,
    max: 1440
  }),
  recoveryCodes: angka(process.env.SSO_RECOVERY_CODES, 10, 'SSO_RECOVERY_CODES', { min: 8, max: 10 }),

  loginRateMax: angka(process.env.SSO_LOGIN_RATE_LIMIT_MAX, 10, 'SSO_LOGIN_RATE_LIMIT_MAX', {
    min: 1,
    max: 1000
  }),
  loginRateWindowMs:
    angka(process.env.SSO_LOGIN_RATE_LIMIT_WINDOW_MINUTES, 15, 'SSO_LOGIN_RATE_LIMIT_WINDOW_MINUTES', {
      min: 1,
      max: 1440
    }) *
    60 *
    1000,
  totpRateMax: angka(process.env.SSO_TOTP_RATE_LIMIT_MAX, 15, 'SSO_TOTP_RATE_LIMIT_MAX', {
    min: 1,
    max: 1000
  }),

  db: Object.freeze({
    host: process.env.DB_HOST || '127.0.0.1',
    port: angka(process.env.DB_PORT, 3306, 'DB_PORT', { min: 1, max: 65535 }),
    user: process.env.DB_USER || 'root',
    password: process.env.DB_PASSWORD || '',
    name: dbName,
    poolMax: angka(process.env.DB_POOL_MAX, 10, 'DB_POOL_MAX', { min: 1, max: 100 }),
    ssl: boolean(process.env.DB_SSL, false, 'DB_SSL'),
    timezone: process.env.DB_TIMEZONE || 'Z'
  }),

  admin: Object.freeze({
    email: String(process.env.SSO_ADMIN_EMAIL || '')
      .trim()
      .toLowerCase(),
    name: String(process.env.SSO_ADMIN_NAME || 'Admin SSO').trim() || 'Admin SSO',
    password: String(process.env.SSO_ADMIN_PASSWORD || '')
  })
});

export { env, akarSso };
