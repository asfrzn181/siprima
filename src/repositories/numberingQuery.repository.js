import { one, query } from '../config/db.js';
import { STATUS_NOMOR } from '../constants/index.js';
import { cariNomor } from './master.repository.js';
import {
  bangunNomor,
  normalisasiMenu,
  petaNomor,
  siapkanKonteks,
  tersediaNomor
} from './numbering.repository.js';
import {
  MENU_NOMOR,
  defaultFormatMenu,
  monthRoman,
  normalizeGolongan,
  renderNomor
} from '../utils/nomor.js';
import { tanggalMurni, tahunJakarta } from '../utils/tanggal.js';

// Menu penomoran dianggap "tetangga aktif" bila bukan VOID dan punya tanggal.
const nomorAktif = (row) => Boolean(row) && row.status !== STATUS_NOMOR.VOID && Boolean(row.letter_date);

// Tetangga aktif terdekat di kiri/kanan satu urutan; nomor VOID/bolong tidak dihitung.
const tetanggaAktifLokal = (peta, maks, seq) => {
  let sebelum = null;
  for (let i = seq - 1; i >= 1; i -= 1) {
    const row = peta.get(i);
    if (nomorAktif(row)) {
      sebelum = row;
      break;
    }
  }
  let sesudah = null;
  for (let i = seq + 1; i <= maks; i += 1) {
    const row = peta.get(i);
    if (nomorAktif(row)) {
      sesudah = row;
      break;
    }
  }
  return { sebelum, sesudah };
};

export const cariNomorByFullNumber = async (fullNumber) => {
  const row = await one('SELECT * FROM letter_numbers WHERE full_number = ? LIMIT 1', [
    String(fullNumber || '').trim()
  ]);
  return row ? petaNomor(row) : null;
};

export const cariRegisterNomor = async (id) => {
  const row = await one('SELECT * FROM letter_numbers WHERE id = ?', [id]);
  return row ? petaNomor(row) : null;
};

export const pratinjauNomor = async ({ menu, jenisId, bidangKode, tanggal, backdate = false, sifat = '' }) => {
  const konteks = await siapkanKonteks({ menu, jenisId, bidangKode });
  const daftar = await tersediaNomor({ menu: konteks.menu, jenisId, bidangKode, tanggal, backdate, sifat });
  const tanggalBagian = daftar.tahun;
  const seqBerikut = daftar.berikutnya;
  const nomorBerikut = seqBerikut
    ? bangunNomor({
        menu: konteks.menu,
        master: konteks.master,
        bidangKode: konteks.bidangKode,
        seq: seqBerikut,
        date: tanggal,
        sifat
      }).full_number
    : '';
  const terpilih = daftar.items.length
    ? daftar.items[0]
    : { seq: seqBerikut, nomor: nomorBerikut };
  return {
    noSurat: terpilih.nomor || '',
    next: terpilih.seq,
    previous: daftar.items.length ? null : seqBerikut,
    year: tanggalBagian,
    menu: konteks.menu,
    golongan: konteks.menu === 'SK' ? 'SK' : konteks.menu === 'SE' ? 'SE' : 'LAINNYA',
    unit: konteks.bidangKode,
    unitNama: konteks.bidang ? konteks.bidang.nama : '',
    tersedia: daftar.items,
    berikutnya: seqBerikut
  };
};

const ambilMasterAman = async (jenisId) => {
  try {
    return await cariNomor(jenisId);
  } catch {
    return null;
  }
};

const bandingkanUrutan = (a, b) => Number(a.seq) - Number(b.seq);

