process.env.NODE_ENV = 'test';
process.env.TOTP_ENABLED = 'true';
process.env.TOTP_ENCRYPTION_KEY = '0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef';
process.env.TOTP_ENFORCE = 'admin';
process.env.TOTP_RECOVERY_CODES = '10';

import assert from 'node:assert/strict';
import test from 'node:test';

const { generate } = await import('otplib');
const {
  buatQr,
  buatRecoveryCodes,
  buatSecret,
  buatUri,
  dekripsiSecret,
  enkripsiSecret,
  hashRecoveryCode,
  verifikasiKode,
  wajibTotp
} = await import('../src/services/totp.service.js');

const EPOCH = 1_800_000_000; // habis dibagi 30 detik

test('secret TOTP dienkripsi AES-256-GCM dan bisa dibuka kembali', () => {
  const secret = buatSecret();
  const terenkripsi = enkripsiSecret(secret);

  assert.notEqual(terenkripsi, secret);
  assert.match(terenkripsi, /^v1:[^:]+:[^:]+:[^:]+$/);
  assert.equal(dekripsiSecret(terenkripsi), secret);
});

test('ciphertext yang diubah ditolak (auth tag gagal)', () => {
  const [versi, iv, tag] = enkripsiSecret(buatSecret()).split(':');
  const rusak = [versi, iv, tag, Buffer.from('tamper').toString('base64')].join(':');
  assert.throws(() => dekripsiSecret(rusak), /tidak dapat dibaca/i);
});

test('kode TOTP valid pada waktu sekarang', async () => {
  const secret = buatSecret();
  const kode = await generate({ secret, epoch: EPOCH });
  const hasil = await verifikasiKode({ secret, token: kode, epoch: EPOCH });

  assert.equal(hasil.valid, true);
  assert.equal(hasil.timeStep, EPOCH / 30);
});

test('toleransi drift hanya +/- satu window 30 detik', async () => {
  const secret = buatSecret();
  const kodeMundur = await generate({ secret, epoch: EPOCH - 30 });
  const kodeMaju = await generate({ secret, epoch: EPOCH + 30 });
  const kodeTerlaluJauh = await generate({ secret, epoch: EPOCH - 60 });

  assert.equal((await verifikasiKode({ secret, token: kodeMundur, epoch: EPOCH })).valid, true);
  assert.equal((await verifikasiKode({ secret, token: kodeMaju, epoch: EPOCH })).valid, true);
  assert.equal((await verifikasiKode({ secret, token: kodeTerlaluJauh, epoch: EPOCH })).valid, false);
});

test('kode yang sama tidak bisa dipakai dua kali (anti-replay)', async () => {
  const secret = buatSecret();
  const kode = await generate({ secret, epoch: EPOCH });

  const pertama = await verifikasiKode({ secret, token: kode, epoch: EPOCH });
  assert.equal(pertama.valid, true);

  const kedua = await verifikasiKode({
    secret,
    token: kode,
    epoch: EPOCH,
    lastStep: pertama.timeStep
  });
  assert.equal(kedua.valid, false);
});

test('kode bukan 6 digit langsung ditolak tanpa melempar error', async () => {
  const secret = buatSecret();
  assert.equal((await verifikasiKode({ secret, token: 'abc', epoch: EPOCH })).valid, false);
  assert.equal((await verifikasiKode({ secret, token: '12345', epoch: EPOCH })).valid, false);
});

test('recovery code: 10 kode unik, format stabil, hash menormalkan spasi/huruf kecil', () => {
  const kode = buatRecoveryCodes(10);
  assert.equal(kode.length, 10);
  assert.equal(new Set(kode).size, 10);
  for (const item of kode) assert.match(item, /^[A-Z2-9]{4}-[A-Z2-9]{4}$/);

  assert.equal(hashRecoveryCode('abcd-efgh'), hashRecoveryCode('ABCD EFGH'));
  assert.equal(hashRecoveryCode('abcd-efgh').length, 64);
  assert.notEqual(hashRecoveryCode('abcd-efgh'), hashRecoveryCode('abcd-efgi'));
});

test('URI otpauth dan QR dibuat lokal (data URI)', async () => {
  const secret = buatSecret();
  const uri = buatUri({ email: 'admin@dinas.go.id', secret });

  assert.match(uri, /^otpauth:\/\/totp\//);
  assert.match(uri, /secret=/);
  assert.match(uri, /issuer=SiPrima/);

  const qr = await buatQr(uri);
  assert.match(qr, /^data:image\/png;base64,/);
});

test('kebijakan enforcement admin/semua', () => {
  assert.equal(wajibTotp({ role: 'admin' }), true);
  assert.equal(wajibTotp({ roleId: 1 }), true);
  assert.equal(wajibTotp({ role: 'operator', roleId: 2 }), false);
});
