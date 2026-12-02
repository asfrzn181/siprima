import { AKSI_AUDIT, PAGINATION, PERAN, SIFAT, STATUS_KELUAR } from '../constants/index.js';
import { catatAudit } from '../repositories/audit.repository.js';
import {
  cariSuratKeluar,
  daftarSuratKeluar,
  tandaiDibatalkan,
  ubahSuratKeluar
} from '../repositories/suratKeluar.repository.js';
import { AppError, galatAkses, galatTidakDitemukan } from '../utils/AppError.js';
import {
  adalahAdmin,
  adalahBidang,
  adalahOperator,
  adalahPengelola,
  bolehAksesBidang,
  bolehBacaSurat,
  bolehBuatSuratKeluar,
  bolehUbahSuratKeluar,
  lingkupData
} from '../utils/akses.js';
import { potongHalaman } from '../utils/pagination.js';
import { tokenPencarian } from '../utils/pencarian.js';
import { serialisasi } from '../utils/serialisasi.js';
import { tanggalInput } from '../utils/tanggal.js';
import {
  batalkanNomor,
  koreksi as koreksiNomor,
  pakaiUlang,
  perbaruiMetadata,
  terbitkanSuratKeluar
} from './numbering.service.js';

const modeUntuk = (profil, sifat) => {
  const semua = [SIFAT.BIASA, SIFAT.TERBATAS, SIFAT.RAHASIA, SIFAT.SANGAT_RAHASIA];
  if (profil.role !== PERAN.BIDANG) return sifat === 'semua' ? ['semua'] : [sifat];
  if (semua.includes(sifat)) return [sifat];
  return semua;
};

const whereMode = (profil, mode, filter = {}) => {
  const daftar = [];
  const lingkup = lingkupData(profil);
  if (filter.status && filter.status !== 'semua') daftar.push(['status', '==', filter.status]);
  if (mode !== 'semua' && mode !== SIFAT.BIASA && mode !== SIFAT.TERBATAS) {
    daftar.push(['sifat', '==', mode]);
    if (adalahBidang(profil) && profil.bidang) {
      daftar.push(['aksesBidang', 'array-contains', profil.bidang]);
    }
  } else if (mode !== 'semua') {
    daftar.push(['sifat', '==', mode]);
  }
  if (!lingkup.semua) {
    if (!lingkup.bidang) return [['status', '==', '__TANPA_BIDANG__']];
    daftar.push(['bidangPembuat', '==', lingkup.bidang]);
  } else if (filter.bidang && filter.bidang !== 'semua') {
    daftar.push(['bidangPembuat', '==', filter.bidang]);
  }
  if (filter.tglMulai) daftar.push(['tglSurat', '>=', filter.tglMulai]);
  if (filter.tglSelesai) daftar.push(['tglSurat', '<=', filter.tglSelesai]);
  return daftar;
};

const waktu = (nilai) => {
  if (nilai instanceof Date) return nilai.getTime();
  const hasil = Date.parse(nilai);
  return Number.isNaN(hasil) ? 0 : hasil;
};

const bandingTanggal = (a, b) =>
  // Tanggal dokumen berupa string YYYY-MM-DD; perbandingan leksikografis
  // setara dengan urutan kronologis dan bebas zona waktu.
  String(a.tglSurat || '').localeCompare(String(b.tglSurat || ''));

const seqAngka = (item) => {
  const angka = Number(item.seq);
  return Number.isFinite(angka) && angka > 0 ? angka : null;
};

const urutkan = (items, urut = 'tanggal_desc') => {
  const salinan = [...items];
  const tanggalNaik = urut === 'tanggal_asc';
  salinan.sort((a, b) => {
    if (urut === 'nomor_asc' || urut === 'nomor_desc') {
      const na = seqAngka(a);
      const nb = seqAngka(b);
      // Nomor tanpa seq selalu diletakkan di akhir, apa pun arah urutnya.
      if (na === null && nb === null) {
        // lanjut ke pembanding tanggal
      } else if (na === null) {
        return 1;
      } else if (nb === null) {
        return -1;
      } else if (na !== nb) {
        return urut === 'nomor_asc' ? na - nb : nb - na;
      }
    }
    const tanggal = bandingTanggal(a, b);
    if (tanggal) return tanggalNaik ? tanggal : -tanggal;
    const bedaWaktu = waktu(a.dibuatPada) - waktu(b.dibuatPada);
    if (bedaWaktu) return tanggalNaik ? bedaWaktu : -bedaWaktu;
    return String(a.id).localeCompare(String(b.id));
  });
  return salinan;
};

