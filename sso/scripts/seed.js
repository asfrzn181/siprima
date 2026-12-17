import { env } from '../src/config/env.js';
import { tutupPool } from '../src/config/db.js';
import { buatUser, cariUserByEmail } from '../src/repositories/user.repository.js';
import { hashPassword } from '../src/utils/crypto.js';
import { validasiEmail, validasiNama, validasiSandi } from './lib/utils.js';

const jalankan = async () => {
  const email = validasiEmail(env.admin.email);
  const nama = validasiNama(env.admin.name || 'Admin SSO', 'SSO_ADMIN_NAME');
  const sandi = validasiSandi(env.admin.password);

  const ada = await cariUserByEmail(email);
  if (ada) {
    console.log(`[seed] admin ${email} sudah ada (id ${ada.id}); tidak ada perubahan.`);
    return;
  }

  const user = await buatUser({
    email,
    name: nama,
    passwordHash: await hashPassword(sandi),
    role: 'admin'
  });
  console.log(`[seed] admin dibuat: ${user.email} (id ${user.id})`);
};

try {
  await jalankan();
} catch (galat) {
  console.error('[seed] gagal:', galat.message);
  process.exitCode = 1;
} finally {
  await tutupPool().catch(() => {});
}
