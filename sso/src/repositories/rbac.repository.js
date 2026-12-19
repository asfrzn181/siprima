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
            (SELECT COUNT(DISTINCT x.user_id)
               FROM (
                 SELECT user_id, role_id FROM sso_user_roles
                 UNION ALL
                 SELECT user_id, role_id FROM sso_user_role_bidang
               ) x
              WHERE x.role_id = r.id) AS jumlah_user,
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
  const baris = await one(
    `SELECT COUNT(DISTINCT user_id) AS jumlah
       FROM (
         SELECT user_id FROM sso_user_roles WHERE role_id = ?
         UNION ALL
         SELECT user_id FROM sso_user_role_bidang WHERE role_id = ?
       ) x`,
    [Number(roleId), Number(roleId)]
  );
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

export const peranGlobalUser = async (userId) => {
  const baris = await query(
    `SELECT r.*
       FROM sso_user_roles ur
       JOIN sso_roles r ON r.id = ur.role_id
      WHERE ur.user_id = ?
      ORDER BY r.is_system DESC, r.name ASC`,
    [Number(userId)]
  );
  if (baris.length) return baris;

  // Pengguna yang hanya punya peran khusus bidang tidak boleh jatuh ke peran legacy.
  const scoped = await one(
    'SELECT COUNT(*) AS jumlah FROM sso_user_role_bidang WHERE user_id = ?',
    [Number(userId)]
  );
  if (Number(scoped?.jumlah || 0) > 0) return [];

  // Fallback untuk data lama yang belum sempat dimigrasikan.
  const user = await one('SELECT role FROM sso_users WHERE id = ? LIMIT 1', [Number(userId)]);
  if (!user?.role) return [];
  const role = await cariRoleBySlug(user.role);
  return role ? [role] : [];
};

export const peranUser = async (userId) => {
  const baris = await query(
    `SELECT r.*
       FROM sso_roles r
      WHERE r.id IN (
        SELECT ur.role_id FROM sso_user_roles ur WHERE ur.user_id = ?
        UNION
        SELECT urb.role_id FROM sso_user_role_bidang urb WHERE urb.user_id = ?
      )
      ORDER BY r.is_system DESC, r.name ASC`,
    [Number(userId), Number(userId)]
  );
  if (baris.length) return baris;

  // Fallback untuk data lama yang belum sempat dimigrasikan.
  const user = await one('SELECT role FROM sso_users WHERE id = ? LIMIT 1', [Number(userId)]);
  if (!user?.role) return [];
  const role = await cariRoleBySlug(user.role);
  return role ? [role] : [];
};

