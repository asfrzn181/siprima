import {
  createCipheriv,
  createDecipheriv,
  createHash,
  createPublicKey,
  randomBytes,
  verify as verifikasiTandaTangan
} from 'node:crypto';
import bcrypt from 'bcryptjs';
import { env } from '../config/env.js';
import { PERAN } from '../constants/index.js';
import {
  cariUserByEmail,
  cariUserBySsoSub,
  perbaruiAkunSso,
  simpanUser
} from '../repositories/user.repository.js';
import { cariBidangByKode } from '../repositories/master.repository.js';

export const NAMA_COOKIE_STATE = 'siprima_sso_state';
export const MASA_BERLAKU_STATE_MS = 10 * 60 * 1000;

const JANGKA_JWKS_MS = 5 * 60 * 1000;
const TOLERANSI_WAKTU_DETIK = 60;
const AAD_STATE = Buffer.from('siprima:sso-state:v1', 'utf8');
const URUTAN_PERAN = [PERAN.ADMIN, PERAN.OPERATOR, PERAN.PIMPINAN, PERAN.BIDANG];

export class GalatSso extends Error {
  constructor(kode, pesan = '') {
    super(pesan || kode);
    this.name = 'GalatSso';
    this.kode = kode;
  }
}

let cacheJwks = { kunci: new Map(), waktu: 0 };

const kunciCookie = () => createHash('sha256').update(env.SSO_COOKIE_SECRET, 'utf8').digest();

// State OIDC (state, nonce, PKCE verifier, next) disimpan di cookie terenkripsi
// AES-256-GCM agar tidak bisa dibaca atau dimanipulasi browser.
export const enkripsiState = (data) => {
  const iv = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm', kunciCookie(), iv);
  cipher.setAAD(AAD_STATE);
  const ciphertext = Buffer.concat([cipher.update(JSON.stringify(data), 'utf8'), cipher.final()]);
  return [
    'v1',
    iv.toString('base64url'),
    cipher.getAuthTag().toString('base64url'),
    ciphertext.toString('base64url')
  ].join('.');
};

export const dekripsiState = (token) => {
  try {
    const bagian = String(token || '').split('.');
    if (bagian.length !== 4 || bagian[0] !== 'v1') return null;
    const decipher = createDecipheriv(
      'aes-256-gcm',
      kunciCookie(),
      Buffer.from(bagian[1], 'base64url')
    );
    decipher.setAAD(AAD_STATE);
    decipher.setAuthTag(Buffer.from(bagian[2], 'base64url'));
    const polos = Buffer.concat([
      decipher.update(Buffer.from(bagian[3], 'base64url')),
      decipher.final()
    ]);
    const data = JSON.parse(polos.toString('utf8'));
    if (!data || typeof data !== 'object' || Array.isArray(data)) return null;
    if (!Number.isFinite(data.exp) || data.exp < Math.floor(Date.now() / 1000)) return null;
    return data;
  } catch {
    return null;
  }
};

// Hanya izinkan tujuan redirect internal aplikasi (mencegah open redirect).
export const jalurTujuanAman = (nilai, basePath = env.BASE_PATH) => {
  const teks = String(nilai || '').trim();
  if (!teks || teks.length > 512) return '';
  if (!teks.startsWith('/') || teks.startsWith('//')) return '';
  if (teks.includes('\\')) return '';
  if ([...teks].some((karakter) => karakter.charCodeAt(0) < 32 || karakter.charCodeAt(0) === 127)) {
    return '';
  }
  if (teks.includes('://')) return '';
  if (basePath) {
    if (teks === basePath) return `${basePath}/`;
    if (!teks.startsWith(`${basePath}/`)) return '';
  }
  return teks;
};

const daftarSlug = (nilai) =>
  (Array.isArray(nilai) ? nilai : [])
    .map((item) => String(item || '').trim().toLowerCase())
    .filter(Boolean);

const daftarKodeBidang = (nilai) => {
  const kode = (Array.isArray(nilai) ? nilai : [])
    .map((item) => String(item || '').trim())
    .filter(Boolean);
  return [...new Set(kode)];
};

const petaPeranBidang = (nilai, kodeAktif) => {
  if (!nilai || typeof nilai !== 'object' || Array.isArray(nilai)) return {};
  const hasil = {};
  for (const [kodeMentah, daftar] of Object.entries(nilai)) {
    const kode = String(kodeMentah || '').trim();
    if (!kode || !kodeAktif.has(kode)) continue;
    const slug = daftarSlug(daftar)
      // `admin` selalu global dan tidak pernah berlaku khusus bidang.
      .filter((item) => item !== PERAN.ADMIN);
    if (slug.length) hasil[kode] = new Set(slug);
  }
  return hasil;
};

