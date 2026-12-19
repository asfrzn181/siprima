import { AppError } from '../utils/AppError.js';
import { hashPassword } from '../utils/crypto.js';
import {
  buatUser,
  cariUserAdminById,
  cariUserByEmail,
  cariUserById,
  daftarUserAdmin,
  hitungUserAdmin,
  perbaruiNamaUser,
  perbaruiSandiUser,
  perbaruiUserAdmin,
  resetTotpPaksa,
  statistikUser
} from '../repositories/user.repository.js';
import {
  aksesBidangUser,
  buatPermission,
  buatRole,
  cariPermissionById,
  cariPermissionBySlug,
  cariRoleById,
  cariRoleBySlug,
  daftarPermission,
  daftarRole,
  hapusPermission,
  hapusRole,
  hitungRolePermission,
  hitungUserRole,
  izinRole,
  izinUser,
  peranGlobalUser,
  peranUser,
  perbaruiPermission,
  perbaruiRole,
  simpanIzinRole,
  simpanAksesUser
} from '../repositories/rbac.repository.js';
import {
  bidangUser,
  bidangUserBanyak,
  buatBidang,
  cariBidangById,
  cariBidangByKode,
  daftarBidang,
  hapusBidang,
  hitungPemakaiBidang,
  normalisasiKodeBidang,
  peranBidangUser,
  perbaruiBidang
} from '../repositories/bidang.repository.js';
import { cabutSesiUser } from '../repositories/session.repository.js';
import { hapusChallengeUser, hapusRecoveryCodes } from '../repositories/totp.repository.js';
import { catatAudit } from '../repositories/audit.repository.js';

const PER_HALAMAN = 20;

const teks = (nilai, nama, { min = 1, max = 255, wajib = true } = {}) => {
  const hasil = String(nilai ?? '').trim();
  if (wajib && hasil.length < min) {
    throw new AppError(400, 'INPUT_TIDAK_VALID', `${nama} wajib diisi.`);
  }
  if (hasil.length > max) {
    throw new AppError(400, 'INPUT_TIDAK_VALID', `${nama} maksimal ${max} karakter.`);
  }
  return hasil;
};

const emailValid = (nilai) => {
  const email = String(nilai || '').trim().toLowerCase();
  if (!email || email.length > 255 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    throw new AppError(400, 'EMAIL_TIDAK_VALID', 'Email tidak valid.');
  }
  return email;
};

const sandiValid = (nilai) => {
  const sandi = String(nilai || '');
  if (sandi.length < 10 || sandi.length > 200) {
    throw new AppError(400, 'SANDI_TIDAK_VALID', 'Kata sandi harus 10-200 karakter.');
  }
  return sandi;
};

const slugRoleValid = (nilai) => {
  const slug = String(nilai || '').trim().toLowerCase();
  if (!/^[a-z0-9][a-z0-9._-]{1,49}$/.test(slug)) {
    throw new AppError(
      400,
      'SLUG_TIDAK_VALID',
      'Slug peran harus 2-50 karakter: huruf kecil, angka, titik, garis bawah, atau tanda hubung.'
    );
  }
  return slug;
};

const slugIzinValid = (nilai) => {
  const slug = String(nilai || '').trim().toLowerCase();
  if (!/^[a-z0-9][a-z0-9._:-]{2,99}$/.test(slug)) {
    throw new AppError(
      400,
      'SLUG_TIDAK_VALID',
      'Slug izin harus 3-100 karakter: huruf kecil, angka, titik, garis bawah, titik dua, atau tanda hubung.'
    );
  }
  return slug;
};

const idValid = (nilai, nama = 'ID') => {
  const id = Number(nilai);
  if (!Number.isInteger(id) || id <= 0) {
    throw new AppError(400, 'ID_TIDAK_VALID', `${nama} tidak valid.`);
  }
  return id;
};

const daftarId = (nilai) => {
  const mentah = Array.isArray(nilai) ? nilai : nilai === undefined ? [] : [nilai];
  return [...new Set(mentah.map((item) => Number(item)).filter((item) => Number.isInteger(item) && item > 0))];
};

const idRoleDariInput = daftarId;

const kodeBidangValid = (nilai) => {
  const kode = normalisasiKodeBidang(nilai);
  if (!/^[A-Z0-9][A-Z0-9_-]{1,39}$/.test(kode)) {
    throw new AppError(
      400,
      'KODE_BIDANG_TIDAK_VALID',
      'Kode bidang harus 2-40 karakter: huruf, angka, garis bawah, atau tanda hubung.'
    );
  }
  return kode;
};

