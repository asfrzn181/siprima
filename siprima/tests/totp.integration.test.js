process.env.NODE_ENV = 'test';
process.env.TOTP_ENABLED = 'true';
process.env.TOTP_ENCRYPTION_KEY = '0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef';
process.env.TOTP_ENFORCE = 'optional';
process.env.TOTP_RATE_LIMIT_MAX = '100';
process.env.LOGIN_RATE_LIMIT_MAX = '100';
process.env.TOTP_MAX_ATTEMPTS = '5';
process.env.TOTP_LOCK_MINUTES = '1';

import assert from 'node:assert/strict';
import test from 'node:test';
import bcrypt from 'bcryptjs';
import { generate } from 'otplib';
import request from 'supertest';

const aktif = process.env.RUN_MYSQL_TESTS === '1';
const lewati = aktif
  ? false
  : 'Set RUN_MYSQL_TESTS=1 (dan jalankan migrasi 015) untuk menjalankan uji integrasi TOTP.';
const SANDI = 'RahasiaUjiTOTP123!';

const kodeSalah = async (secret) => {
  const kode = await generate({ secret });
  return kode.startsWith('0') ? `1${kode.slice(1)}` : `0${kode.slice(1)}`;
};

const buatAgen = (app) => {
  const agen = request.agent(app);
  let token = '';
  // Ambil token lebih dulu; superagent menyalin cookie jar saat request
  // dibuat, jadi GET csrf harus selesai sebelum post dikonstruksi.
  const csrf = async () => {
    if (!token) {
      const respons = await agen.get('/api/auth/csrf');
      token = respons.body.data.token;
    }
    return token;
  };
  const post = async (jalur, body = {}) => {
    const csrfToken = await csrf();
    return agen.post(jalur).set('x-csrf-token', csrfToken).send(body);
  };
  return { agen, post };
};

