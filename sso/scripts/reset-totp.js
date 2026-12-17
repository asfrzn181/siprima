import { tutupPool } from '../src/config/db.js';
import {
  cariUserByEmail,
  cariUserById,
  resetTotpPaksa
} from '../src/repositories/user.repository.js';
import { cabutSesiUser } from '../src/repositories/session.repository.js';
import { hapusChallengeUser, hapusRecoveryCodes } from '../src/repositories/totp.repository.js';
import { catatAudit } from '../src/repositories/audit.repository.js';
import { ambil, ada, parseArgs, validasiEmail } from './lib/utils.js';

const BANTUAN = `
Penggunaan:
  npm run totp:reset -- --email <email>
  npm run totp:reset -- --id <user_id>

Efek:
  - Menonaktifkan 2FA dan menghapus secret/recovery code pengguna.
  - Mencabut seluruh sesi SSO dan challenge login yang tertunda.
  - Menandai totp_reset_required=1; pengguna dapat masuk dengan kata sandi
    lalu mendaftarkan ulang autentikator lewat halaman /account.
`;

const jalankan = async () => {
  const opsi = parseArgs();
  if (ada(opsi, 'help') || ada(opsi, 'bantuan')) {
    console.log(BANTUAN.trim());
    return;
  }

  const email = ambil(opsi, 'email');
  const id = ambil(opsi, 'id');
  if (!email && !id) throw new Error('Sertakan --email <email> atau --id <user_id>.');

  let user;
  if (email) {
    user = await cariUserByEmail(validasiEmail(email));
  } else {
    if (!/^\d+$/.test(String(id))) throw new Error('--id harus angka.');
    user = await cariUserById(Number(id));
  }
  if (!user) throw new Error('Pengguna tidak ditemukan.');

  await resetTotpPaksa(user.id);
  await hapusRecoveryCodes(user.id);
  await hapusChallengeUser(user.id);
  await cabutSesiUser(user.id);
  await catatAudit({
    userId: user.id,
    email: user.email,
    aksi: 'totp.reset_admin',
    detail: 'Reset 2FA paksa oleh administrator melalui CLI',
    ip: 'cli',
    userAgent: 'cli'
  });

  console.log(
    `[totp:reset] 2FA untuk ${user.email} (id ${user.id}) dinonaktifkan; seluruh sesi dicabut.`
  );
  console.log(
    '[totp:reset] Pengguna dapat masuk dengan kata sandi lalu mendaftarkan ulang autentikator di halaman akun.'
  );
};

try {
  await jalankan();
} catch (galat) {
  console.error('[totp:reset] gagal:', galat.message);
  process.exitCode = 1;
} finally {
  await tutupPool().catch(() => {});
}