// Validasi dan normalisasi peran global, keanggotaan bidang, serta peran
// khusus bidang dari form pengguna.
const parseAksesPengguna = async (input = {}) => {
  const roleIds = idRoleDariInput(input.role_ids);
  const bidangIds = daftarId(input.bidang_ids);
  const petaRoleBidang =
    input.role_bidang && typeof input.role_bidang === 'object' && !Array.isArray(input.role_bidang)
      ? input.role_bidang
      : {};

  const pasanganAwal = [];
  for (const [bidangIdMentah, daftarRole] of Object.entries(petaRoleBidang)) {
    const bidangId = Number(bidangIdMentah);
    if (!Number.isInteger(bidangId) || bidangId <= 0) continue;
    for (const roleId of idRoleDariInput(daftarRole)) {
      pasanganAwal.push({ role_id: roleId, bidang_id: bidangId });
    }
  }

  const semuaRoleIds = [...new Set([...roleIds, ...pasanganAwal.map((item) => item.role_id)])];
  if (!semuaRoleIds.length) {
    throw new AppError(400, 'PERAN_WAJIB', 'Pilih minimal satu peran untuk pengguna.');
  }

  const roles = await Promise.all(semuaRoleIds.map((id) => cariRoleById(id)));
  if (roles.some((role) => !role)) {
    throw new AppError(400, 'PERAN_TIDAK_VALID', 'Salah satu peran yang dipilih tidak ditemukan.');
  }
  const roleById = new Map(roles.map((role) => [Number(role.id), role]));

  if (pasanganAwal.some((item) => roleById.get(Number(item.role_id))?.slug === 'admin')) {
    throw new AppError(
      400,
      'ADMIN_TIDAK_DIBATASI_BIDANG',
      'Peran admin bersifat global dan tidak dapat dibatasi ke bidang.'
    );
  }

  const roleGlobalIds = new Set(roleIds);
  const pasanganEfektif = pasanganAwal.filter(
    (item) => !roleGlobalIds.has(Number(item.role_id))
  );

  const semuaBidangIds = [
    ...new Set([...bidangIds, ...pasanganEfektif.map((item) => Number(item.bidang_id))])
  ];
  let bidangById = new Map();
  if (semuaBidangIds.length) {
    const daftar = await Promise.all(semuaBidangIds.map((id) => cariBidangById(id)));
    if (daftar.some((bidang) => !bidang)) {
      throw new AppError(400, 'BIDANG_TIDAK_VALID', 'Salah satu bidang yang dipilih tidak ditemukan.');
    }
    bidangById = new Map(daftar.map((bidang) => [Number(bidang.id), bidang]));
  }

  const rolesGlobal = roleIds.map((id) => roleById.get(Number(id))).filter(Boolean);
  const rolesScoped = pasanganEfektif.map((item) => ({
    role: roleById.get(Number(item.role_id)),
    bidang: bidangById.get(Number(item.bidang_id)),
    role_id: item.role_id,
    bidang_id: item.bidang_id
  }));

  return {
    roleIds,
    bidangIds: semuaBidangIds,
    roleBidang: pasanganEfektif,
    rolesGlobal,
    rolesScoped,
    roleById,
    bidangById
  };
};

const ringkasAksesUntukAudit = (akses) => {
  const global = akses.rolesGlobal.map((role) => role.slug);
  const scoped = akses.rolesScoped.map(
    (item) => `${item.role.slug}@${item.bidang.kode}`
  );
  const bagianPeran = [...global, ...scoped];
  const bagianBidang = akses.bidangIds
    .map((id) => akses.bidangById.get(Number(id))?.kode)
    .filter(Boolean);
  const teksPeran = bagianPeran.length ? `peran ${bagianPeran.join(', ')}` : 'tanpa peran';
  const teksBidang = bagianBidang.length ? `bidang ${bagianBidang.join(', ')}` : 'tanpa bidang';
  return `${teksPeran}; ${teksBidang}`;
};

const cekKodeBidangUnik = async (kode, kecualiId = null) => {
  const ada = await cariBidangByKode(kode);
  if (ada && Number(ada.id) !== Number(kecualiId)) {
    throw new AppError(409, 'BIDANG_SUDAH_ADA', 'Kode bidang tersebut sudah digunakan.');
  }
};

const catatAksi = (aktor, aksi, detail, meta = {}) =>
  catatAudit({
    userId: aktor?.id || null,
    email: aktor?.email || null,
    aksi,
    detail,
    ...meta
  });

