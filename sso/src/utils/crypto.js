import { createCipheriv, createDecipheriv, createHash, randomBytes, timingSafeEqual } from 'node:crypto';
import bcrypt from 'bcryptjs';
import { env } from '../config/env.js';

const ALGORITMA = 'aes-256-gcm';
const VERSI = 'v1';

// AES-256-GCM untuk secret TOTP dan secret klien OIDC. Format:
// v1:<iv base64>:<auth tag base64>:<ciphertext base64>
export const enkripsi = (teks) => {
  const iv = randomBytes(12);
  const cipher = createCipheriv(ALGORITMA, env.encryptionKey, iv);
  const terenkripsi = Buffer.concat([cipher.update(String(teks), 'utf8'), cipher.final()]);
  return [
    VERSI,
    iv.toString('base64'),
    cipher.getAuthTag().toString('base64'),
    terenkripsi.toString('base64')
  ].join(':');
};

export const dekripsi = (teks) => {
  const bagian = String(teks || '').split(':');
  if (bagian.length !== 4 || bagian[0] !== VERSI) {
    throw new Error('Data terenkripsi tidak dapat dibaca.');
  }
  try {
    const decipher = createDecipheriv(ALGORITMA, env.encryptionKey, Buffer.from(bagian[1], 'base64'));
    decipher.setAuthTag(Buffer.from(bagian[2], 'base64'));
    return Buffer.concat([
      decipher.update(Buffer.from(bagian[3], 'base64')),
      decipher.final()
    ]).toString('utf8');
  } catch {
    throw new Error('Data terenkripsi tidak dapat dibaca.');
  }
};

export const hashToken = (token) => createHash('sha256').update(String(token)).digest('hex');

export const randomToken = (bytes = 32) => randomBytes(bytes).toString('base64url');

export const samaAman = (a, b) => {
  const kiri = Buffer.from(String(a ?? ''), 'utf8');
  const kanan = Buffer.from(String(b ?? ''), 'utf8');
  if (kiri.length !== kanan.length || kiri.length === 0) return false;
  return timingSafeEqual(kiri, kanan);
};

export const hashPassword = (password) => bcrypt.hash(String(password), env.bcryptRounds);

export const verifikasiPassword = (password, hash) =>
  hash ? bcrypt.compare(String(password), String(hash)) : Promise.resolve(false);

// Hash palsu untuk menyamakan waktu respons saat email tidak ditemukan.
export const DUMMY_PASSWORD_HASH = bcrypt.hashSync('sso-dummy-password-timing-only', env.bcryptRounds);
