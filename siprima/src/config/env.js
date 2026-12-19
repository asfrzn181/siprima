import path from 'node:path';
import { fileURLToPath } from 'node:url';
import dotenv from 'dotenv';
import { z } from 'zod';

dotenv.config();

const akarProyek = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');

const boolean = (bawaan) =>
  z
    .enum(['true', 'false', '1', '0', ''])
    .optional()
    .transform((nilai) => (nilai === undefined || nilai === '' ? bawaan : ['true', '1'].includes(nilai)));

// Base path bila aplikasi dipasang di subfolder, mis. Application URL cPanel
// `domain/siprima` -> BASE_PATH=/siprima. Kosong berarti domain root.
const jalurDasar = (nilai) => {
  const teks = String(nilai || '').trim();
  if (!teks || teks === '/') return '';
  const denganGaris = teks.startsWith('/') ? teks : `/${teks}`;
  return denganGaris.replace(/\/+$/, '');
};

const skema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  APP_BASE_URL: z.string().url().default('http://localhost:3000'),
  BASE_PATH: z.string().default('').transform(jalurDasar),
  PORT: z.coerce.number().int().min(1).max(65535).default(3000),
  TRUST_PROXY: z.coerce.number().int().min(0).max(10).default(1),

  DB_HOST: z.string().min(1).default('127.0.0.1'),
  DB_PORT: z.coerce.number().int().min(1).max(65535).default(3306),
  DB_USER: z.string().min(1).default('root'),
  DB_PASSWORD: z.string().default(''),
  DB_NAME: z.string().min(1).default('siprima'),
  DB_POOL_MAX: z.coerce.number().int().min(1).max(100).default(10),
  DB_SSL: boolean(false),

  SESSION_COOKIE_NAME: z.string().min(1).default('siprima_session'),
  SESSION_MAX_AGE_HOURS: z.coerce.number().int().min(1).max(336).default(6),
  CSRF_COOKIE_NAME: z.string().min(1).default('siprima_csrf'),
  BCRYPT_ROUNDS: z.coerce.number().int().min(8).max(15).default(12),
  PASSWORD_RESET_TTL_MINUTES: z.coerce.number().int().min(5).max(1440).default(30),
  AUTH_EXPOSE_RESET_TOKEN: boolean(false),

  // Integrasi SSO OIDC terpusat. Nonaktif secara bawaan agar login lokal
  // tetap berjalan sampai konfigurasi SSO_* diisi.
  SSO_ENABLED: boolean(false),
  SSO_ISSUER: z.string().default('http://localhost:3100/sso'),
  SSO_CLIENT_ID: z.string().default(''),
  SSO_CLIENT_SECRET: z.string().default(''),
  SSO_REDIRECT_URI: z.string().default(''),
  SSO_SCOPE: z.string().default('openid profile email roles'),
  SSO_COOKIE_SECRET: z.string().default(''),
  SSO_AUTO_PROVISION: boolean(true),
  SSO_TIMEOUT_MS: z.coerce.number().int().min(1000).max(30000).default(8000),

  // Autentikasi dua faktor TOTP (Google Authenticator).
  // TOTP_ENABLED=false mematikan fitur sepenuhnya (kill switch).
  TOTP_ENABLED: boolean(false),
  TOTP_ISSUER: z.string().min(1).default('SiPrima'),
  // 32 byte, boleh hex (64 karakter) atau base64. Wajib jika TOTP_ENABLED=true.
  TOTP_ENCRYPTION_KEY: z.string().default(''),
  // off | optional | admin | semua
  TOTP_ENFORCE: z.enum(['off', 'optional', 'admin', 'semua']).default('optional'),
  TOTP_CHALLENGE_TTL_MINUTES: z.coerce.number().int().min(1).max(30).default(5),
  TOTP_MAX_ATTEMPTS: z.coerce.number().int().min(1).max(20).default(5),
  TOTP_LOCK_MINUTES: z.coerce.number().int().min(1).max(1440).default(15),
  TOTP_RATE_LIMIT_MAX: z.coerce.number().int().min(1).max(1000).default(10),
  TOTP_RECOVERY_CODES: z.coerce.number().int().min(8).max(10).default(10),

  CORS_ORIGINS: z.string().default(''),

  CRON_API_KEY_HEADER: z.string().min(1).default('x-cron-key'),
  CRON_RUN_HISTORY_LIMIT: z.coerce.number().int().min(1).max(500).default(50),

  UPLOAD_DIR: z.string().min(1).default(path.join(akarProyek, 'storage', 'scan')),
  BACKUP_DIR: z.string().min(1).default(path.join(akarProyek, 'storage', 'backup')),
  MAX_UPLOAD_MB: z.coerce.number().int().min(1).max(20).default(5),

  APP_LOGO_URL: z.string().default(''),
  APP_NAME: z.string().default('SiPrima'),

  LOG_DIR: z.string().min(1).default(path.join(akarProyek, 'logs')),
  LOG_FILE: z.string().min(1).default('siprima-error.log'),

  RATE_LIMIT_WINDOW_MINUTES: z.coerce.number().int().min(1).max(1440).default(15),
  RATE_LIMIT_MAX: z.coerce.number().int().min(10).max(100000).default(300),
  LOGIN_RATE_LIMIT_MAX: z.coerce.number().int().min(1).max(1000).default(10),
  CRON_RATE_LIMIT_MAX: z.coerce.number().int().min(1).max(10000).default(120)
});

