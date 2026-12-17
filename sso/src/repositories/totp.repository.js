import { env } from '../config/env.js';
import { one, query } from '../config/db.js';
import { hashToken, randomToken } from '../utils/crypto.js';

// ---------------------------------------------------------------------------
// Kode pemulihan TOTP (sekali pakai, disimpan sebagai hash SHA-256).
// ---------------------------------------------------------------------------

export const simpanRecoveryCodes = async (userId, daftarHash) => {
  await query('DELETE FROM sso_recovery_codes WHERE user_id = ?', [userId]);
  if (!daftarHash.length) return;
  const placeholders = daftarHash.map(() => '(?, ?)').join(', ');
  const params = [];
  for (const hash of daftarHash) params.push(userId, hash);
  await query(
    `INSERT INTO sso_recovery_codes (user_id, code_hash) VALUES ${placeholders}`,
    params
  );
};

export const hapusRecoveryCodes = (userId) =>
  query('DELETE FROM sso_recovery_codes WHERE user_id = ?', [userId]);

export const pakaiRecoveryCode = async (userId, codeHash) => {
  const hasil = await query(
    `UPDATE sso_recovery_codes
        SET used_at = NOW(3)
      WHERE user_id = ? AND code_hash = ? AND used_at IS NULL`,
    [userId, codeHash]
  );
  return hasil.affectedRows === 1;
};

export const hitungRecoveryAktif = async (userId) => {
  const baris = await one(
    'SELECT COUNT(*) AS n FROM sso_recovery_codes WHERE user_id = ? AND used_at IS NULL',
    [userId]
  );
  return Number(baris?.n || 0);
};

// ---------------------------------------------------------------------------
// Tantangan login tahap kedua (setelah email + kata sandi benar).
// ---------------------------------------------------------------------------

export const buatChallenge = async (userId, purpose, expiresSeconds, { ip = '', userAgent = '' } = {}) => {
  const token = randomToken(32);
  await query(
    `UPDATE sso_challenges
        SET used_at = NOW(3)
      WHERE user_id = ? AND purpose = ? AND used_at IS NULL`,
    [userId, purpose]
  );
  await query(
    `INSERT INTO sso_challenges (user_id, token_hash, purpose, expires_at, ip, user_agent)
     VALUES (?, ?, ?, DATE_ADD(NOW(3), INTERVAL ? SECOND), ?, ?)`,
    [
      userId,
      hashToken(token),
      purpose,
      expiresSeconds,
      String(ip || '').slice(0, 45),
      String(userAgent || '').slice(0, 255)
    ]
  );
  return { token, expiresSeconds, maxAttempts: env.totpMaxAttempts };
};

export const cariChallenge = (token, purpose) => {
  if (!token || typeof token !== 'string') return null;
  return one(
    `SELECT * FROM sso_challenges
      WHERE token_hash = ? AND purpose = ? AND used_at IS NULL AND expires_at > NOW(3)
      LIMIT 1`,
    [hashToken(token), purpose]
  );
};

export const tambahPercobaanChallenge = (id) =>
  query(
    `UPDATE sso_challenges
        SET used_at = IF(attempts + 1 >= ?, NOW(3), used_at),
            attempts = attempts + 1
      WHERE id = ?`,
    [env.totpMaxAttempts, id]
  );

export const tandaiChallengeDipakai = (id) =>
  query('UPDATE sso_challenges SET used_at = NOW(3) WHERE id = ? AND used_at IS NULL', [id]);

export const hapusChallengeUser = (userId) =>
  query('UPDATE sso_challenges SET used_at = NOW(3) WHERE user_id = ? AND used_at IS NULL', [
    userId
  ]);

export const bersihkanDataKedaluwarsa = async () => {
  const sekarang = Math.floor(Date.now() / 1000);
  await query(
    'DELETE FROM sso_sessions WHERE expires_at < DATE_SUB(NOW(3), INTERVAL 7 DAY) OR revoked_at < DATE_SUB(NOW(3), INTERVAL 7 DAY)'
  );
  await query(
    'DELETE FROM sso_challenges WHERE expires_at < DATE_SUB(NOW(3), INTERVAL 1 DAY)'
  );
  await query(
    'DELETE FROM oidc_payloads WHERE expires_at IS NOT NULL AND expires_at < ?',
    [sekarang - 86400]
  );
};