// Memetakan klaim peran SSO ke peran lokal SiPrima.
// Prioritas: admin > operator > pimpinan > bidang (global maupun per bidang).
export const petakanPeranSso = (klaim = {}) => {
  const global = new Set(daftarSlug(klaim.roles));
  const bidangKlaim = daftarKodeBidang(klaim.bidang);
  const kodeAktif = new Set(bidangKlaim);
  const scoped = petaPeranBidang(klaim.roles_bidang, kodeAktif);

  for (const peran of URUTAN_PERAN) {
    if (global.has(peran)) {
      return {
        role: peran,
        kandidatBidang: peran === PERAN.BIDANG ? bidangKlaim : []
      };
    }

    const kode = Object.entries(scoped)
      .filter(([, daftar]) => daftar.has(peran))
      .map(([kodeBidang]) => kodeBidang);
    if (kode.length) {
      return {
        role: peran,
        kandidatBidang: peran === PERAN.BIDANG ? kode : []
      };
    }
  }

  return { role: null, kandidatBidang: [] };
};

export const buatPermintaanOtorisasi = (next = '') => {
  const verifier = randomBytes(48).toString('base64url');
  const challenge = createHash('sha256').update(verifier).digest('base64url');
  const state = randomBytes(24).toString('base64url');
  const nonce = randomBytes(24).toString('base64url');
  const exp = Math.floor(Date.now() / 1000) + MASA_BERLAKU_STATE_MS / 1000;

  const url = new URL(`${env.SSO_ISSUER}/auth`);
  url.searchParams.set('client_id', env.SSO_CLIENT_ID);
  url.searchParams.set('redirect_uri', env.SSO_REDIRECT_URI);
  url.searchParams.set('response_type', 'code');
  url.searchParams.set('scope', env.SSO_SCOPE);
  url.searchParams.set('state', state);
  url.searchParams.set('nonce', nonce);
  url.searchParams.set('code_challenge', challenge);
  url.searchParams.set('code_challenge_method', 'S256');

  return {
    url: url.toString(),
    cookieValue: enkripsiState({ state, nonce, verifier, next: next || '', exp }),
    maxAgeMs: MASA_BERLAKU_STATE_MS
  };
};

export const tukarCode = async ({ code, codeVerifier }) => {
  const body = new URLSearchParams({
    grant_type: 'authorization_code',
    code,
    redirect_uri: env.SSO_REDIRECT_URI,
    code_verifier: codeVerifier
  });
  const headers = {
    accept: 'application/json',
    'content-type': 'application/x-www-form-urlencoded'
  };
  if (env.SSO_CLIENT_SECRET) {
    const kredensial = `${encodeURIComponent(env.SSO_CLIENT_ID)}:${encodeURIComponent(
      env.SSO_CLIENT_SECRET
    )}`;
    headers.authorization = `Basic ${Buffer.from(kredensial, 'utf8').toString('base64')}`;
  } else {
    body.set('client_id', env.SSO_CLIENT_ID);
  }

  let respons;
  try {
    respons = await fetch(`${env.SSO_ISSUER}/token`, {
      method: 'POST',
      headers,
      body: body.toString(),
      signal: AbortSignal.timeout(env.SSO_TIMEOUT_MS)
    });
  } catch (galat) {
    throw new GalatSso('sso_gagal', `Token endpoint tidak dapat dihubungi: ${galat.message}`);
  }

  let data = null;
  try {
    data = await respons.json();
  } catch {
    data = null;
  }
  if (!respons.ok) {
    const alasan = data?.error_description || data?.error || `HTTP ${respons.status}`;
    throw new GalatSso('sso_gagal', `Token endpoint menolak permintaan: ${alasan}`);
  }
  if (!data || typeof data.id_token !== 'string') {
    throw new GalatSso('sso_gagal', 'Token endpoint tidak mengembalikan id_token.');
  }
  return data;
};

export const bacaHeaderJwt = (token) => {
  const bagian = String(token || '').split('.');
  if (bagian.length !== 3 || !bagian[0] || !bagian[1] || !bagian[2]) {
    throw new GalatSso('sso_gagal', 'Format ID token tidak valid.');
  }
  try {
    const header = JSON.parse(Buffer.from(bagian[0], 'base64url').toString('utf8'));
    if (!header || typeof header !== 'object' || Array.isArray(header)) {
      throw new Error('header bukan objek');
    }
    return header;
  } catch {
    throw new GalatSso('sso_gagal', 'Header ID token tidak valid.');
  }
};

