import { tutupPool } from '../src/config/db.js';
import { buatUser, cariUserByEmail } from '../src/repositories/user.repository.js';
import { hashPassword } from '../src/utils/crypto.js';
import {
  ambil,
  ada,
  parseArgs,
  validasiEmail,
  validasiNama,
  validasiSandi
} from './lib/utils.js';

const BANTUAN = `
Penggunaan:
  npm run user:create -- --email <email> --name "<nama>" --password <sandi> [--role <slug-peran>]

Keterangan:
  --password minimal 10 karakter (gunakan tanda kutip bila ada karakter khusus).
  --role     default "user". Peran harus sudah ada di tabel sso_roles; buat
             peran baru lebih dulu lewat UI admin SSO (/admin/roles) atau
             gunakan salah satu peran bawaan: admin, user, operator, pimpinan, bidang.
`;

const jalankan = async () => {
  const opsi = parseArgs();
  if (ada(opsi, 'help') || ada(opsi, 'bantuan')) {
    console.log(BANTUAN.trim());
    return;
  }

  const email = validasiEmail(ambil(opsi, 'email'));
  const nama = validasiNama(ambil(opsi, 'name'));
  const sandi = validasiSandi(ambil(opsi, 'password'));
  const role = String(ambil(opsi, 'role') || 'user')
    .trim()
    .toLowerCase();
  if (!/^[a-z0-9][a-z0-9._-]{1,49}$/.test(role)) {
    throw new Error(
      '--role harus 2-50 karakter: huruf kecil, angka, titik, garis bawah, atau tanda hubung.'
    );
  }

  const adaUser = await cariUserByEmail(email);
  if (adaUser) throw new Error(`Pengguna dengan email ${email} sudah terdaftar.`);

  const user = await buatUser({
    email,
    name: nama,
    passwordHash: await hashPassword(sandi),
    role
  });
  console.log(`[user:create] pengguna dibuat: ${user.email} (id ${user.id}, role ${role})`);
};

try {
  await jalankan();
} catch (galat) {
  console.error('[user:create] gagal:', galat.message);
  process.exitCode = 1;
} finally {
  await tutupPool().catch(() => {});
}
