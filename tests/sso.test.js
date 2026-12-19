process.env.NODE_ENV = 'test';

import assert from 'node:assert/strict';
import { createHash, createSign, generateKeyPairSync } from 'node:crypto';
import test from 'node:test';
import request from 'supertest';

const { env } = await import('../src/config/env.js');
const { app } = await import('../src/app.js');
const {
  buatPermintaanOtorisasi,
  dekripsiState,
  enkripsiState,
  jalurTujuanAman,
  petakanPeranSso,
  validasiKlaimIdToken,
  verifikasiJwtRs256
} = await import('../src/services/sso.service.js');

const ISSUER = 'http://localhost:3100/sso';
const CLIENT_ID = 'siprima';

test('pemetaan peran SSO mengikuti prioritas admin > operator > pimpinan > bidang', () => {
  assert.equal(
    petakanPeranSso({ roles: ['user', 'operator', 'admin'], bidang: ['SEK'] }).role,
    'admin'
  );
  assert.equal(petakanPeranSso({ roles: ['user', 'pimpinan', 'operator'] }).role, 'operator');
  assert.equal(
    petakanPeranSso({
      roles: ['pimpinan'],
      bidang: ['SEK'],
      roles_bidang: { SEK: ['operator'] }
    }).role,
    'operator'
  );
  assert.equal(petakanPeranSso({ roles: ['user'] }).role, null);
  assert.equal(
    petakanPeranSso({
      roles: ['user'],
      bidang: ['SEK'],
      roles_bidang: { SEK: ['admin'] }
    }).role,
    null,
    'admin tidak boleh berlaku khusus bidang'
  );
  assert.equal(
    petakanPeranSso({
      roles: ['user'],
      bidang: [],
      roles_bidang: { SEK: ['bidang'] }
    }).role,
    null,
    'peran bidang tidak berlaku tanpa keanggotaan bidang aktif'
  );
});

test('pemetaan peran bidang mengambil kandidat kode bidang yang tepat', () => {
  const scoped = petakanPeranSso({
    roles: ['user'],
    bidang: ['SEK', 'BID'],
    roles_bidang: { BID: ['bidang'] }
  });
  assert.equal(scoped.role, 'bidang');
  assert.deepEqual(scoped.kandidatBidang, ['BID']);

  const prioritasBidang = petakanPeranSso({
    roles: ['user'],
    bidang: ['SEK', 'BID'],
    roles_bidang: { BID: ['bidang'], SEK: ['pimpinan'] }
  });
  assert.equal(prioritasBidang.role, 'pimpinan');

  const globalBidang = petakanPeranSso({ roles: ['bidang'], bidang: ['SEK', 'BID'] });
  assert.equal(globalBidang.role, 'bidang');
  assert.deepEqual(globalBidang.kandidatBidang, ['SEK', 'BID']);
});

test('state OIDC dienkripsi AES-GCM dan menolak manipulasi/kedaluwarsa', () => {
  const exp = Math.floor(Date.now() / 1000) + 60;
  const data = { state: 'state-rahasia', nonce: 'nonce-1', verifier: 'verifier-1', next: '/dashboard.html', exp };
  const token = enkripsiState(data);
  assert.equal(token.includes('state-rahasia'), false);
  assert.match(token, /^v1\./);
  assert.deepEqual(dekripsiState(token), data);

  const bagian = token.split('.');
  bagian[3] = `${bagian[3][0] === 'A' ? 'B' : 'A'}${bagian[3].slice(1)}`;
  assert.equal(dekripsiState(bagian.join('.')), null);

  const kedaluwarsa = enkripsiState({ ...data, exp: Math.floor(Date.now() / 1000) - 5 });
  assert.equal(dekripsiState(kedaluwarsa), null);
  assert.equal(dekripsiState('sembarang'), null);
});

test('parameter otorisasi OIDC memuat PKCE S256, state, dan nonce', () => {
  const hasil = buatPermintaanOtorisasi('/dashboard.html');
  const url = new URL(hasil.url);
  const dasarIssuer = new URL(env.SSO_ISSUER);
  assert.equal(url.pathname, `${dasarIssuer.pathname.replace(/\/+$/, '')}/auth`);
  assert.equal(url.searchParams.get('response_type'), 'code');
  assert.equal(url.searchParams.get('code_challenge_method'), 'S256');
  assert.equal(url.searchParams.get('redirect_uri'), env.SSO_REDIRECT_URI);
  assert.ok(url.searchParams.get('state'));
  assert.ok(url.searchParams.get('nonce'));
  assert.ok(url.searchParams.get('code_challenge'));

  const state = dekripsiState(hasil.cookieValue);
  assert.ok(state);
  assert.equal(state.state, url.searchParams.get('state'));
  assert.equal(state.nonce, url.searchParams.get('nonce'));
  assert.equal(state.next, '/dashboard.html');
  assert.ok(state.verifier.length >= 43);
  const challenge = createHash('sha256').update(state.verifier).digest('base64url');
  assert.equal(challenge, url.searchParams.get('code_challenge'));
});

