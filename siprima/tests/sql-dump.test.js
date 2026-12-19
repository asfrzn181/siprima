import assert from 'node:assert/strict';
import test from 'node:test';
import { buatSqlDump } from '../src/utils/sqlDump.js';

const mockQuery = async (sql) => {
  if (sql.includes('information_schema.tables')) {
    return [{ nama: 'master_bidang' }, { nama: 'surat_keluar' }];
  }
  if (sql.startsWith('SHOW CREATE TABLE')) {
    const nama = sql.match(/`([^`]+)`/)?.[1] || '';
    return [{ 'Create Table': `CREATE TABLE \`${nama}\` (\`id\` int NOT NULL)` }];
  }
  if (sql.includes('information_schema.columns')) return [{ nama: 'id' }, { nama: 'nama' }];
  if (sql.startsWith('SELECT *')) {
    const nama = sql.match(/`([^`]+)`/)?.[1] || '';
    return nama === 'surat_keluar'
      ? [{ id: 1, nama: "O'Brien" }, { id: 2, nama: null }]
      : [{ id: 9, nama: 'Sekretariat' }];
  }
  return [];
};

test('buatSqlDump menghasilkan CREATE TABLE + INSERT dengan escaping', async () => {
  const { sql, tabel, baris } = await buatSqlDump(mockQuery);
  assert.deepEqual(tabel, ['master_bidang', 'surat_keluar']);
  assert.equal(baris.surat_keluar, 2);
  assert.match(sql, /SET FOREIGN_KEY_CHECKS = 0;/);
  assert.match(sql, /SET FOREIGN_KEY_CHECKS = 1;/);
  assert.match(sql, /DROP TABLE IF EXISTS `surat_keluar`;/);
  assert.match(sql, /CREATE TABLE `surat_keluar`/);
  assert.match(sql, /INSERT INTO `surat_keluar` \(`id`, `nama`\) VALUES/);
  assert.match(sql, /'O\\'Brien'/);
  assert.match(sql, /\(2, NULL\)/);
});

test('pilihTabel membatasi tabel yang di-dump', async () => {
  const { tabel } = await buatSqlDump(mockQuery, { tabel: ['surat_keluar'] });
  assert.deepEqual(tabel, ['surat_keluar']);
});