const mentah = Object.fromEntries(
  Object.keys(skema.shape).map((kunci) => [kunci, process.env[kunci]])
);

const hasil = skema.safeParse(mentah);

if (!hasil.success) {
  const daftar = hasil.error.issues
    .map((issue) => `- ${issue.path.join('.') || '(root)'}: ${issue.message}`)
    .join('\n');
  throw new Error(`Konfigurasi environment tidak valid:\n${daftar}`);
}

// Kunci enkripsi secret TOTP wajib ada dan tepat 32 byte saat fitur aktif.
if (hasil.data.TOTP_ENABLED) {
  const mentahKunci = String(hasil.data.TOTP_ENCRYPTION_KEY || '').trim();
  const panjang = /^[0-9a-fA-F]{64}$/.test(mentahKunci)
    ? Buffer.from(mentahKunci, 'hex').length
    : Buffer.from(mentahKunci, 'base64').length;
  if (!mentahKunci || panjang !== 32) {
    throw new Error(
      'Konfigurasi environment tidak valid:\n- TOTP_ENCRYPTION_KEY wajib diisi 32 byte (hex 64 karakter atau base64) saat TOTP_ENABLED=true.'
    );
  }
}

const data = hasil.data;

const rapikanUrl = (nilai) => String(nilai || '').trim().replace(/\/+$/, '');
const ssoIssuer = rapikanUrl(data.SSO_ISSUER);

const tautanSsoValid = (nilai) => {
  try {
    const url = new URL(nilai);
    return ['http:', 'https:'].includes(url.protocol);
  } catch {
    return false;
  }
};

let ssoRedirectUri = String(data.SSO_REDIRECT_URI || '').trim();
if (data.SSO_ENABLED) {
  if (!tautanSsoValid(ssoIssuer)) {
    throw new Error('Konfigurasi environment tidak valid:\n- SSO_ISSUER harus URL http/https yang valid.');
  }
  if (!String(data.SSO_CLIENT_ID || '').trim()) {
    throw new Error('Konfigurasi environment tidak valid:\n- SSO_CLIENT_ID wajib diisi saat SSO_ENABLED=true.');
  }
  if (!ssoRedirectUri) {
    ssoRedirectUri = `${rapikanUrl(data.APP_BASE_URL)}/api/auth/sso/callback`;
  }
  if (!tautanSsoValid(ssoRedirectUri)) {
    throw new Error(
      'Konfigurasi environment tidak valid:\n- SSO_REDIRECT_URI harus URL http/https yang valid.'
    );
  }
  if (String(data.SSO_COOKIE_SECRET || '').trim().length < 32) {
    throw new Error(
      'Konfigurasi environment tidak valid:\n- SSO_COOKIE_SECRET wajib minimal 32 karakter saat SSO_ENABLED=true.'
    );
  }
  const scope = data.SSO_SCOPE.split(/\s+/).filter(Boolean);
  if (!scope.includes('openid')) {
    throw new Error('Konfigurasi environment tidak valid:\n- SSO_SCOPE wajib memuat "openid".');
  }
}

export const env = Object.freeze({
  ...data,
  SSO_ISSUER: ssoIssuer,
  SSO_REDIRECT_URI: ssoRedirectUri,
  SSO_COOKIE_SECRET: String(data.SSO_COOKIE_SECRET || '').trim(),
  akarProyek,
  folderPublic: path.join(akarProyek, 'public'),
  produksi: data.NODE_ENV === 'production',
  ambilDariProxy: data.TRUST_PROXY > 0,
  masaSesiMs: data.SESSION_MAX_AGE_HOURS * 60 * 60 * 1000,
  batasUnggahByte: data.MAX_UPLOAD_MB * 1024 * 1024,
  daftarCors: data.CORS_ORIGINS.split(',')
    .map((item) => item.trim())
    .filter(Boolean)
});