test('pengalihan tujuan hanya menerima jalur internal aplikasi', () => {
  assert.equal(jalurTujuanAman('/dashboard.html', ''), '/dashboard.html');
  assert.equal(
    jalurTujuanAman('/siprima/dashboard.html', '/siprima'),
    '/siprima/dashboard.html'
  );
  assert.equal(jalurTujuanAman('/dashboard.html', '/siprima'), '');
  assert.equal(jalurTujuanAman('//evil.example', ''), '');
  assert.equal(jalurTujuanAman('https://evil.example', ''), '');
  assert.equal(jalurTujuanAman('/\\evil', ''), '');
  assert.equal(jalurTujuanAman('/ok\r\nSet-Cookie: x', ''), '');
  assert.equal(jalurTujuanAman('', ''), '');
});

test('verifikasi JWT RS256 dan klaim ID token menolak token tidak sah', () => {
  const { publicKey, privateKey } = generateKeyPairSync('rsa', {
    modulusLength: 2048
  });
  const b64 = (obj) => Buffer.from(JSON.stringify(obj)).toString('base64url');
  const tanda = (header, claims, kunci = privateKey) => {
    const data = `${b64(header)}.${b64(claims)}`;
    const signer = createSign('RSA-SHA256');
    signer.update(data);
    signer.end();
    return `${data}.${signer.sign(kunci).toString('base64url')}`;
  };

  const now = Math.floor(Date.now() / 1000);
  const klaimDasar = {
    iss: ISSUER,
    aud: CLIENT_ID,
    sub: '7',
    nonce: 'nonce-abc',
    iat: now,
    exp: now + 300
  };
  const token = tanda({ alg: 'RS256', typ: 'JWT', kid: 'k1' }, klaimDasar);
  const hasil = verifikasiJwtRs256(token, publicKey);
  assert.equal(hasil.claims.sub, '7');
  assert.equal(hasil.header.kid, 'k1');

  const opsi = { nonce: 'nonce-abc', issuer: ISSUER, clientId: CLIENT_ID, nowDetik: now };
  assert.doesNotThrow(() => validasiKlaimIdToken(hasil.claims, opsi));
  assert.throws(() => validasiKlaimIdToken(hasil.claims, { ...opsi, nonce: 'salah' }), /Nonce/);
  assert.throws(
    () => validasiKlaimIdToken({ ...hasil.claims, iss: 'http://evil/sso' }, opsi),
    /Issuer/
  );
  assert.throws(
    () => validasiKlaimIdToken({ ...hasil.claims, aud: 'aplikasi-lain' }, opsi),
    /Audience/
  );
  assert.throws(
    () => validasiKlaimIdToken({ ...hasil.claims, exp: now - 120 }, opsi),
    /kedaluwarsa/
  );
  assert.throws(() => validasiKlaimIdToken({ ...hasil.claims, sub: '' }, opsi), /Subjek/);

  const rusak = `${token.slice(0, -2)}xx`;
  assert.throws(() => verifikasiJwtRs256(rusak, publicKey), /tanda tangan|Tanda tangan/i);

  const tanpaAlg = `${b64({ alg: 'none' })}.${b64(klaimDasar)}.eA`;
  assert.throws(() => verifikasiJwtRs256(tanpaAlg, publicKey), /RS256/);
});

test('endpoint status SSO tersedia untuk halaman login', async () => {
  const respons = await request(app).get('/api/auth/sso/status');
  assert.equal(respons.status, 200);
  assert.equal(respons.body.status, 'success');
  assert.equal(respons.body.data.enabled, Boolean(env.SSO_ENABLED));

  if (!env.SSO_ENABLED) {
    const mulai = await request(app).get('/api/auth/sso/login');
    assert.equal(mulai.status, 302);
    assert.match(mulai.headers.location, /sso_error=sso_nonaktif$/);
  }
});
