import { one, query } from '../config/db.js';

export const normalisasiEmail = (email) => String(email || '').trim().toLowerCase();

export const cariUserByEmail = (email) =>
  one('SELECT * FROM sso_users WHERE email = ? LIMIT 1', [normalisasiEmail(email)]);

export const cariUserById = (id) => one('SELECT * FROM sso_users WHERE id = ? LIMIT 1', [id]);

export const cariUserLoginById = (id) =>
  one(
    `SELECT u.*, (u.totp_locked_until IS NOT NULL AND u.totp_locked_until > NOW(3)) AS totp_terkunci
       FROM sso_users u WHERE u.id = ? LIMIT 1`,
    [id]
  );

export const buatUser = async ({ email, name, passwordHash, role = 'user' }) => {
  const hasil = await query(
    `INSERT INTO sso_users (email, name, password_hash, role)
     VALUES (?, ?, ?, ?)`,
    [normalisasiEmail(email), String(name).trim(), passwordHash, String(role || 'user').trim()]
  );
  return cariUserById(hasil.insertId);
};

export const perbaruiLoginTerakhir = (id) =>
  query('UPDATE sso_users SET last_login_at = NOW(3) WHERE id = ?', [id]);

export const simpanPendingTotp = (id, pendingEnc) =>
  query('UPDATE sso_users SET totp_pending_enc = ? WHERE id = ? AND totp_enabled = 0', [
    pendingEnc,
    id
  ]);

export const aktifkanTotp = (id, secretEnc, langkah) =>
  query(
    `UPDATE sso_users
        SET totp_enabled = 1,
            totp_secret_enc = ?,
            totp_pending_enc = NULL,
            totp_last_step = ?,
            totp_failed_attempts = 0,
            totp_locked_until = NULL,
            totp_reset_required = 0
      WHERE id = ? AND totp_enabled = 0`,
    [secretEnc, langkah, id]
  );

export const nonaktifkanTotp = (id) =>
  query(
    `UPDATE sso_users
        SET totp_enabled = 0,
            totp_secret_enc = NULL,
            totp_pending_enc = NULL,
            totp_last_step = NULL,
            totp_failed_attempts = 0,
            totp_locked_until = NULL
      WHERE id = ?`,
    [id]
  );

export const catatTotpBerhasil = (id, langkah) =>
  query(
    `UPDATE sso_users
        SET totp_last_step = GREATEST(COALESCE(totp_last_step, -1), ?),
            totp_failed_attempts = 0,
            totp_locked_until = NULL
      WHERE id = ?`,
    [langkah, id]
  );

export const resetGagalTotp = (id) =>
  query(
    `UPDATE sso_users
        SET totp_failed_attempts = 0, totp_locked_until = NULL
      WHERE id = ?`,
    [id]
  );

export const catatTotpGagal = (id, maxAttempts, lockSeconds) =>
  query(
    `UPDATE sso_users
        SET totp_locked_until = IF(totp_failed_attempts + 1 >= ?,
                                   DATE_ADD(NOW(3), INTERVAL ? SECOND),
                                   totp_locked_until),
            totp_failed_attempts = totp_failed_attempts + 1
      WHERE id = ?`,
    [maxAttempts, lockSeconds, id]
  );

// Reset paksa oleh administrator (CLI): nonaktifkan 2FA tanpa memaksa enrollment
// di halaman login. Pengguna dapat mendaftarkan ulang lewat halaman akun.
export const resetTotpPaksa = (id) =>
  query(
    `UPDATE sso_users
        SET totp_enabled = 0,
            totp_secret_enc = NULL,
            totp_pending_enc = NULL,
            totp_last_step = NULL,
            totp_failed_attempts = 0,
            totp_locked_until = NULL,
            totp_reset_required = 1
      WHERE id = ?`,
    [id]
  );