export const verifikasiJwtRs256 = (token, kunciPublik) => {
  const bagian = String(token || '').split('.');
  if (bagian.length !== 3) throw new GalatSso('sso_gagal', 'Format ID token tidak valid.');
  const [kepala, isi, tanda] = bagian;
  if (!kepala || !isi || !tanda) throw new GalatSso('sso_gagal', 'Format ID token tidak valid.');

  let header;
  let claims;
  try {
    header = JSON.parse(Buffer.from(kepala, 'base64url').toString('utf8'));
    claims = JSON.parse(Buffer.from(isi, 'base64url').toString('utf8'));
  } catch {
    throw new GalatSso('sso_gagal', 'ID token tidak dapat dibaca.');
  }
  if (!header || header.alg !== 'RS256') {
    throw new GalatSso('sso_gagal', 'Algoritma ID token harus RS256.');
  }
  if (!claims || typeof claims !== 'object' || Array.isArray(claims)) {
    throw new GalatSso('sso_gagal', 'Klaim ID token tidak valid.');
  }
  if (!kunciPublik) throw new GalatSso('sso_gagal', 'Kunci publik JWKS tidak tersedia.');

  let sah = false;
  try {
    sah = verifikasiTandaTangan(
      'RSA-SHA256',
      Buffer.from(`${kepala}.${isi}`, 'ascii'),
      kunciPublik,
      Buffer.from(tanda, 'base64url')
    );
  } catch {
    sah = false;
  }
  if (!sah) throw new GalatSso('sso_gagal', 'Tanda tangan ID token tidak valid.');
  return { header, claims };
};

export const validasiKlaimIdToken = (
  claims,
  {
    nonce,
    issuer = env.SSO_ISSUER,
    clientId = env.SSO_CLIENT_ID,
    nowDetik = Math.floor(Date.now() / 1000)
  } = {}
) => {
  if (!claims || typeof claims !== 'object') {
    throw new GalatSso('sso_gagal', 'Klaim ID token tidak valid.');
  }
  if (claims.iss !== issuer) throw new GalatSso('sso_gagal', 'Issuer ID token tidak cocok.');

  const aud = (Array.isArray(claims.aud) ? claims.aud : [claims.aud]).map((item) => String(item));
  if (!aud.includes(String(clientId))) {
    throw new GalatSso('sso_gagal', 'Audience ID token tidak cocok.');
  }
  if (aud.length > 1 && claims.azp && String(claims.azp) !== String(clientId)) {
    throw new GalatSso('sso_gagal', 'Authorized party ID token tidak cocok.');
  }
  if (!Number.isFinite(claims.exp) || claims.exp + TOLERANSI_WAKTU_DETIK <= nowDetik) {
    throw new GalatSso('sso_gagal', 'ID token sudah kedaluwarsa.');
  }
  if (!Number.isFinite(claims.iat) || claims.iat > nowDetik + 300) {
    throw new GalatSso('sso_gagal', 'Waktu terbit ID token tidak valid.');
  }
  if (Number.isFinite(claims.nbf) && claims.nbf > nowDetik + TOLERANSI_WAKTU_DETIK) {
    throw new GalatSso('sso_gagal', 'ID token belum berlaku.');
  }
  if (!nonce || typeof claims.nonce !== 'string' || claims.nonce !== nonce) {
    throw new GalatSso('sso_gagal', 'Nonce ID token tidak cocok.');
  }
  const sub = typeof claims.sub === 'string' ? claims.sub.trim() : '';
  if (!sub || sub.length > 64) throw new GalatSso('sso_gagal', 'Subjek ID token tidak valid.');
  return claims;
};

const muatJwks = async (paksa = false) => {
  const masihSegar = cacheJwks.kunci.size > 0 && Date.now() - cacheJwks.waktu < JANGKA_JWKS_MS;
  if (!paksa && masihSegar) return cacheJwks;

  let respons;
  try {
    respons = await fetch(`${env.SSO_ISSUER}/jwks`, {
      headers: { accept: 'application/json' },
      signal: AbortSignal.timeout(env.SSO_TIMEOUT_MS)
    });
  } catch (galat) {
    throw new GalatSso('sso_gagal', `JWKS tidak dapat dihubungi: ${galat.message}`);
  }
  if (!respons.ok) throw new GalatSso('sso_gagal', `JWKS merespons HTTP ${respons.status}.`);

  let data;
  try {
    data = await respons.json();
  } catch {
    throw new GalatSso('sso_gagal', 'JWKS tidak dapat dibaca.');
  }
  if (!data || !Array.isArray(data.keys)) {
    throw new GalatSso('sso_gagal', 'Format JWKS tidak valid.');
  }

  const kunci = new Map();
  for (const jwk of data.keys) {
    if (!jwk || jwk.kty !== 'RSA' || !jwk.kid) continue;
    if (jwk.use && jwk.use !== 'sig') continue;
    if (jwk.alg && jwk.alg !== 'RS256') continue;
    try {
      kunci.set(
        String(jwk.kid),
        createPublicKey({ key: { kty: jwk.kty, n: jwk.n, e: jwk.e }, format: 'jwk' })
      );
    } catch {
      // Lewati kunci yang rusak; kunci lain masih bisa dipakai.
    }
  }
  if (!kunci.size) throw new GalatSso('sso_gagal', 'JWKS tidak memuat kunci RSA yang valid.');
  cacheJwks = { kunci, waktu: Date.now() };
  return cacheJwks;
};

