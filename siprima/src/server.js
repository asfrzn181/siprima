import { app } from './app.js';
import { env } from './config/env.js';
import { catatError, catatInfo } from './config/logger.js';
import { pastikanFolderUnggahan } from './repositories/storage.repository.js';

const laporkanGalat = (error, sumber) => {
  catatError(error, { sumber });
  if (error?.code === 'EADDRINUSE') {
    console.error(
      `SiPrima gagal dijalankan: port ${env.PORT} sudah dipakai. ` +
        'Hentikan proses lain yang memakai port tersebut atau ubah PORT di .env.'
    );
    return;
  }
  console.error(`SiPrima gagal dijalankan: ${error instanceof Error ? error.message : String(error)}`);
};

const jalankan = () => {
  pastikanFolderUnggahan();
  const server = app.listen(env.PORT, () => {
    catatInfo('SiPrima berjalan', { port: env.PORT, env: env.NODE_ENV });
  });

  server.on('error', (error) => {
    laporkanGalat(error, 'server');
    process.exit(1);
  });

  const hentikan = (sinyal) => {
    catatInfo('SiPrima dihentikan', { sinyal });
    server.close(() => process.exit(0));
  };

  process.on('SIGTERM', () => hentikan('SIGTERM'));
  process.on('SIGINT', () => hentikan('SIGINT'));
  process.on('unhandledRejection', (error) => catatError(error, { sumber: 'unhandledRejection' }));
  process.on('uncaughtException', (error) => {
    laporkanGalat(error, 'uncaughtException');
    process.exit(1);
  });
};

jalankan();