const MEDAN_CARI = ['noSurat', 'hal', 'tujuan', 'isiRingkas'];

const opsiUrut = (urut = 'tanggal_desc') => {
  switch (urut) {
    case 'tanggal_asc':
      return { field: 'tglSurat', arah: 'asc' };
    case 'nomor_asc':
      return { field: 'seq', arah: 'asc' };
    case 'nomor_desc':
      return { field: 'seq', arah: 'desc' };
    default:
      return { field: 'tglSurat', arah: 'desc' };
  }
};

// Setiap kata kunci menjadi kondisi contains-any, sehingga kata di tengah
// perihal/isi ringkas tetap ditemukan dan pencarian tidak dibatasi awalan.
const whereCari = (profil, mode, filter) => {
  const daftar = whereMode(profil, mode, filter);
  tokenPencarian(filter.search).forEach((kata) => {
    daftar.push([MEDAN_CARI, 'contains-any', kata]);
  });
  return daftar;
};

const muatSemua = async (profil, filter) => {
  const { field, arah } = opsiUrut(filter.urut);
  const hasil = await Promise.all(
    modeUntuk(profil, filter.sifat).map((mode) =>
      daftarSuratKeluar({
        where: filter.search ? whereCari(profil, mode, filter) : whereMode(profil, mode, filter),
        field,
        arah,
        limit: PAGINATION.MAX_SCAN
      })
    )
  );
  const unik = new Map(hasil.flat().map((item) => [item.id, item]));
  return [...unik.values()];
};

export const daftarKeluar = async (profil, filter) => {
  const semua = urutkan(await muatSemua(profil, filter), filter.urut);
  const { items, pagination } = potongHalaman(semua, { page: filter.page, limit: filter.limit });
  return { items: items.map((item) => serialisasi(item)), pagination };
};

export const ambilKeluar = async (id, profil) => {
  const surat = await cariSuratKeluar(id);
  if (!surat || !bolehBacaSurat(profil, surat) || !bolehAksesBidang(profil, surat.bidangPembuat)) {
    throw galatTidakDitemukan('Surat tidak ditemukan atau Anda tidak berhak membacanya.');
  }
  return serialisasi(surat);
};

const tentukanBidang = (payload, profil) => {
  if (profil.role === PERAN.BIDANG) {
    if (!profil.bidang) throw new AppError(400, 'BIDANG_KOSONG', 'Akun belum memiliki kode bidang.');
    return profil.bidang;
  }
  const kode = String(payload.bidangPembuat || profil.bidang || '').trim();
  if (!kode) throw new AppError(400, 'BIDANG_KOSONG', 'Bidang pembuat wajib dipilih.');
  return kode;
};

export const tambahKeluar = async (payload, profil) => {
  if (!bolehBuatSuratKeluar(profil)) throw galatAkses();
  const bidang = tentukanBidang(payload, profil);
  // Nomor final ditentukan di dalam transaksi Simpan, bukan dari pratinjau
  // atau nilai yang dikirim klien.
  const surat = await terbitkanSuratKeluar({
    jenisId: payload.jenisId,
    bidangKode: bidang,
    tanggal: payload.tglSurat,
    payload: { ...payload, bidangPembuat: bidang },
    profil
  });
  await catatAudit({
    uid: profil.uid,
    nama: profil.nama,
    aksi: AKSI_AUDIT.TAMBAH_SURAT_KELUAR,
    koleksi: 'suratKeluar',
    docId: surat.id,
    sesudah: surat
  });
  return serialisasi(surat);
};

