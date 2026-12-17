import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { env } from '../config/env.js';

const buatJwksBaru = () => {
  const { publicKey, privateKey } = crypto.generateKeyPairSync('rsa', { modulusLength: 2048 });
  const publik = publicKey.export({ format: 'jwk' });
  const privat = privateKey.export({ format: 'jwk' });
  const kid = crypto
    .createHash('sha256')
    .update(JSON.stringify({ kty: publik.kty, n: publik.n, e: publik.e }))
    .digest('base64url')
    .slice(0, 16);

  return {
    keys: [
      {
        ...privat,
        alg: 'RS256',
        use: 'sig',
        kid
      }
    ]
  };
};

const validasiJwks = (data) => {
  if (!data || !Array.isArray(data.keys) || data.keys.length === 0) return false;
  return data.keys.every(
    (kunci) =>
      kunci &&
      typeof kunci === 'object' &&
      typeof kunci.kty === 'string' &&
      typeof kunci.kid === 'string' &&
      typeof kunci.d === 'string'
  );
};

// Memuat JWKS persisten. Jika belum ada, buat sekali dan simpan ke file privat
// (mode 0600). Jangan regenerate otomatis bila file rusak agar token/sesi lama
// tidak diam-diam menjadi tidak valid; tampilkan error yang jelas.
export const muatAtauBuatJwks = () => {
  const lokasi = env.jwksPath;

  if (fs.existsSync(lokasi)) {
    let data;
    try {
      data = JSON.parse(fs.readFileSync(lokasi, 'utf8'));
    } catch (galat) {
      throw new Error(
        `File JWKS ${lokasi} tidak dapat dibaca (${galat.message}). Perbaiki atau pulihkan dari backup; jangan hapus jika masih ada sesi aktif.`
      );
    }
    if (!validasiJwks(data)) {
      throw new Error(`File JWKS ${lokasi} tidak valid atau tidak memiliki private key.`);
    }
    return data;
  }

  fs.mkdirSync(path.dirname(lokasi), { recursive: true });
  const baru = buatJwksBaru();
  const sementara = `${lokasi}.${process.pid}.tmp`;
  fs.writeFileSync(sementara, `${JSON.stringify(baru, null, 2)}\n`, { mode: 0o600 });
  fs.renameSync(sementara, lokasi);
  try {
    fs.chmodSync(lokasi, 0o600);
  } catch {
    // chmod tidak berlaku penuh di Windows; abaikan.
  }
  console.log(`[sso] JWKS baru dibuat di ${lokasi}`);
  return baru;
};