// Izin global (berlaku di semua bidang). Izin dari peran khusus bidang
// dikembalikan terpisah oleh aksesBidangUser.
export const izinUser = async (userId) => {
  const roles = await peranGlobalUser(userId);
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

// Ringkasan akses untuk klaim OIDC: bidang aktif, peran per bidang, dan izin
// per bidang. Peran global tidak diulang di roles_bidang/permissions_bidang.
export const aksesBidangUser = async (userId) => {
  const id = Number(userId);
  const [bidangRows, scopedRows, izinRows] = await Promise.all([
    query(
      `SELECT b.id, b.kode, b.nama
         FROM sso_user_bidang ub
         JOIN sso_bidang b ON b.id = ub.bidang_id
        WHERE ub.user_id = ? AND b.aktif = 1
        ORDER BY b.nama ASC, b.kode ASC`,
      [id]
    ),
    query(
      `SELECT DISTINCT b.kode AS bidang_kode, r.slug AS role_slug
         FROM sso_user_role_bidang urb
         JOIN sso_roles r ON r.id = urb.role_id
         JOIN sso_bidang b ON b.id = urb.bidang_id
        WHERE urb.user_id = ? AND b.aktif = 1
          AND r.slug <> 'admin'
          AND r.id NOT IN (SELECT role_id FROM sso_user_roles WHERE user_id = ?)
        ORDER BY b.kode ASC, r.slug ASC`,
      [id, id]
    ),
    query(
      `SELECT DISTINCT b.kode AS bidang_kode, p.slug AS permission_slug
         FROM sso_user_role_bidang urb
         JOIN sso_roles r ON r.id = urb.role_id
         JOIN sso_bidang b ON b.id = urb.bidang_id
         JOIN sso_role_permissions rp ON rp.role_id = r.id
         JOIN sso_permissions p ON p.id = rp.permission_id
        WHERE urb.user_id = ? AND b.aktif = 1
          AND r.slug <> 'admin'
          AND r.id NOT IN (SELECT role_id FROM sso_user_roles WHERE user_id = ?)
        ORDER BY b.kode ASC, p.slug ASC`,
      [id, id]
    )
  ]);

  const roles_bidang = {};
  for (const baris of scopedRows) {
    if (!roles_bidang[baris.bidang_kode]) roles_bidang[baris.bidang_kode] = [];
    roles_bidang[baris.bidang_kode].push(baris.role_slug);
  }

  const permissions_bidang = {};
  for (const baris of izinRows) {
    if (!permissions_bidang[baris.bidang_kode]) permissions_bidang[baris.bidang_kode] = [];
    permissions_bidang[baris.bidang_kode].push(baris.permission_slug);
  }

  const kodeBidang = new Set(bidangRows.map((baris) => baris.kode));
  for (const kode of Object.keys(roles_bidang)) kodeBidang.add(kode);
  for (const kode of Object.keys(permissions_bidang)) kodeBidang.add(kode);

  return {
    bidang: [...kodeBidang].sort(),
    roles_bidang,
    permissions_bidang
  };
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

// Menyimpan seluruh akses pengguna: peran global, keanggotaan bidang, dan
// peran khusus bidang. Peran admin selalu global dan tidak boleh di-scope.
export const simpanAksesUser = (
  userId,
  { roleIds = [], bidangIds = [], roleBidang = [] } = {}
) =>
  withTransaction(async (koneksi) => {
    const uid = Number(userId);
    const globalIds = unikId(roleIds);
    const pasangan = [];
    const kunciPasangan = new Set();
    for (const item of Array.isArray(roleBidang) ? roleBidang : []) {
      const roleId = Number(item?.role_id ?? item?.roleId ?? item?.role);
      const bidangId = Number(item?.bidang_id ?? item?.bidangId ?? item?.bidang);
      if (
        !Number.isInteger(roleId) ||
        roleId <= 0 ||
        !Number.isInteger(bidangId) ||
        bidangId <= 0
      ) {
        continue;
      }
      const kunci = `${roleId}:${bidangId}`;
      if (kunciPasangan.has(kunci)) continue;
      kunciPasangan.add(kunci);
      pasangan.push([roleId, bidangId]);
    }

    const semuaRoleIds = [...new Set([...globalIds, ...pasangan.map(([roleId]) => roleId)])];
    const [roles] = semuaRoleIds.length
      ? await koneksi.query(
          `SELECT id, slug, name FROM sso_roles WHERE id IN (${tandaTanya(semuaRoleIds.length)}) ORDER BY name ASC`,
          semuaRoleIds
        )
      : [[]];
    const roleById = new Map(roles.map((role) => [Number(role.id), role]));

    const roleGlobal = roles.filter((role) => globalIds.includes(Number(role.id)));
    const globalRoleIds = new Set(roleGlobal.map((role) => Number(role.id)));

    const ringkasanBidang = [...new Set([...unikId(bidangIds), ...pasangan.map(([, bid]) => bid)])];
    const [bidangAda] = ringkasanBidang.length
      ? await koneksi.query(
          `SELECT id FROM sso_bidang WHERE id IN (${tandaTanya(ringkasanBidang.length)})`,
          ringkasanBidang
        )
      : [[]];
    const bidangIdsValid = new Set(bidangAda.map((bidang) => Number(bidang.id)));

    const scopedFinal = pasangan
      .map(([roleId, bidangId]) => ({ role: roleById.get(roleId), bidang_id: bidangId }))
      .filter(
        (item) =>
          item.role &&
          item.role.slug !== 'admin' &&
          !globalRoleIds.has(Number(item.role.id)) &&
          bidangIdsValid.has(Number(item.bidang_id))
      );

    const bidangFinal = [
      ...new Set([
        ...unikId(bidangIds).filter((id) => bidangIdsValid.has(id)),
        ...scopedFinal.map((item) => Number(item.bidang_id))
      ])
    ];

    await koneksi.query('DELETE FROM sso_user_roles WHERE user_id = ?', [uid]);
    if (roleGlobal.length) {
      await koneksi.query('INSERT INTO sso_user_roles (user_id, role_id) VALUES ?', [
        roleGlobal.map((role) => [uid, Number(role.id)])
      ]);
    }

    await koneksi.query('DELETE FROM sso_user_role_bidang WHERE user_id = ?', [uid]);
    if (scopedFinal.length) {
      await koneksi.query(
        'INSERT INTO sso_user_role_bidang (user_id, role_id, bidang_id) VALUES ?',
        [scopedFinal.map((item) => [uid, Number(item.role.id), Number(item.bidang_id)])]
      );
    }

    await koneksi.query('DELETE FROM sso_user_bidang WHERE user_id = ?', [uid]);
    if (bidangFinal.length) {
      await koneksi.query('INSERT INTO sso_user_bidang (user_id, bidang_id) VALUES ?', [
        bidangFinal.map((bidangId) => [uid, Number(bidangId)])
      ]);
    }

    // Kolom legacy dipertahankan agar kode/audit lama tetap memiliki peran utama.
    const slugLegacy = roleGlobal[0]?.slug || scopedFinal[0]?.role?.slug || 'user';
    await koneksi.query('UPDATE sso_users SET role = ? WHERE id = ?', [slugLegacy, uid]);
  });
