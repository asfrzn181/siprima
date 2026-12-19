import { env } from '../config/env.js';
import { one, query } from '../config/db.js';
import { hashToken, randomToken } from '../utils/crypto.js';

export const buatSesi = async (userId, { ip = '', userAgent = '' } = {}) => {
  const token = randomToken(32);
  await query(
    `INSERT INTO sso_sessions (token_hash, user_id, expires_at, ip, user_agent)
     VALUES (?, ?, DATE_ADD(NOW(3), INTERVAL ? SECOND), ?, ?)`,
    [
      hashToken(token),
      userId,
      env.sessionJam * 60 * 60,
      String(ip || '').slice(0, 45),
      String(userAgent || '').slice(0, 255)
    ]
  );
  return token;
};

export const cariSesiAktif = (token) => {
  if (!token || typeof token !== 'string') return null;
  return one(
    `SELECT s.token_hash, s.expires_at, u.*
       FROM sso_sessions s
       JOIN sso_users u ON u.id = s.user_id
      WHERE s.token_hash = ?
        AND s.revoked_at IS NULL
        AND s.expires_at > NOW(3)
        AND u.aktif = 1
      LIMIT 1`,
    [hashToken(token)]
  );
};

export const sentuhSesi = (tokenHash) =>
  query('UPDATE sso_sessions SET last_seen_at = NOW(3) WHERE token_hash = ?', [tokenHash]);

export const cabutSesi = (token) => {
  if (!token || typeof token !== 'string') return Promise.resolve();
  return query(
    'UPDATE sso_sessions SET revoked_at = NOW(3) WHERE token_hash = ? AND revoked_at IS NULL',
    [hashToken(token)]
  );
};

export const cabutSesiUser = (userId) =>
  query('UPDATE sso_sessions SET revoked_at = NOW(3) WHERE user_id = ? AND revoked_at IS NULL', [
    userId
  ]);

export const cabutSesiSelain = (userId, token) => {
  if (!token || typeof token !== 'string') return Promise.resolve();
  return query(
    `UPDATE sso_sessions
        SET revoked_at = NOW(3)
      WHERE user_id = ?
        AND token_hash <> ?
        AND revoked_at IS NULL`,
    [userId, hashToken(token)]
  );
};
