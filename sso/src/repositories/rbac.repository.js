import { one, query, withTransaction } from '../config/db.js';

const unikId = (daftar = []) =>
  [...new Set(daftar.map((nilai) => Number(nilai)).filter((nilai) => Number.isInteger(nilai) && nilai > 0))];

const tandaTanya = (jumlah) => Array.from({ length: jumlah }, () => '?').join(', ');

// ---------------------------------------------------------------------------
// Peran
// ---------------------------------------------------------------------------
export const daftarRole = () =>
  query(
    `SELECT r.*,
            (SELECT COUNT(*) FROM sso_user_roles ur WHERE ur.role_id = r.id) AS jumlah_user,
            (SELECT COUNT(*) FROM sso_role_permissions rp WHERE rp.role_id = r.id) AS jumlah_izin
       FROM sso_roles r
      ORDER BY r.is_system DESC, r.name ASC`
  );

export const cariRoleById = (id) =>
  one('SELECT * FROM sso_roles WHERE id = ? LIMIT 1', [Number(id)]);

export const cariRoleBySlug = (slug) =>
  one('SELECT * FROM sso_roles WHERE slug = ? LIMIT 1', [String(slug || '')]);

export const roleDariSlug = async (daftarSlug = []) => {
  const slugs = [...new Set(daftarSlug.map((slug) => String(slug || '').trim()).filter(Boolean))];
  if (!slugs.length) return [];
  return query(
    `SELECT id, slug, name FROM sso_roles WHERE slug IN (${tandaTanya(slugs.length)}) ORDER BY name ASC`,
    slugs
  );
};

export const buatRole = async ({ slug, name, description = null, isSystem = false }) => {
  const hasil = await query(
    `INSERT INTO sso_roles (slug, name, description, is_system)
     VALUES (?, ?, ?, ?)`,
    [slug, name, description, isSystem ? 1 : 0]
  );
  return cariRoleById(hasil.insertId);
};

export const perbaruiRole = (id, { name, description = null }) =>
  query('UPDATE sso_roles SET name = ?, description = ? WHERE id = ?', [
    name,
    description,
    Number(id)
  ]);

export const hapusRole = (id) => query('DELETE FROM sso_roles WHERE id = ?', [Number(id)]);

export const hitungUserRole = async (roleId) => {
  const baris = await one('SELECT COUNT(*) AS jumlah FROM sso_user_roles WHERE role_id = ?', [
    Number(roleId)
  ]);
  return Number(baris?.jumlah || 0);
};

// ---------------------------------------------------------------------------
// Izin
// ---------------------------------------------------------------------------
export const daftarPermission = () =>
  query(
    `SELECT p.*,
            (SELECT COUNT(*) FROM sso_role_permissions rp
               JOIN sso_roles r ON r.id = rp.role_id
              WHERE rp.permission_id = p.id AND r.slug <> 'admin') AS jumlah_role
       FROM sso_permissions p
      ORDER BY p.app ASC, p.slug ASC`
  );

export const cariPermissionById = (id) =>
  one('SELECT * FROM sso_permissions WHERE id = ? LIMIT 1', [Number(id)]);

export const cariPermissionBySlug = (slug) =>
  one('SELECT * FROM sso_permissions WHERE slug = ? LIMIT 1', [String(slug || '')]);

export const buatPermission = async ({ slug, name, app = 'sso', description = null }) => {
  const hasil = await query(
    `INSERT INTO sso_permissions (slug, name, app, description)
     VALUES (?, ?, ?, ?)`,
    [slug, name, app, description]
  );
  // Admin selalu memiliki semua izin, termasuk izin baru.
  await query(
    `INSERT IGNORE INTO sso_role_permissions (role_id, permission_id)
     SELECT id, ? FROM sso_roles WHERE slug = 'admin'`,
    [hasil.insertId]
  );
  return cariPermissionById(hasil.insertId);
};

