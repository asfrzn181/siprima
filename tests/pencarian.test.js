import assert from 'node:assert/strict';
import test from 'node:test';
import { cocokPencarian, normalisasiPencarian, tokenPencarian } from '../src/utils/pencarian.js';

const MEDAN = ['noSurat', 'hal', 'tujuan', 'isiRingkas'];
const surat = {
  noSurat: 'B-800/4/BKPSDMD/III/2026',
  hal: 'SURAT PENUNJUKAN ADMIN INSTANSI I-Merit (Integrated Merit) a.n. AISYAH FIDDIYAH AYU UTAMI, S.Mat',
  tujuan: 'Kepala Badan',
  isiRingkas: 'Penunjukan admin instansi.'
};

test('pencarian fleksibel menemukan kata di tengah perihal', () => {
  assert.equal(cocokPencarian(surat, MEDAN, 'AISYAH'), true);
  assert.equal(cocokPencarian(surat, MEDAN, 'aisyah'), true);
  assert.equal(cocokPencarian(surat, MEDAN, 'UTAMI'), true);
  assert.equal(cocokPencarian(surat, MEDAN, 'SURAT PENUNJUKAN'), true);
  assert.equal(cocokPencarian(surat, MEDAN, 'penunjukan instansi'), true);
  assert.equal(cocokPencarian(surat, MEDAN, '800'), true);
  assert.equal(cocokPencarian(surat, MEDAN, 'tidak ada'), false);
});

test('pencarian mencocokkan nilai pada beberapa medan sekaligus', () => {
  assert.equal(cocokPencarian(surat, MEDAN, 'kepala badan aisyah'), true);
  assert.equal(cocokPencarian(surat, MEDAN, 'B-800 kepala'), true);
});

test('normalisasi mengabaikan huruf besar, spasi ganda, tanda baca, dan diakritik', () => {
  assert.equal(normalisasiPencarian('  AISYAH   Fid\'diyah  '), 'aisyah fiddiyah');
  assert.equal(normalisasiPencarian('Café'), 'cafe');
  assert.equal(normalisasiPencarian('B-800/4/BKPSDMD/III/2026'), 'b 800 4 bkpsdmd iii 2026');
  assert.deepEqual(tokenPencarian('Surat  Surat AISYAH'), ['surat', 'aisyah']);
  assert.deepEqual(tokenPencarian('   '), []);
});

test('pencarian toleran terhadap tanda baca', () => {
  assert.equal(cocokPencarian(surat, MEDAN, 'AISYAH, S.Mat'), true);
  assert.equal(cocokPencarian(surat, MEDAN, 'I-Merit'), true);
  assert.equal(cocokPencarian(surat, MEDAN, 'B-800/4'), true);
});

test('kata kunci kosong selalu cocok', () => {
  assert.equal(cocokPencarian(surat, MEDAN, ''), true);
  assert.equal(cocokPencarian(surat, MEDAN, '   '), true);
});
