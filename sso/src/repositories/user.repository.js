import { one, query } from '../config/db.js';
import { roleDariSlug, simpanAksesUser, simpanPeranUser } from './rbac.repository.js';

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

export const buatUser = async ({
  email,
  name,
  passwordHash,
  role = 'user',
  roles = null,
  aktif = true,
  akses = null
}) => {
  if (akses) {
    const hasil = await query(
      `INSERT INTO sso_users (email, name, password_hash, role, aktif)
       VALUES (?, ?, ?, ?, ?)`,
      [normalisasiEmail(email), String(name).trim(), passwordHash, 'user', aktif ? 1 : 0]
    );
    await simpanAksesUser(hasil.insertId, akses);
    return cariUserById(hasil.insertId);
  }

  const daftarSlug = Array.isArray(roles) && roles.length ? roles : [role || 'user'];
  const roleDitemukan = await roleDariSlug(daftarSlug);
  if (roleDitemukan.length !== new Set(daftarSlug).size) {
    throw new Error(`Peran tidak ditemukan: ${daftarSlug.join(', ')}. Buat peran terlebih dahulu.`);
  }

  const hasil = await query(
    `INSERT INTO sso_users (email, name, password_hash, role, aktif)
     VALUES (?, ?, ?, ?, ?)`,
    [
      normalisasiEmail(email),
      String(name).trim(),
      passwordHash,
      String(roleDitemukan[0]?.slug || 'user'),
      aktif ? 1 : 0
    ]
  );
  const user = await cariUserById(hasil.insertId);
  await simpanPeranUser(
    user.id,
    roleDitemukan.map((item) => item.id)
  );
  return cariUserById(user.id);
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

// ---------------------------------------------------------------------------
// Pengelolaan akun oleh pengguna sendiri dan administrator.
// ---------------------------------------------------------------------------
export const perbaruiNamaUser = (id, name) =>
  query('UPDATE sso_users SET name = ? WHERE id = ?', [String(name).trim(), Number(id)]);

export const perbaruiSandiUser = (id, passwordHash) =>
  query('UPDATE sso_users SET password_hash = ? WHERE id = ?', [passwordHash, Number(id)]);

export const perbaruiUserAdmin = (id, { email, name, aktif }) =>
  query('UPDATE sso_users SET email = ?, name = ?, aktif = ? WHERE id = ?', [
    normalisasiEmail(email),
    String(name).trim(),
    aktif ? 1 : 0,
    Number(id)
  ]);

const SUBQUERY_PERAN = `(
  SELECT GROUP_CONCAT(r.slug ORDER BY r.slug SEPARATOR ',')
    FROM sso_user_roles ur
    JOIN sso_roles r ON r.id = ur.role_id
   WHERE ur.user_id = u.id
)`;

export const daftarUserAdmin = async ({ q = '', limit = 20, offset = 0 } = {}) => {
  const cari = String(q || '').trim();
  const pola = `%${cari}%`;
  return query(
    `SELECT u.*, ${SUBQUERY_PERAN} AS role_slugs
       FROM sso_users u
      WHERE (? = '' OR u.email LIKE ? OR u.name LIKE ?)
      ORDER BY u.created_at DESC, u.id DESC
      LIMIT ? OFFSET ?`,
    [cari, pola, pola, Number(limit), Number(offset)]
  );
};

export const hitungUserAdmin = async (q = '') => {
  const cari = String(q || '').trim();
  const pola = `%${cari}%`;
  const baris = await one(
    `SELECT COUNT(*) AS jumlah
       FROM sso_users u
      WHERE (? = '' OR u.email LIKE ? OR u.name LIKE ?)`,
    [cari, pola, pola]
  );
  return Number(baris?.jumlah || 0);
};

export const cariUserAdminById = (id) =>
  one(
    `SELECT u.*, ${SUBQUERY_PERAN} AS role_slugs
       FROM sso_users u
      WHERE u.id = ?
      LIMIT 1`,
    [Number(id)]
  );

export const statistikUser = async () => {
  const baris = await one(
    `SELECT COUNT(*) AS total,
            SUM(CASE WHEN aktif = 1 THEN 1 ELSE 0 END) AS aktif,
            SUM(CASE WHEN totp_enabled = 1 THEN 1 ELSE 0 END) AS totp,
            SUM(CASE WHEN aktif = 0 THEN 1 ELSE 0 END) AS nonaktif
       FROM sso_users`
  );
  return {
    total: Number(baris?.total || 0),
    aktif: Number(baris?.aktif || 0),
    nonaktif: Number(baris?.nonaktif || 0),
    totp: Number(baris?.totp || 0)
  };
};
