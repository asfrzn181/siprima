import { createHash, randomBytes } from 'node:crypto';
import QRCode from 'qrcode';
import { generateSecret, generateURI, verify } from 'otplib';
import { env } from '../config/env.js';
import { AppError } from '../utils/AppError.js';
import { dekripsi, enkripsi } from '../utils/crypto.js';

const ALFABET_PEMULIHAN = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

export const totpAktif = () => env.totpEnabled;

export const pastikanTotpAktif = () => {
  if (!env.totpEnabled) {
    throw new AppError(400, 'TOTP_NONAKTIF', 'Autentikasi dua faktor sedang dinonaktifkan server.');
  }
};

export const enkripsiSecret = enkripsi;

export const dekripsiSecret = (teks) => {
  try {
    return dekripsi(teks);
  } catch {
    throw new AppError(500, 'TOTP_SECRET_RUSAK', 'Secret autentikasi tidak dapat dibaca.');
  }
};

export const buatSecret = () => generateSecret();

export const buatUri = ({ email, secret }) =>
  generateURI({ issuer: env.totpIssuer, label: String(email || ''), secret });

export const buatQr = (uri) =>
  QRCode.toDataURL(uri, { errorCorrectionLevel: 'M', margin: 1, width: 240 });

export const verifikasiKode = async ({ secret, token, lastStep = null, epoch = null }) => {
  const kode = String(token || '').trim();
  if (!/^\d{6}$/.test(kode)) return { valid: false, timeStep: null };
  try {
    const opsi = {
      secret,
      token: kode,
      algorithm: 'sha1',
      digits: 6,
      period: 30,
      epochTolerance: 30
    };
    if (epoch !== null && epoch !== undefined) opsi.epoch = Number(epoch);
    if (lastStep !== null && lastStep !== undefined && lastStep !== '') {
      opsi.afterTimeStep = Number(lastStep);
    }
    const hasil = await verify(opsi);
    return {
      valid: Boolean(hasil?.valid),
      timeStep: hasil?.timeStep === undefined || hasil?.timeStep === null ? null : Number(hasil.timeStep)
    };
  } catch {
    return { valid: false, timeStep: null };
  }
};

export const buatRecoveryCodes = (jumlah = env.recoveryCodes) => {
  const daftar = [];
  for (let i = 0; i < jumlah; i += 1) {
    const acak = randomBytes(8);
    let teks = '';
    for (let j = 0; j < 8; j += 1) {
      teks += ALFABET_PEMULIHAN[acak[j] % ALFABET_PEMULIHAN.length];
    }
    daftar.push(`${teks.slice(0, 4)}-${teks.slice(4)}`);
  }
  return daftar;
};

export const hashRecoveryCode = (kode) =>
  createHash('sha256')
    .update(
      String(kode || '')
        .replace(/[^A-Za-z0-9]/g, '')
        .toUpperCase()
    )
    .digest('hex');
