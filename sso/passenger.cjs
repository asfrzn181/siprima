// Loader CommonJS untuk Phusion Passenger (cPanel).
// Passenger memuat startup file dengan require(), sehingga entry ESM dimuat
// lewat dynamic import. Set Application startup file cPanel ke passenger.cjs.
async function mulai() {
  try {
    await import('./src/server.js');
  } catch (galat) {
    console.error('[sso] gagal dimuat:', galat);
    process.exit(1);
  }
}

mulai();