test('alur TOTP: enrollment via pengaturan, login 2 tahap, replay, recovery, lockout, admin reset', { skip: lewati }, async () => {
  const { app } = await import('../src/app.js');
  const { query, tutupPool } = await import('../src/config/db.js');
  const { hashSha256 } = await import('../src/utils/hash.js');

  const roleOperator = await query("SELECT id FROM roles WHERE name = 'operator' LIMIT 1");
  const roleAdmin = await query("SELECT id FROM roles WHERE name = 'admin' LIMIT 1");
  assert.ok(roleOperator[0] && roleAdmin[0], 'Peran operator/admin harus sudah di-seed.');

  const email = `totp-${Date.now()}@uji.local`;
  const emailAdmin = `totp-admin-${Date.now()}@uji.local`;
  const hash = await bcrypt.hash(SANDI, 4);

  const operator = await query(
    'INSERT INTO users (email, password_hash, nama, role_id, aktif) VALUES (?, ?, ?, ?, 1)',
    [email, hash, 'Uji TOTP', roleOperator[0].id]
  );
  const userId = operator.insertId;
  const admin = await query(
    'INSERT INTO users (email, password_hash, nama, role_id, aktif) VALUES (?, ?, ?, ?, 1)',
    [emailAdmin, hash, 'Uji Admin TOTP', roleAdmin[0].id]
  );
  const adminId = admin.insertId;

  try {
    const klien = buatAgen(app);

    // 1. Login normal sebelum 2FA aktif.
    const masukAwal = await klien.post('/api/auth/login', { email, password: SANDI });
    assert.equal(masukAwal.status, 200, masukAwal.body.message);
    assert.equal(masukAwal.body.data.profile.totpEnabled, false);

    // 2. Enrollment: secret baru masih pending, aktif setelah kode valid.
    const setup = await klien.post('/api/auth/totp/setup');
    assert.equal(setup.status, 200, setup.body.message);
    assert.match(setup.body.data.qrDataUrl, /^data:image\/png;base64,/);
    assert.ok(setup.body.data.secret);

    const secret = setup.body.data.secret;
    const aktifkan = await klien.post('/api/auth/totp/activate', {
      code: await generate({ secret })
    });
    assert.equal(aktifkan.status, 200, aktifkan.body.message);
    assert.equal(aktifkan.body.data.recoveryCodes.length, 10);

    const kodePemulihan = aktifkan.body.data.recoveryCodes;
    const sesudahAktif = await query(
      'SELECT totp_enabled, totp_confirmed_at, totp_secret_enc FROM users WHERE id = ?',
      [userId]
    );
    assert.equal(sesudahAktif[0].totp_enabled, 1);
    assert.ok(sesudahAktif[0].totp_confirmed_at);
    assert.match(sesudahAktif[0].totp_secret_enc, /^v1:/);
    assert.notEqual(sesudahAktif[0].totp_secret_enc, secret);

    // Kode aktivasi mencatat last_step. Kosongkan agar login berikutnya bisa
    // memakai kode pada window yang sama tanpa menunggu 30 detik.
    await query('UPDATE users SET totp_last_step = NULL WHERE id = ?', [userId]);

    // 3. Login 2 tahap: password tidak langsung membuat sesi.
    await klien.post('/api/auth/logout');
    const login1 = await klien.post('/api/auth/login', { email, password: SANDI });
    assert.equal(login1.status, 200, login1.body.message);
    assert.equal(login1.body.data.totpRequired, true);
    assert.ok(login1.body.data.challengeToken);
    assert.equal(
      (login1.headers['set-cookie'] || []).some((item) => item.startsWith('siprima_session=')),
      false,
      'Sesi penuh tidak boleh dibuat sebelum kode TOTP valid.'
    );

    // 4. Kode salah ditolak.
    const salah = await klien.post('/api/auth/totp/verify', {
      challengeToken: login1.body.data.challengeToken,
      code: await kodeSalah(secret)
    });
    assert.equal(salah.status, 400);
    assert.equal(salah.body.errors[0].code, 'KODE_TOTP_SALAH');

    // 5. Kode benar membuat sesi penuh.
    const kode1 = await generate({ secret });
    const verifikasi1 = await klien.post('/api/auth/totp/verify', {
      challengeToken: login1.body.data.challengeToken,
      code: kode1
    });
    assert.equal(verifikasi1.status, 200, verifikasi1.body.message);
    assert.equal(verifikasi1.body.data.profile.totpEnabled, true);
    assert.equal((await klien.agen.get('/api/auth/session')).status, 200);

    // 6. Replay kode yang sama ditolak.
    await klien.post('/api/auth/logout');
    const login2 = await klien.post('/api/auth/login', { email, password: SANDI });
    const replay = await klien.post('/api/auth/totp/verify', {
      challengeToken: login2.body.data.challengeToken,
      code: kode1
    });
    assert.equal(replay.status, 400);

    // 7. Kode pemulihan sekali pakai bisa menggantikan TOTP.
    const login3 = await klien.post('/api/auth/login', { email, password: SANDI });
    const recovery1 = await klien.post('/api/auth/totp/recovery', {
      challengeToken: login3.body.data.challengeToken,
      code: kodePemulihan[0]
    });
    assert.equal(recovery1.status, 200, recovery1.body.message);

    await klien.post('/api/auth/logout');
    const login4 = await klien.post('/api/auth/login', { email, password: SANDI });
    const recoveryUlang = await klien.post('/api/auth/totp/recovery', {
      challengeToken: login4.body.data.challengeToken,
      code: kodePemulihan[0]
    });
    assert.equal(recoveryUlang.status, 400);
    assert.equal(recoveryUlang.body.errors[0].code, 'KODE_PEMULIHAN_SALAH');

    // 8. Token pre-auth kedaluwarsa ditolak.
    const login5 = await klien.post('/api/auth/login', { email, password: SANDI });
    await query(
      'UPDATE auth_challenges SET expires_at = DATE_SUB(NOW(3), INTERVAL 1 MINUTE) WHERE token_hash = ?',
      [hashSha256(login5.body.data.challengeToken)]
    );
    const kedaluwarsa = await klien.post('/api/auth/totp/verify', {
      challengeToken: login5.body.data.challengeToken,
      code: await generate({ secret })
    });
    assert.equal(kedaluwarsa.status, 401);
    assert.equal(kedaluwarsa.body.errors[0].code, 'TOTP_CHALLENGE_TIDAK_VALID');

    // 9. Lockout sementara setelah 5 kode salah.
    // Bersihkan sisa percobaan dari langkah recovery di atas agar hitungan
    // lockout dimulai dari nol.
    await query(
      'UPDATE users SET totp_failed_attempts = 0, totp_locked_until = NULL WHERE id = ?',
      [userId]
    );
    const login6 = await klien.post('/api/auth/login', { email, password: SANDI });
    let terakhir = null;
    for (let i = 0; i < 5; i += 1) {
      terakhir = await klien.post('/api/auth/totp/verify', {
        challengeToken: login6.body.data.challengeToken,
        code: await kodeSalah(secret)
      });
      assert.equal(terakhir.status, 400);
    }
    const terkunci = await klien.post('/api/auth/totp/verify', {
      challengeToken: login6.body.data.challengeToken,
      code: await kodeSalah(secret)
    });
    assert.equal(terkunci.status, 429);
    const barisTerkunci = await query(
      'SELECT totp_locked_until, (totp_locked_until > NOW(3)) AS terkunci FROM users WHERE id = ?',
      [userId]
    );
    assert.equal(barisTerkunci[0].terkunci, 1);

    // 10. Admin reset: audit tercatat, secret hilang, sesi user dicabut.
    const adminKlien = buatAgen(app);
    const masukAdmin = await adminKlien.post('/api/auth/login', {
      email: emailAdmin,
      password: SANDI
    });
    assert.equal(masukAdmin.status, 200, masukAdmin.body.message);

    const reset = await adminKlien.post(`/api/users/${userId}/totp-reset`);
    assert.equal(reset.status, 200, reset.body.message);

    const sesudahReset = await query(
      'SELECT totp_enabled, totp_secret_enc, totp_reset_required FROM users WHERE id = ?',
      [userId]
    );
    assert.equal(sesudahReset[0].totp_enabled, 0);
    assert.equal(sesudahReset[0].totp_secret_enc, null);
    assert.equal(sesudahReset[0].totp_reset_required, 1);

    const audit = await query(
      `SELECT * FROM audit_log
        WHERE doc_id = ? AND aksi = 'reset autentikasi dua faktor'
        ORDER BY id DESC LIMIT 1`,
      [String(userId)]
    );
    assert.ok(audit[0], 'Audit reset 2FA wajib ada.');
    assert.equal(audit[0].user_id, adminId);
    assert.equal(JSON.stringify(audit[0]).includes(secret), false, 'Secret tidak boleh masuk audit.');

    // 11. Login setelah reset tidak memaksa enrollment di halaman login.
    // Pendaftaran ulang dilakukan pengguna lewat halaman pengaturan akun.
    const login7 = await klien.post('/api/auth/login', { email, password: SANDI });
    assert.equal(login7.status, 200, login7.body.message);
    assert.equal(login7.body.data.totpRequired, undefined);
    assert.equal(login7.body.data.enrollmentRequired, undefined);
    assert.equal(login7.body.data.profile.totpEnabled, false);
    assert.equal((await klien.agen.get('/api/auth/session')).status, 200);

    const tantanganEnroll = await query(
      "SELECT COUNT(*) AS n FROM auth_challenges WHERE user_id = ? AND purpose = 'enroll'",
      [userId]
    );
    assert.equal(tantanganEnroll[0].n, 0, 'Login tidak boleh membuat tantangan enrollment.');

    // 12. Pendaftaran ulang lewat endpoint pengaturan akun (sesi penuh).
    const setupUlang = await klien.post('/api/auth/totp/setup');
    assert.equal(setupUlang.status, 200, setupUlang.body.message);
    const secretBaru = setupUlang.body.data.secret;
    const aktifkanUlang = await klien.post('/api/auth/totp/activate', {
      code: await generate({ secret: secretBaru })
    });
    assert.equal(aktifkanUlang.status, 200, aktifkanUlang.body.message);
    assert.equal(aktifkanUlang.body.data.recoveryCodes.length, 10);

    const sesudahDaftarUlang = await query(
      'SELECT totp_enabled, totp_reset_required FROM users WHERE id = ?',
      [userId]
    );
    assert.equal(sesudahDaftarUlang[0].totp_enabled, 1);
    assert.equal(sesudahDaftarUlang[0].totp_reset_required, 0);
  } finally {
    await query('DELETE FROM audit_log WHERE user_id IN (?, ?)', [userId, adminId]);
    await query('DELETE FROM users WHERE id IN (?, ?)', [userId, adminId]);
    await tutupPool();
  }
});