const tanganiEmailGanda = (galat) => {
  if (galat?.code === 'ER_DUP_ENTRY') {
    throw new AppError(409, 'EMAIL_SUDAH_DIPAKAI', 'Email tersebut sudah digunakan akun lain.');
  }
  throw galat;
};

const pastikanBukanAdminTerakhir = async (user, roleIdsBaru, aktifBaru) => {
  const peranLama = await peranUser(user.id);
  const adminLama = peranLama.some((role) => role.slug === 'admin');
  if (!adminLama) return;

  const roleBaru = roleIdsBaru.length
    ? await Promise.all(roleIdsBaru.map((id) => cariRoleById(id)))
    : [];
  const tetapAdmin = roleBaru.some((role) => role?.slug === 'admin');
  if (tetapAdmin && aktifBaru) return;

  const semuaUser = await daftarUserAdmin({ limit: 100000, offset: 0 });
  const adminAktif = semuaUser.filter(
    (item) => Number(item.aktif) === 1 && String(item.role_slugs || '').split(',').includes('admin')
  );
  if (adminAktif.length <= 1) {
    throw new AppError(
      409,
      'ADMIN_TERAKHIR',
      'Tidak dapat menonaktifkan atau mencabut peran admin dari administrator aktif terakhir.'
    );
  }
};

// ---------------------------------------------------------------------------
// Dasbor dan pengguna
// ---------------------------------------------------------------------------
export const ringkasanAdmin = async () => {
  const [user, roles, permissions, bidang] = await Promise.all([
    statistikUser(),
    daftarRole(),
    daftarPermission(),
    daftarBidang()
  ]);
  return {
    user,
    jumlahRole: roles.length,
    jumlahIzin: permissions.length,
    jumlahBidang: bidang.length
  };
};

export const ambilDaftarUser = async ({ q = '', page = 1 } = {}) => {
  const cari = String(q || '').trim();
  const total = await hitungUserAdmin(cari);
  const totalHalaman = Math.max(1, Math.ceil(total / PER_HALAMAN));
  const halaman = Math.min(Math.max(1, Number(page) || 1), totalHalaman);
  const users = await daftarUserAdmin({
    q: cari,
    limit: PER_HALAMAN,
    offset: (halaman - 1) * PER_HALAMAN
  });
  const bidangRows = await bidangUserBanyak(users.map((user) => user.id));
  const petaBidang = new Map();
  for (const baris of bidangRows) {
    const userId = Number(baris.user_id);
    if (!petaBidang.has(userId)) petaBidang.set(userId, []);
    petaBidang.get(userId).push(baris);
  }
  return {
    users: users.map((user) => ({
      ...user,
      peran: String(user.role_slugs || '').split(',').filter(Boolean),
      bidang: petaBidang.get(Number(user.id)) || []
    })),
    q: cari,
    halaman,
    total,
    totalHalaman,
    perHalaman: PER_HALAMAN
  };
};

export const ambilDetailUser = async (id) => {
  const user = await cariUserAdminById(idValid(id, 'ID pengguna'));
  if (!user) throw new AppError(404, 'USER_TIDAK_DITEMUKAN', 'Pengguna tidak ditemukan.');
  const [peran, peranGlobal, semuaRole, izin, semuaBidang, bidang, peranBidang, aksesBidang] =
    await Promise.all([
      peranUser(user.id),
      peranGlobalUser(user.id),
      daftarRole(),
      izinUser(user.id),
      daftarBidang(),
      bidangUser(user.id),
      peranBidangUser(user.id),
      aksesBidangUser(user.id)
    ]);
  return {
    user: {
      ...user,
      peran,
      peran_global: peranGlobal,
      bidang,
      role_slugs: peran.map((role) => role.slug).join(',')
    },
    semuaRole,
    semuaBidang,
    peranBidang,
    aksesBidang,
    izin
  };
};

