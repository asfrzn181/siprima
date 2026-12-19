import { one, query } from '../config/db.js';

export const normalisasiKodeBidang = (kode) => String(kode || '').trim().toUpperCase();

export const daftarBidang = ({ hanyaAktif = false } = {}) =>
  query(
    `SELECT b.*,
            (SELECT COUNT(*) FROM sso_user_bidang ub WHERE ub.bidang_id = b.id) AS jumlah_user,
            (SELECT COUNT(*) FROM sso_user_role_bidang urb WHERE urb.bidang_id = b.id) AS jumlah_role
       FROM sso_bidang b
      ${hanyaAktif ? 'WHERE b.aktif = 1' : ''}
      ORDER BY b.nama ASC, b.kode ASC`
  );

export const cariBidangById = (id) =>
  one('SELECT * FROM sso_bidang WHERE id = ? LIMIT 1', [Number(id)]);

export const cariBidangByKode = (kode) =>
  one('SELECT * FROM sso_bidang WHERE kode = ? LIMIT 1', [normalisasiKodeBidang(kode)]);

export const buatBidang = async ({ kode, nama, description = null, aktif = true }) => {
  const hasil = await query(
    `INSERT INTO sso_bidang (kode, nama, description, aktif)
     VALUES (?, ?, ?, ?)`,
    [normalisasiKodeBidang(kode), String(nama).trim(), description, aktif ? 1 : 0]
  );
  return cariBidangById(hasil.insertId);
};

export const perbaruiBidang = (id, { kode, nama, description = null, aktif = true }) =>
  query('UPDATE sso_bidang SET kode = ?, nama = ?, description = ?, aktif = ? WHERE id = ?', [
    normalisasiKodeBidang(kode),
    String(nama).trim(),
    description,
    aktif ? 1 : 0,
    Number(id)
  ]);

export const hapusBidang = (id) => query('DELETE FROM sso_bidang WHERE id = ?', [Number(id)]);

export const hitungPemakaiBidang = async (id) => {
  const [user, role] = await Promise.all([
    one('SELECT COUNT(*) AS jumlah FROM sso_user_bidang WHERE bidang_id = ?', [Number(id)]),
    one('SELECT COUNT(*) AS jumlah FROM sso_user_role_bidang WHERE bidang_id = ?', [Number(id)])
  ]);
  return {
    jumlahUser: Number(user?.jumlah || 0),
    jumlahRole: Number(role?.jumlah || 0)
  };
};

export const bidangUser = (userId) =>
  query(
    `SELECT b.*
       FROM sso_user_bidang ub
       JOIN sso_bidang b ON b.id = ub.bidang_id
      WHERE ub.user_id = ?
      ORDER BY b.aktif DESC, b.nama ASC, b.kode ASC`,
    [Number(userId)]
  );

export const bidangUserBanyak = async (userIds = []) => {
  const ids = [...new Set(userIds.map((id) => Number(id)).filter((id) => Number.isInteger(id) && id > 0))];
  if (!ids.length) return [];
  const tanda = Array.from({ length: ids.length }, () => '?').join(', ');
  return query(
    `SELECT ub.user_id, b.*
       FROM sso_user_bidang ub
       JOIN sso_bidang b ON b.id = ub.bidang_id
      WHERE ub.user_id IN (${tanda})
      ORDER BY b.aktif DESC, b.nama ASC, b.kode ASC`,
    ids
  );
};

export const peranBidangUser = (userId) =>
  query(
    `SELECT urb.bidang_id,
            b.kode AS bidang_kode,
            b.nama AS bidang_nama,
            b.aktif AS bidang_aktif,
            r.id AS role_id,
            r.slug AS role_slug,
            r.name AS role_name,
            r.is_system AS role_is_system
       FROM sso_user_role_bidang urb
       JOIN sso_bidang b ON b.id = urb.bidang_id
       JOIN sso_roles r ON r.id = urb.role_id
      WHERE urb.user_id = ?
      ORDER BY b.nama ASC, r.name ASC`,
    [Number(userId)]
  );
