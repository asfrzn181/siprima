import assert from 'node:assert/strict';
import test from 'node:test';
import { hitungNomorKosong } from '../src/repositories/numberingQuery.repository.js';

const issued = (seq, tgl, full = '') => ({ seq, status: 'ISSUED', letter_date: tgl, full_number: full });
const voidn = (seq, tgl, reason = '', full = '') => ({
  seq,
  status: 'VOID',
  letter_date: tgl,
  full_number: full,
  void_reason: reason
});

test('nomor kosong (bolong) terdeteksi dengan rentang tanggal kronologis', () => {
  const hasil = hitungNomorKosong(
    [issued(1, '2026-01-10T00:00:00.000Z'), issued(3, '2026-01-20T00:00:00.000Z')],
    3
  );
  assert.equal(hasil.items.length, 1);
  const [item] = hasil.items;
  assert.equal(item.seq, 2);
  assert.equal(item.sumber, 'BOLONG');
  assert.equal(item.tanggal, '2026-01-10');
  assert.equal(item.tanggalMulai, '2026-01-10');
  assert.equal(item.tanggalSelesai, '2026-01-20');
  assert.equal(item.diBawahCounter, true);
});

test('nomor dibatalkan (VOID) terdeteksi dengan tanggal asal dan alasan', () => {
  const hasil = hitungNomorKosong(
    [
      issued(1, '2026-01-10T00:00:00.000Z'),
      voidn(2, '2026-01-15T00:00:00.000Z', 'Salah ketik', 'B-800/2/BKPSDMD/III/2026'),
      issued(3, '2026-01-20T00:00:00.000Z')
    ],
    3
  );
  assert.equal(hasil.items.length, 1);
  const [item] = hasil.items;
  assert.equal(item.seq, 2);
  assert.equal(item.sumber, 'BATAL');
  assert.equal(item.tanggal, '2026-01-15');
  assert.equal(item.nomor, 'B-800/2/BKPSDMD/III/2026');
  assert.match(item.keterangan, /Salah ketik/);
  assert.equal(item.diBawahCounter, false);
});

test('tanpa kosong atau batal tidak ada item', () => {
  const hasil = hitungNomorKosong(
    [issued(1, '2026-01-10T00:00:00.000Z'), issued(2, '2026-01-11T00:00:00.000Z')],
    2
  );
  assert.deepEqual(hasil.items, []);
  assert.equal(hasil.maks, 2);
});
