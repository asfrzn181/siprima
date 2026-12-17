import { env } from './config/env.js';
import { cekKoneksi, tutupPool } from './config/db.js';
import { buatApp } from './app.js';
import { bersihkanDataKedaluwarsa } from './repositories/totp.repository.js';
import { bersihkanPayloadKedaluwarsa } from './oidc/adapter.js';

// Sembunyikan jejak stack untuk error tak tertangani, tetap catat pesannya.
process.on('unhandledRejection', (alasan) => {
  console.error('[sso] promise rejection tak tertangani:', alasan);
});

const { app } = await buatApp().catch((galat) => {
  console.error('[sso] gagal menyiapkan aplikasi:', galat.message);
  process.exit(1);
});

try {
  await cekKoneksi();
} catch (galat) {
  console.error('[sso] koneksi database gagal:', galat.message);
  process.exit(1);
}

const server = app.listen(env.port, () => {
  console.log(`[sso] berjalan di port ${env.port} — issuer ${env.issuer}`);
});

// Pembersihan berkala data kedaluwarsa (sesi, challenge, payload OIDC).
const timerBersih = setInterval(async () => {
  try {
    await bersihkanDataKedaluwarsa();
    await bersihkanPayloadKedaluwarsa();
  } catch (galat) {
    console.error('[sso] pembersihan berkala gagal:', galat.message);
  }
}, 30 * 60 * 1000);
timerBersih.unref();

const tutup = (sinyal) => {
  console.log(`[sso] menerima ${sinyal}, menutup server...`);
  const paksa = setTimeout(() => process.exit(1), 8000);
  paksa.unref();
  server.close(async () => {
    clearInterval(timerBersih);
    try {
      await tutupPool();
    } catch {
      // abaikan
    }
    process.exit(0);
  });
};

process.on('SIGINT', () => tutup('SIGINT'));
process.on('SIGTERM', () => tutup('SIGTERM'));
