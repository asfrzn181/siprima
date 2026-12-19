import { escape, escapeId } from 'mysql2';

const CHUNK_BARIS = 200;

// `escape` dari mysql2 memakai zona waktu lokal secara default; kirim 'Z'
// karena pool SiPrima membaca MySQL sebagai UTC dan backup harus setia.
const escapeValue = (nilai) => escape(nilai, false, 'Z');

const escapeIdentifier = (nilai) => escapeId(String(nilai || ''));

// Buat dump SQL (.sql) sederhana dari seluruh tabel di database saat ini.
// `query` disuntikkan agar fungsi mudah diuji; harus mengembalikan baris.
export const buatSqlDump = async (query, { tabel: pilihTabel = null } = {}) => {
  const tableRows = await query(
    "SELECT table_name AS nama FROM information_schema.tables " +
      "WHERE table_schema = DATABASE() AND table_type = 'BASE TABLE' ORDER BY table_name ASC"
  );
  let tabel = tableRows.map((row) => row.nama);
  if (pilihTabel) {
    const set = new Set(pilihTabel);
    tabel = tabel.filter((nama) => set.has(nama));
  }

  const baris = {};
  const bagian = [
    '-- SiPrima SQL backup',
    `-- Dibuat: ${new Date().toISOString()}`,
    'SET NAMES utf8mb4;',
    'SET FOREIGN_KEY_CHECKS = 0;',
    ''
  ];

  for (const nama of tabel) {
    const id = escapeIdentifier(nama);
    const dibuat = await query(`SHOW CREATE TABLE ${id}`);
    const createSql = dibuat?.[0]?.['Create Table'] || dibuat?.[0]?.['Create table'] || '';

    const kolomRows = await query(
      'SELECT column_name AS nama FROM information_schema.columns ' +
        'WHERE table_schema = DATABASE() AND table_name = ? ORDER BY ordinal_position',
      [nama]
    );
    const kolom = kolomRows.map((row) => row.nama);

    const data = await query(`SELECT * FROM ${id}`);
    baris[nama] = data.length;

    bagian.push(`DROP TABLE IF EXISTS ${id};`, `${createSql};`, '');

    if (data.length && kolom.length) {
      const kolomSql = kolom.map(escapeIdentifier).join(', ');
      for (let i = 0; i < data.length; i += CHUNK_BARIS) {
        const potongan = data.slice(i, i + CHUNK_BARIS);
        const nilai = potongan
          .map((row) => `(${kolom.map((kunci) => escapeValue(row[kunci])).join(', ')})`)
          .join(',\n');
        bagian.push(`INSERT INTO ${id} (${kolomSql}) VALUES`, `${nilai};`, '');
      }
    }
  }

  bagian.push('SET FOREIGN_KEY_CHECKS = 1;', '');
  return { sql: bagian.join('\n'), tabel, baris };
};