export const verifikasiIdToken = async (idToken, { nonce }) => {
  const header = bacaHeaderJwt(idToken);
  if (header.alg !== 'RS256') throw new GalatSso('sso_gagal', 'Algoritma ID token harus RS256.');
  const kid = String(header.kid || '').trim();
  if (!kid) throw new GalatSso('sso_gagal', 'ID token tidak memuat kid.');

  let jwks = await muatJwks(false);
  let kunci = jwks.kunci.get(kid);
  if (!kunci) {
    jwks = await muatJwks(true);
    kunci = jwks.kunci.get(kid);
  }
  if (!kunci) throw new GalatSso('sso_gagal', 'Kunci publik untuk ID token tidak ditemukan.');

  const { claims } = verifikasiJwtRs256(idToken, kunci);
  validasiKlaimIdToken(claims, { nonce });
  return claims;
};

// Menyelesaikan akun lokal dari klaim SSO: tautkan lewat sub/email, sinkronkan
// nama/peran/bidang, dan buat akun baru bila SSO_AUTO_PROVISION=true.
export const selesaikanAkunSso = async (klaim) => {
  const peta = petakanPeranSso(klaim);
  if (!peta.role) {
    throw new GalatSso(
      'sso_peran',
      'Akun SSO belum memiliki peran yang dikenali SiPrima (admin/operator/pimpinan/bidang).'
    );
  }

  let bidang = null;
  if (peta.role === PERAN.BIDANG) {
    for (const kode of peta.kandidatBidang) {
      const master = await cariBidangByKode(kode);
      if (master && master.aktif) {
        bidang = master.kode;
        break;
      }
    }
    if (!bidang) {
      throw new GalatSso(
        'sso_bidang',
        'Bidang akun SSO belum terdaftar atau tidak aktif di master bidang SiPrima.'
      );
    }
  }

  const sub = String(klaim.sub || '').trim();
  const email = String(klaim.email || '').trim().toLowerCase();
  const namaMentah = String(klaim.name || klaim.preferred_username || email || 'Pengguna SSO').trim();
  const nama = (namaMentah || 'Pengguna SSO').slice(0, 120);
  const dataSinkron = { ssoSub: sub, nama, role: peta.role, bidang };

  const tertaut = await cariUserBySsoSub(sub);
  if (tertaut) {
    if (!tertaut.aktif) throw new GalatSso('sso_nonaktif', 'Akun SiPrima tidak aktif.');
    const diperbarui = await perbaruiAkunSso(tertaut.id, dataSinkron);
    return { id: diperbarui.id, dibuat: false, profil: diperbarui };
  }

  if (!email || email.length > 200 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    throw new GalatSso('sso_email', 'Akun SSO tidak memiliki email yang valid.');
  }

  const seEmail = await cariUserByEmail(email);
  if (seEmail) {
    if (!seEmail.aktif) throw new GalatSso('sso_nonaktif', 'Akun SiPrima tidak aktif.');
    if (seEmail.ssoSub && seEmail.ssoSub !== sub) {
      throw new GalatSso('sso_akun', 'Email akun sudah ditautkan ke identitas SSO lain.');
    }
    const diperbarui = await perbaruiAkunSso(seEmail.id, dataSinkron);
    return { id: diperbarui.id, dibuat: false, profil: diperbarui };
  }

  if (!env.SSO_AUTO_PROVISION) {
    throw new GalatSso('sso_akun', 'Akun belum terdaftar di SiPrima dan provisi otomatis nonaktif.');
  }

  // Kata sandi acak tidak pernah diketahui pengguna; akun ini hanya masuk lewat SSO.
  const passwordHash = await bcrypt.hash(randomBytes(32).toString('hex'), env.BCRYPT_ROUNDS);
  const baru = await simpanUser({
    email,
    passwordHash,
    nama,
    role: peta.role,
    bidang,
    aktif: true,
    ssoSub: sub
  });
  return { id: baru.id, dibuat: true, profil: baru };
};
