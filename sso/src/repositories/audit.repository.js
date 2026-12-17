import { query } from '../config/db.js';

export const catatAudit = async ({
  userId = null,
  email = null,
  aksi,
  detail = '',
  ip = '',
  userAgent = ''
}) => {
  try {
    await query(
      `INSERT INTO sso_audit_logs (user_id, email, aksi, detail, ip, user_agent)
       VALUES (?, ?, ?, ?, ?, ?)`,
      [
        userId || null,
        email ? String(email).slice(0, 255) : null,
        String(aksi).slice(0, 64),
        String(detail || '').slice(0, 500),
        String(ip || '').slice(0, 45),
        String(userAgent || '').slice(0, 255)
      ]
    );
  } catch (galat) {
    console.error('[sso] gagal menulis audit:', galat.message);
  }
};