export const buatUserBaru = async (input, meta, aktor) => {
  const email = emailValid(input.email);
  const nama = teks(input.name, 'Nama', { max: 150 });
  const sandi = sandiValid(input.password);
  let inputAkses = input;
  const adaPilihanPeran =
    idRoleDariInput(input.role_ids).length > 0 ||
    Object.values(input.role_bidang || {}).some((daftar) => idRoleDariInput(daftar).length > 0);
  if (!adaPilihanPeran) {
    const roleDefault = await cariRoleBySlug('user');
    if (roleDefault) inputAkses = { ...input, role_ids: [roleDefault.id] };
  }
  const akses = await parseAksesPengguna(inputAkses);

  const ada = await cariUserByEmail(email);
  if (ada) throw new AppError(409, 'EMAIL_SUDAH_DIPAKAI', 'Email tersebut sudah terdaftar.');

  const user = await buatUser({
    email,
    name: nama,
    passwordHash: await hashPassword(sandi),
    aktif: input.aktif === true || input.aktif === '1' || input.aktif === 'on',
    akses: {
      roleIds: akses.roleIds,
      bidangIds: akses.bidangIds,
      roleBidang: akses.roleBidang
    }
  });

  await catatAksi(
    aktor,
    'admin.user.create',
    `Membuat pengguna ${email} dengan ${ringkasAksesUntukAudit(akses)}`,
    meta
  );
  return user;
};

export const perbaruiUser = async (id, input, meta, aktor) => {
  const userId = idValid(id, 'ID pengguna');
  const user = await cariUserAdminById(userId);
  if (!user) throw new AppError(404, 'USER_TIDAK_DITEMUKAN', 'Pengguna tidak ditemukan.');

  const email = emailValid(input.email);
  const nama = teks(input.name, 'Nama', { max: 150 });
  const aktif = input.aktif === true || input.aktif === '1' || input.aktif === 'on';
  const akses = await parseAksesPengguna(input);

  if (Number(user.id) === Number(aktor?.id) && !aktif) {
    throw new AppError(400, 'AKUN_SENDIRI', 'Anda tidak dapat menonaktifkan akun sendiri.');
  }
  await pastikanBukanAdminTerakhir(user, akses.roleIds, aktif);

  try {
    await perbaruiUserAdmin(userId, { email, name: nama, aktif });
  } catch (galat) {
    tanganiEmailGanda(galat);
  }
  await simpanAksesUser(userId, {
    roleIds: akses.roleIds,
    bidangIds: akses.bidangIds,
    roleBidang: akses.roleBidang
  });
  if (!aktif) await cabutSesiUser(userId);

  await catatAksi(
    aktor,
    'admin.user.update',
    `Memperbarui pengguna ${email}; ${ringkasAksesUntukAudit(akses)}; ${aktif ? 'aktif' : 'nonaktif'}`,
    meta
  );
  return cariUserAdminById(userId);
};

export const resetSandiPengguna = async (id, password, meta, aktor) => {
  const userId = idValid(id, 'ID pengguna');
  const user = await cariUserById(userId);
  if (!user) throw new AppError(404, 'USER_TIDAK_DITEMUKAN', 'Pengguna tidak ditemukan.');
  const sandi = sandiValid(password);
  await perbaruiSandiUser(userId, await hashPassword(sandi));
  await cabutSesiUser(userId);
  await catatAksi(aktor, 'admin.user.password_reset', `Mereset kata sandi ${user.email}`, meta);
  return user;
};

export const resetTotpPengguna = async (id, meta, aktor) => {
  const userId = idValid(id, 'ID pengguna');
  const user = await cariUserById(userId);
  if (!user) throw new AppError(404, 'USER_TIDAK_DITEMUKAN', 'Pengguna tidak ditemukan.');
  await resetTotpPaksa(userId);
  await hapusRecoveryCodes(userId);
  await hapusChallengeUser(userId);
  await cabutSesiUser(userId);
  await catatAksi(aktor, 'admin.user.totp_reset', `Mereset 2FA ${user.email}`, meta);
  return user;
};

export const cabutSemuaSesiPengguna = async (id, meta, aktor) => {
  const userId = idValid(id, 'ID pengguna');
  const user = await cariUserById(userId);
  if (!user) throw new AppError(404, 'USER_TIDAK_DITEMUKAN', 'Pengguna tidak ditemukan.');
  await cabutSesiUser(userId);
  await catatAksi(aktor, 'admin.user.sessions_revoke', `Mencabut semua sesi ${user.email}`, meta);
  return user;
};

// ---------------------------------------------------------------------------
// Peran
// ---------------------------------------------------------------------------
export const ambilDaftarRole = () => daftarRole();

export const ambilDetailRole = async (id) => {
  const role = await cariRoleById(idValid(id, 'ID peran'));
  if (!role) throw new AppError(404, 'ROLE_TIDAK_DITEMUKAN', 'Peran tidak ditemukan.');
  const [permissions, izin, jumlahUser] = await Promise.all([
    daftarPermission(),
    role.slug === 'admin' ? daftarPermission() : izinRole(role.id),
    hitungUserRole(role.id)
  ]);
  return {
    role,
    permissions,
    izinIds: izin.map((item) => Number(item.id)),
    jumlahUser
  };
};

