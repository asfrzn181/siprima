import fs from 'node:fs';
import path from 'node:path';
import mysql from 'mysql2/promise';
import { env, akarSso } from '../src/config/env.js';
import { connectionConfig, query, tutupPool } from '../src/config/db.js';

const jalankan = async () => {
  const fileSkema = path.join(akarSso, 'db', 'schema.sql');
  const sql = fs.readFileSync(fileSkema, 'utf8');
  const pernyataan = sql
    .split('\n')
    .filter((baris) => !baris.trim().startsWith('--'))
    .join('\n')
    .split(';')
    .map((bagian) => bagian.trim())
    .filter(Boolean);

  if (!pernyataan.length) throw new Error(`Skema kosong: ${fileSkema}`);

  // Pastikan database ada. Bila user MySQL tidak punya hak CREATE DATABASE,
  // lanjutkan saja dan biarkan koneksi ke database membuktikan keberadaannya.
  const koneksi = await mysql.createConnection({
    host: env.db.host,
    port: env.db.port,
    user: env.db.user,
    password: env.db.password,
    ...(env.db.ssl ? { ssl: { rejectUnauthorized: true } } : {})
  });
  try {
    await koneksi.query(
      `CREATE DATABASE IF NOT EXISTS \`${env.db.name}\` CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci`
    );
    console.log(`[migrate] database \`${env.db.name}\` siap.`);
  } catch (galat) {
    if (['ER_DBACCESS_DENIED_ERROR', 'ER_SPECIFIC_ACCESS_DENIED_ERROR'].includes(galat.code)) {
      console.warn(
        `[migrate] tidak dapat membuat database (${galat.code}); melanjutkan ke database yang sudah ada.`
      );
    } else {
      throw galat;
    }
  } finally {
    await koneksi.end();
  }

  for (const [indeks, satu] of pernyataan.entries()) {
    try {
      await query(satu);
    } catch (galat) {
      throw new Error(`Pernyataan skema #${indeks + 1} gagal: ${galat.message}`);
    }
  }
  console.log(`[migrate] ${pernyataan.length} pernyataan skema berhasil dijalankan.`);
};

try {
  await jalankan();
} catch (galat) {
  console.error('[migrate] gagal:', galat.message);
  if (galat.code === 'ER_BAD_DB_ERROR') {
    console.error(
      `[migrate] database \`${env.db.name}\` belum ada dan user MySQL tidak dapat membuatnya. Buat database terlebih dahulu di cPanel/MySQL.`
    );
  }
  process.exitCode = 1;
} finally {
  await tutupPool().catch(() => {});
}