export const perbaruiPermission = (id, { name, app = 'sso', description = null }) =>
  query('UPDATE sso_permissions SET name = ?, app = ?, description = ? WHERE id = ?', [
    name,
    app,
    description,
    Number(id)
  ]);

export const hapusPermission = (id) =>
  query('DELETE FROM sso_permissions WHERE id = ?', [Number(id)]);

export const hitungRolePermission = async (permissionId) => {
  const baris = await one(
    `SELECT COUNT(*) AS jumlah
       FROM sso_role_permissions rp
       JOIN sso_roles r ON r.id = rp.role_id
      WHERE rp.permission_id = ?
        AND r.slug <> 'admin'`,
    [Number(permissionId)]
  );
  return Number(baris?.jumlah || 0);
};

// ---------------------------------------------------------------------------
// Relasi peran-izin dan pengguna-peran
// ---------------------------------------------------------------------------
export const idIzinRole = async (roleId) => {
  const baris = await query(
    'SELECT permission_id FROM sso_role_permissions WHERE role_id = ? ORDER BY permission_id ASC',
    [Number(roleId)]
  );
  return baris.map((item) => Number(item.permission_id));
};

export const izinRole = (roleId) =>
  query(
    `SELECT p.*
       FROM sso_role_permissions rp
       JOIN sso_permissions p ON p.id = rp.permission_id
      WHERE rp.role_id = ?
      ORDER BY p.app ASC, p.slug ASC`,
    [Number(roleId)]
  );

export const simpanIzinRole = (roleId, permissionIds = []) =>
  withTransaction(async (koneksi) => {
    await koneksi.query('DELETE FROM sso_role_permissions WHERE role_id = ?', [Number(roleId)]);
    const ids = unikId(permissionIds);
    if (!ids.length) return;
    await koneksi.query(
      'INSERT INTO sso_role_permissions (role_id, permission_id) VALUES ?',
      [ids.map((id) => [Number(roleId), id])]
    );
  });

export const peranUser = async (userId) => {
  const baris = await query(
    `SELECT r.*
       FROM sso_user_roles ur
       JOIN sso_roles r ON r.id = ur.role_id
      WHERE ur.user_id = ?
      ORDER BY r.is_system DESC, r.name ASC`,
    [Number(userId)]
  );
  if (baris.length) return baris;

  // Fallback untuk data lama yang belum sempat dimigrasikan.
  const user = await one('SELECT role FROM sso_users WHERE id = ? LIMIT 1', [Number(userId)]);
  if (!user?.role) return [];
  const role = await cariRoleBySlug(user.role);
  return role ? [role] : [];
};

export const izinUser = async (userId) => {
  const roles = await peranUser(userId);
  if (roles.some((role) => role.slug === 'admin')) return daftarPermission();

  return query(
    `SELECT DISTINCT p.*
       FROM sso_user_roles ur
       JOIN sso_role_permissions rp ON rp.role_id = ur.role_id
       JOIN sso_permissions p ON p.id = rp.permission_id
      WHERE ur.user_id = ?
      ORDER BY p.app ASC, p.slug ASC`,
    [Number(userId)]
  );
};

export const simpanPeranUser = (userId, roleIds = []) =>
  withTransaction(async (koneksi) => {
    const ids = unikId(roleIds);
    const [roles] = ids.length
      ? await koneksi.query(
          `SELECT id, slug FROM sso_roles WHERE id IN (${tandaTanya(ids.length)}) ORDER BY name ASC`,
          ids
        )
      : [[]];

    await koneksi.query('DELETE FROM sso_user_roles WHERE user_id = ?', [Number(userId)]);
    if (roles.length) {
      await koneksi.query('INSERT INTO sso_user_roles (user_id, role_id) VALUES ?', [
        roles.map((role) => [Number(userId), Number(role.id)])
      ]);
    }

    // Kolom legacy dipertahankan agar kode/audit lama tetap memiliki peran utama.
    await koneksi.query('UPDATE sso_users SET role = ? WHERE id = ?', [
      roles[0]?.slug || 'user',
      Number(userId)
    ]);
  });