export const buatRoleBaru = async (input, meta, aktor) => {
  const slug = slugRoleValid(input.slug);
  const nama = teks(input.name, 'Nama peran', { max: 100 });
  const deskripsi = teks(input.description, 'Deskripsi', { min: 0, max: 255, wajib: false });
  if (await cariRoleBySlug(slug)) {
    throw new AppError(409, 'ROLE_SUDAH_ADA', 'Slug peran tersebut sudah digunakan.');
  }
  const role = await buatRole({ slug, name: nama, description: deskripsi || null });
  await simpanIzinRole(role.id, daftarId(input.permission_ids));
  await catatAksi(aktor, 'admin.role.create', `Membuat peran ${slug}`, meta);
  return role;
};

export const perbaruiRoleData = async (id, input, meta, aktor) => {
  const roleId = idValid(id, 'ID peran');
  const role = await cariRoleById(roleId);
  if (!role) throw new AppError(404, 'ROLE_TIDAK_DITEMUKAN', 'Peran tidak ditemukan.');
  const nama = teks(input.name, 'Nama peran', { max: 100 });
  const deskripsi = teks(input.description, 'Deskripsi', { min: 0, max: 255, wajib: false });

  await perbaruiRole(roleId, { name: nama, description: deskripsi || null });
  if (role.slug === 'admin') {
    const semua = await daftarPermission();
    await simpanIzinRole(
      roleId,
      semua.map((permission) => permission.id)
    );
  } else {
    await simpanIzinRole(roleId, daftarId(input.permission_ids));
  }
  await catatAksi(aktor, 'admin.role.update', `Memperbarui peran ${role.slug}`, meta);
  return cariRoleById(roleId);
};

export const hapusRoleData = async (id, meta, aktor) => {
  const roleId = idValid(id, 'ID peran');
  const role = await cariRoleById(roleId);
  if (!role) throw new AppError(404, 'ROLE_TIDAK_DITEMUKAN', 'Peran tidak ditemukan.');
  if (Number(role.is_system) === 1) {
    throw new AppError(400, 'ROLE_SISTEM', 'Peran sistem tidak dapat dihapus.');
  }
  if ((await hitungUserRole(roleId)) > 0) {
    throw new AppError(409, 'ROLE_DIPAKAI', 'Peran masih dipakai pengguna dan tidak dapat dihapus.');
  }
  await hapusRole(roleId);
  await catatAksi(aktor, 'admin.role.delete', `Menghapus peran ${role.slug}`, meta);
};

// ---------------------------------------------------------------------------
// Izin
// ---------------------------------------------------------------------------
export const ambilDaftarPermission = () => daftarPermission();

export const ambilDetailPermission = async (id) => {
  const permission = await cariPermissionById(idValid(id, 'ID izin'));
  if (!permission) throw new AppError(404, 'IZIN_TIDAK_DITEMUKAN', 'Izin tidak ditemukan.');
  return permission;
};

export const buatPermissionBaru = async (input, meta, aktor) => {
  const slug = slugIzinValid(input.slug);
  const nama = teks(input.name, 'Nama izin', { max: 150 });
  const app = teks(input.app || 'sso', 'Aplikasi', { max: 50 });
  const deskripsi = teks(input.description, 'Deskripsi', { min: 0, max: 255, wajib: false });
  if (await cariPermissionBySlug(slug)) {
    throw new AppError(409, 'IZIN_SUDAH_ADA', 'Slug izin tersebut sudah digunakan.');
  }
  const permission = await buatPermission({
    slug,
    name: nama,
    app: app.toLowerCase(),
    description: deskripsi || null
  });
  await catatAksi(aktor, 'admin.permission.create', `Membuat izin ${slug}`, meta);
  return permission;
};

export const perbaruiPermissionData = async (id, input, meta, aktor) => {
  const permissionId = idValid(id, 'ID izin');
  const permission = await cariPermissionById(permissionId);
  if (!permission) throw new AppError(404, 'IZIN_TIDAK_DITEMUKAN', 'Izin tidak ditemukan.');
  const nama = teks(input.name, 'Nama izin', { max: 150 });
  const app = teks(input.app || 'sso', 'Aplikasi', { max: 50 });
  const deskripsi = teks(input.description, 'Deskripsi', { min: 0, max: 255, wajib: false });
  await perbaruiPermission(permissionId, {
    name: nama,
    app: app.toLowerCase(),
    description: deskripsi || null
  });
  await catatAksi(aktor, 'admin.permission.update', `Memperbarui izin ${permission.slug}`, meta);
  return cariPermissionById(permissionId);
};