export const ubahKeluar = async (id, perubahan, profil) => {
  const lama = await cariSuratKeluar(id);
  if (!lama) throw galatTidakDitemukan('Surat keluar tidak ditemukan.');
  if (!bolehUbahSuratKeluar(profil, lama)) {
    throw galatAkses('Anda tidak berhak mengubah surat ini.');
  }
  if (lama.status === STATUS_KELUAR.DIBATALKAN) {
    throw new AppError(409, 'SURAT_DIBATALKAN', 'Surat yang dibatalkan tidak dapat diubah.');
  }

  const bolehField = adalahAdmin(profil)
    ? perubahan
    : Object.fromEntries(
        Object.entries(perubahan).filter(([kunci]) =>
          ['tujuan', 'hal', 'isiRingkas', 'tglSurat', 'fileId', 'fileUrl'].includes(kunci)
        )
      );

  let nomorBaru = null;
  if (
    lama.letterNumberId &&
    ((bolehField.hal !== null && bolehField.hal !== undefined) ||
      (bolehField.tujuan !== null && bolehField.tujuan !== undefined) ||
      (bolehField.tglSurat !== null && bolehField.tglSurat !== undefined) ||
      (bolehField.sifat !== null && bolehField.sifat !== undefined))
  ) {
    const metadata = await perbaruiMetadata({
      surat: lama,
      changes: {
        ...(bolehField.hal === null || bolehField.hal === undefined ? {} : { perihal: bolehField.hal }),
        ...(bolehField.tujuan === null || bolehField.tujuan === undefined
          ? {}
          : { tujuan: bolehField.tujuan }),
        ...(bolehField.tglSurat === null || bolehField.tglSurat === undefined
          ? {}
          : { letter_date: bolehField.tglSurat }),
        ...(bolehField.sifat === null || bolehField.sifat === undefined
          ? {}
          : { sifat: bolehField.sifat })
      },
      profil
    });
    nomorBaru = metadata?.full_number || null;
  }

  const sisa = { ...bolehField };
  delete sisa.hal;
  delete sisa.tujuan;
  delete sisa.tglSurat;
  delete sisa.letterNumberId;
  if (Object.keys(sisa).length) await ubahSuratKeluar(id, sisa);

  const sesudah = { ...lama, ...bolehField, ...(nomorBaru ? { noSurat: nomorBaru } : {}) };
  await catatAudit({
    uid: profil.uid,
    nama: profil.nama,
    aksi: AKSI_AUDIT.UBAH_SURAT_KELUAR,
    koleksi: 'suratKeluar',
    docId: id,
    sebelum: lama,
    sesudah
  });
  return serialisasi(sesudah);
};

export const batalkanKeluar = async (id, alasan, profil) => {
  if (!adalahPengelola(profil) && !adalahOperator(profil)) throw galatAkses('Pembatalan hanya untuk admin, pimpinan, atau operator.');
  const lama = await cariSuratKeluar(id);
  if (!lama) throw galatTidakDitemukan('Surat keluar tidak ditemukan.');
  if (lama.status === STATUS_KELUAR.DIBATALKAN) {
    throw new AppError(409, 'SURAT_DIBATALKAN', 'Surat sudah dibatalkan.');
  }
  if (lama.letterNumberId) {
    await batalkanNomor({ letterNumberId: lama.letterNumberId, alasan, profil, suratId: id });
  } else {
    await tandaiDibatalkan(id, alasan);
  }
  await catatAudit({
    uid: profil.uid,
    nama: profil.nama,
    aksi: AKSI_AUDIT.BATAL_SURAT_KELUAR,
    koleksi: 'suratKeluar',
    docId: id,
    sebelum: lama,
    sesudah: { ...lama, status: STATUS_KELUAR.DIBATALKAN, alasanBatal: alasan }
  });
  return { id, status: STATUS_KELUAR.DIBATALKAN };
};

export const koreksiKeluar = async ({ id, payload, reason, profil }) => {
  if (!adalahPengelola(profil)) throw galatAkses();
  const hasil = await koreksiNomor({ suratId: id, payload, reason, profil });
  await catatAudit({
    uid: profil.uid,
    nama: profil.nama,
    aksi: AKSI_AUDIT.KOREKSI_SURAT_KELUAR,
    koleksi: 'suratKeluar',
    docId: id,
    sesudah: hasil
  });
  return serialisasi(hasil);
};

export const pakaiUlangNomor = async ({ id, payload, profil }) => {
  const hasil = await pakaiUlang({ suratId: id, payload, profil });
  await catatAudit({
    uid: profil.uid,
    nama: profil.nama,
    aksi: 'gunakan ulang nomor surat keluar',
    koleksi: 'suratKeluar',
    docId: hasil.id,
    sesudah: hasil
  });
  return serialisasi(hasil);
};

export const berkasKeluar = async (id, profil) => {
  const surat = await cariSuratKeluar(id);
  if (
    !surat ||
    !bolehBacaSurat(profil, surat) ||
    !bolehAksesBidang(profil, surat.bidangPembuat)
  ) {
    throw galatTidakDitemukan('Surat tidak ditemukan atau Anda tidak berhak membacanya.');
  }
  if (!surat.fileId && !surat.fileUrl) throw galatTidakDitemukan('Scan surat belum tersedia.');
  return {
    fileId: surat.fileId,
    fileUrl: surat.fileUrl || '',
    namaUnduhan: `scan-keluar-${String(surat.noSurat || id).replace(/[^\w.-]+/g, '_')}-${tanggalInput(surat.tglSurat)}`
  };
};

export const eksporKeluar = async (profil, filter) => {
  const hasil = await daftarKeluar(profil, { ...filter, page: 1, limit: PAGINATION.MAX_EXPORT });
  return hasil.items;
};
