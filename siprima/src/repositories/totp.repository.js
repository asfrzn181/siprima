import { one, query } from '../config/db.js';

// Jangan pernah memilih kolom secret di fungsi yang dipakai untuk profil/daftar.
export const ambilTotpUser = (id) =>
  one(
    `SELECT u.id, u.email, u.nama, u.role_id, r.name AS role, u.aktif,
            u.totp_secret_enc, u.totp_enabled, u.totp_confirmed_at,
            u.totp_last_step, u.totp_failed_attempts, u.totp_reset_required,
            (u.totp_locked_until IS NOT NULL AND u.totp_locked_until > NOW(3)) AS terkunci
       FROM users u
       JOIN roles r ON r.id = u.role_id
      WHERE u.id = ?
      LIMIT 1`,
    [id]
  );

export const simpanSecretPending = (id, secretEnc) =>
  query(
    `UPDATE users
        SET totp_secret_enc = ?, totp_enabled = 0, totp_confirmed_at = NULL,
            totp_last_step = NULL, totp_failed_attempts = 0, totp_locked_until = NULL
      WHERE id = ?`,
    [secretEnc, id]
  );

export const aktifkanTotp = async (id, langkah) => {
  const hasil = await query(
    `UPDATE users
        SET totp_enabled = 1, totp_confirmed_at = NOW(3), totp_last_step = ?,
            totp_failed_attempts = 0, totp_locked_until = NULL, totp_reset_required = 0
      WHERE id = ?`,
    [langkah, id]
  );
  return hasil.affectedRows === 1;
};

// Hanya menyimpan langkah jika lebih baru dari langkah terakhir. Ini mencegah
// dua permintaan paralel memakai kode TOTP yang sama.
export const catatTotpBerhasil = async (id, langkah) => {
  const hasil = await query(
    `UPDATE users
        SET totp_last_step = ?, totp_failed_attempts = 0, totp_locked_until = NULL
      WHERE id = ? AND (totp_last_step IS NULL OR totp_last_step < ?)`,
    [langkah, id, langkah]
  );
  return hasil.affectedRows === 1;
};

export const catatTotpGagal = (id, maksPercobaan, kunciMenit) =>
  query(
    // Set penguncian lebih dulu memakai nilai lama, baru tambah hitungan.
    // MySQL mengevaluasi assignment dari kiri ke kanan, sehingga urutan ini
    // memastikan lock aktif tepat pada percobaan ke-`maksPercobaan`.
    `UPDATE users
        SET totp_locked_until = IF(
              totp_failed_attempts + 1 >= ?,
              DATE_ADD(NOW(3), INTERVAL ? MINUTE),
              totp_locked_until
            ),
            totp_failed_attempts = totp_failed_attempts + 1
      WHERE id = ?`,
    [maksPercobaan, kunciMenit, id]
  );

export const resetTotpGagal = (id) =>
  query('UPDATE users SET totp_failed_attempts = 0, totp_locked_until = NULL WHERE id = ?', [id]);

export const nonaktifkanTotp = (id) =>
  query(
    `UPDATE users
        SET totp_secret_enc = NULL, totp_enabled = 0, totp_confirmed_at = NULL,
            totp_last_step = NULL, totp_failed_attempts = 0, totp_locked_until = NULL,
            totp_reset_required = 0
      WHERE id = ?`,
    [id]
  );

// Reset oleh admin: secret dihapus dan user wajib mendaftar ulang saat login.
export const resetTotpAdmin = (id) =>
  query(
    `UPDATE users
        SET totp_secret_enc = NULL, totp_enabled = 0, totp_confirmed_at = NULL,
            totp_last_step = NULL, totp_failed_attempts = 0, totp_locked_until = NULL,
            totp_reset_required = 1
      WHERE id = ?`,
    [id]
  );

export const buatChallenge = async ({
  userId,
  tokenHash,
  purpose,
  expiresAt,
  ip = '',
  userAgent = ''
}) => {
  await query(
    'UPDATE auth_challenges SET used_at = NOW(3) WHERE user_id = ? AND purpose = ? AND used_at IS NULL',
    [userId, purpose]
  );
  const hasil = await query(
    `INSERT INTO auth_challenges (user_id, token_hash, purpose, expires_at, ip, user_agent)
     VALUES (?, ?, ?, ?, ?, ?)`,
    [userId, tokenHash, purpose, expiresAt, String(ip).slice(0, 45), String(userAgent).slice(0, 255)]
  );
  return hasil.insertId;
};

export const cariChallenge = (tokenHash, purpose) =>
  one(
    `SELECT c.*, u.email, u.nama, u.role_id, r.name AS role, u.aktif,
            u.totp_enabled, u.totp_secret_enc, u.totp_last_step, u.totp_reset_required,
            (u.totp_locked_until IS NOT NULL AND u.totp_locked_until > NOW(3)) AS user_terkunci
       FROM auth_challenges c
       JOIN users u ON u.id = c.user_id
       JOIN roles r ON r.id = u.role_id
      WHERE c.token_hash = ? AND c.purpose = ?
        AND c.used_at IS NULL AND c.expires_at > NOW(3)
      LIMIT 1`,
    [tokenHash, purpose]
  );

export const tambahPercobaanChallenge = (id) =>
  query('UPDATE auth_challenges SET attempts = attempts + 1 WHERE id = ?', [id]);

export const tandaiChallengeDipakai = (id) =>
  query('UPDATE auth_challenges SET used_at = NOW(3) WHERE id = ? AND used_at IS NULL', [id]);

export const hapusChallengeUser = (userId) =>
  query('UPDATE auth_challenges SET used_at = NOW(3) WHERE user_id = ? AND used_at IS NULL', [userId]);

export const simpanRecoveryCodes = async (userId, hashes) => {
  await query('DELETE FROM totp_recovery_codes WHERE user_id = ?', [userId]);
  if (!hashes.length) return;
  const nilai = hashes.map(() => '(?, ?)').join(', ');
  const params = hashes.flatMap((hash) => [userId, hash]);
  await query(`INSERT INTO totp_recovery_codes (user_id, code_hash) VALUES ${nilai}`, params);
};

export const cariRecoveryAktif = (userId, codeHash) =>
  one(
    `SELECT * FROM totp_recovery_codes
      WHERE user_id = ? AND code_hash = ? AND used_at IS NULL
      LIMIT 1`,
    [userId, codeHash]
  );

export const pakaiRecovery = (id) =>
  query('UPDATE totp_recovery_codes SET used_at = NOW(3) WHERE id = ? AND used_at IS NULL', [id]);

export const hitungRecoveryTersisa = async (userId) => {
  const row = await one(
    'SELECT COUNT(*) AS jumlah FROM totp_recovery_codes WHERE user_id = ? AND used_at IS NULL',
    [userId]
  );
  return Number(row?.jumlah || 0);
};

export const hapusRecoveryCodes = (userId) =>
  query('DELETE FROM totp_recovery_codes WHERE user_id = ?', [userId]);