export const hapusPermissionData = async (id, meta, aktor) => {
  const permissionId = idValid(id, 'ID izin');
  const permission = await cariPermissionById(permissionId);
  if (!permission) throw new AppError(404, 'IZIN_TIDAK_DITEMUKAN', 'Izin tidak ditemukan.');
  if ((await hitungRolePermission(permissionId)) > 0) {
    throw new AppError(
      409,
      'IZIN_DIPAKAI',
      'Izin masih diberikan ke peran lain. Lepaskan dari peran terlebih dahulu.'
    );
  }
  await hapusPermission(permissionId);
  await catatAksi(aktor, 'admin.permission.delete', `Menghapus izin ${permission.slug}`, meta);
};

// ---------------------------------------------------------------------------
// Bidang
// ---------------------------------------------------------------------------
export const ambilDaftarBidang = () => daftarBidang();

export const ambilDetailBidang = async (id) => {
  const bidang = await cariBidangById(idValid(id, 'ID bidang'));
  if (!bidang) throw new AppError(404, 'BIDANG_TIDAK_DITEMUKAN', 'Bidang tidak ditemukan.');
  const pemakai = await hitungPemakaiBidang(bidang.id);
  return { bidang, ...pemakai };
};

export const buatBidangBaru = async (input, meta, aktor) => {
  const kode = kodeBidangValid(input.kode);
  const nama = teks(input.nama, 'Nama bidang', { max: 150 });
  const deskripsi = teks(input.description, 'Deskripsi', { min: 0, max: 255, wajib: false });
  const aktif = !(input.aktif === false || input.aktif === '0' || input.aktif === 0);
  await cekKodeBidangUnik(kode);
  const bidang = await buatBidang({
    kode,
    nama,
    description: deskripsi || null,
    aktif
  });
  await catatAksi(aktor, 'admin.bidang.create', `Membuat bidang ${kode} (${nama})`, meta);
  return bidang;
};

export const perbaruiBidangData = async (id, input, meta, aktor) => {
  const bidangId = idValid(id, 'ID bidang');
  const bidangLama = await cariBidangById(bidangId);
  if (!bidangLama) throw new AppError(404, 'BIDANG_TIDAK_DITEMUKAN', 'Bidang tidak ditemukan.');
  const kode = kodeBidangValid(input.kode);
  const nama = teks(input.nama, 'Nama bidang', { max: 150 });
  const deskripsi = teks(input.description, 'Deskripsi', { min: 0, max: 255, wajib: false });
  const aktif = !(input.aktif === false || input.aktif === '0' || input.aktif === 0);
  await cekKodeBidangUnik(kode, bidangId);
  await perbaruiBidang(bidangId, {
    kode,
    nama,
    description: deskripsi || null,
    aktif
  });
  await catatAksi(
    aktor,
    'admin.bidang.update',
    `Memperbarui bidang ${kode} (${nama}); ${aktif ? 'aktif' : 'nonaktif'}`,
    meta
  );
  return cariBidangById(bidangId);
};

export const hapusBidangData = async (id, meta, aktor) => {
  const bidangId = idValid(id, 'ID bidang');
  const bidang = await cariBidangById(bidangId);
  if (!bidang) throw new AppError(404, 'BIDANG_TIDAK_DITEMUKAN', 'Bidang tidak ditemukan.');
  const pemakai = await hitungPemakaiBidang(bidangId);
  if (pemakai.jumlahUser > 0 || pemakai.jumlahRole > 0) {
    throw new AppError(
      409,
      'BIDANG_DIPAKAI',
      'Bidang masih dipakai pengguna atau peran khusus bidang dan tidak dapat dihapus.'
    );
  }
  await hapusBidang(bidangId);
  await catatAksi(aktor, 'admin.bidang.delete', `Menghapus bidang ${bidang.kode}`, meta);
};

// ---------------------------------------------------------------------------
// Akun sendiri
// ---------------------------------------------------------------------------
export const perbaruiProfilSendiri = async (user, input, meta) => {
  const nama = teks(input.name, 'Nama', { max: 150 });
  await perbaruiNamaUser(user.id, nama);
  await catatAksi(user, 'account.profile_update', 'Memperbarui nama profil', meta);
  return cariUserById(user.id);
};