export const verifikasiUrutan = async (tahun, scopeKey = null) => {
  const rows = (
    await query(
      `SELECT * FROM letter_numbers WHERE tahun = ? ${scopeKey ? 'AND (scope_key = ? OR menu = ?)' : ''}`,
      scopeKey ? [Number(tahun), scopeKey, scopeKey] : [Number(tahun)]
    )
  )
    .map(petaNomor)
    .sort(bandingkanUrutan);

  const groups = new Map();
  const digunakan = new Set();
  const issues = [];
  const masters = new Map();

  for (const jenisId of [...new Set(rows.map((row) => row.jenisId).filter(Boolean))]) {
    masters.set(jenisId, await ambilMasterAman(jenisId));
  }

  for (const row of rows) {
    const menu = row.menu || 'SURAT_KELUAR';
    const identitas = `${menu}:${row.seq}`;
    if (digunakan.has(identitas)) {
      issues.push({ type: 'DUPLICATE_SEQUENCE', id: row.id, identity: identitas, seq: row.seq });
    }
    digunakan.add(identitas);

    const master = masters.get(row.jenisId);
    const golongan = normalizeGolongan(row.golongan || master?.golongan);
    const expected = renderNomor(defaultFormatMenu(menu), {
      KODE: row.klasifikasi,
      GOLONGAN: golongan,
      SIFAT: '',
      URUT: row.seq,
      UNIT: row.kode_bidang || row.unit,
      BIDANG: row.kode_bidang || row.unit,
      TAHUN: row.tahun,
      BULAN: String(row.bulan ?? '').padStart(2, '0'),
      BULAN_ROMAWI: row.bulan_romawi || monthRoman(row.bulan)
    });
    // letter_numbers tidak menyimpan sifat, jadi awalan B-/T- pada nomor
    // surat keluar dilepas sebelum dibandingkan dengan pola.
    const aktual =
      menu === MENU_NOMOR.SURAT_KELUAR
        ? String(row.full_number || '').replace(/^(SR|B|T|R)-/, '')
        : String(row.full_number || '');
    if (aktual !== expected) {
      issues.push({ type: 'NUMBER_MISMATCH', id: row.id, expected, actual: row.full_number, seq: row.seq });
    }

    const kunciGrup = `${row.tahun}:${menu}`;
    if (!groups.has(kunciGrup)) groups.set(kunciGrup, new Map());
    groups.get(kunciGrup).set(Number(row.seq), row);
  }

  const celah = [];
  for (const [grup, isi] of groups) {
    const maks = Math.max(...isi.keys());
    for (let seq = 1; seq <= maks; seq += 1) {
      if (!isi.has(seq)) celah.push({ group: grup, seq });
    }
  }

  return { tahun: Number(tahun), total: rows.length, issues, celah };
};

// Murni: hitung nomor kosong & nomor batal dari daftar baris letter_numbers.
// `rows` adalah objek petaNomor (seq, status, letter_date, full_number, void_reason).
export const hitungNomorKosong = (rows, lastSeq = 0) => {
  const peta = new Map(rows.map((row) => [Number(row.seq), row]));
  const maks = rows.reduce((m, row) => Math.max(m, Number(row.seq)), 0);
  const items = [];

  for (let seq = 1; seq <= maks; seq += 1) {
    const row = peta.get(seq);
    const { sebelum, sesudah } = tetanggaAktifLokal(peta, maks, seq);
    const sebelumTgl = sebelum ? tanggalMurni(sebelum.letter_date) : null;
    const sesudahTgl = sesudah ? tanggalMurni(sesudah.letter_date) : null;
    const tanggalMulai = sebelumTgl;
    const tanggalSelesai = sesudahTgl;

    if (!row) {
      const tanggal = sebelumTgl || sesudahTgl || null;
      const batasSebelum = sebelum ? `nomor ${sebelum.seq} (${sebelumTgl || '-'})` : null;
      const batasSesudah = sesudah ? `nomor ${sesudah.seq} (${sesudahTgl || '-'})` : null;
      const keterangan = sebelum && sesudah
        ? `Di antara ${batasSebelum} dan ${batasSesudah}.`
        : sebelum
          ? `Setelah ${batasSebelum}; tanpa batas atas.`
          : sesudah
            ? `Sebelum ${batasSesudah}; tanpa batas bawah.`
            : 'Nomor kosong dalam tahun ini.';
      items.push({
        seq,
        sumber: 'BOLONG',
        nomor: '',
        tanggal,
        tanggalMulai,
        tanggalSelesai,
        keterangan,
        alasan: '',
        diBawahCounter: seq <= lastSeq
      });
      continue;
    }

    if (row.status === STATUS_NOMOR.VOID) {
      const tanggal = tanggalMurni(row.letter_date);
      const alasan = row.void_reason ? String(row.void_reason).trim() : '';
      items.push({
        seq,
        sumber: 'BATAL',
        nomor: row.full_number || '',
        tanggal,
        tanggalMulai,
        tanggalSelesai,
        keterangan: alasan ? `Dibatalkan: ${alasan}` : 'Dibatalkan.',
        alasan,
        diBawahCounter: false
      });
    }
  }

  return { maks, items };
};

export const cariNomorKosong = async ({ menu = MENU_NOMOR.SURAT_KELUAR, tahun } = {}) => {
  const menuFinal = normalisasiMenu(menu);
  const tahunNum = Number(tahun) || tahunJakarta();
  const rows = (
    await query(
      `SELECT id, seq, status, letter_date, voided_at, void_reason, full_number, tahun
         FROM letter_numbers WHERE menu = ? AND tahun = ? ORDER BY seq ASC`,
      [menuFinal, tahunNum]
    )
  ).map(petaNomor);

  const counterRows = await query(
    'SELECT last_seq FROM letter_counters WHERE tahun = ? AND scope_key = ?',
    [tahunNum, menuFinal]
  );
  const lastSeq = counterRows.length ? Number(counterRows[0].last_seq) : 0;
  const { items } = hitungNomorKosong(rows, lastSeq);

  return { tahun: tahunNum, menu: menuFinal, counter: lastSeq, items };
};
