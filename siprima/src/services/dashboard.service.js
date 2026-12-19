import { STATUS_MASUK } from '../constants/index.js';
import { daftarBidang } from '../repositories/master.repository.js';
import { hitungSuratMasuk } from '../repositories/suratMasuk.repository.js';
import {
  hitungSuratKeluar,
  rekapKlasifikasiKeluar
} from '../repositories/suratKeluar.repository.js';
import { lingkupData } from '../utils/akses.js';
import { tanggalHariIniJakarta } from '../utils/tanggal.js';

const scopeMasuk = (profil) => {
  const lingkup = lingkupData(profil);
  if (lingkup.semua) return [];
  if (!lingkup.bidang) return [['status', '==', '__TANPA_BIDANG__']];
  return [['aksesBidang', 'array-contains', lingkup.bidang]];
};

const scopeKeluar = (profil) => {
  const lingkup = lingkupData(profil);
  if (lingkup.semua) return [];
  if (!lingkup.bidang) return [['status', '==', '__TANPA_BIDANG__']];
  return [['bidangPembuat', '==', lingkup.bidang]];
};

const awalHari = () => tanggalHariIniJakarta();

const awalBulan = () => `${tanggalHariIniJakarta().slice(0, 7)}-01`;

const urutKlasifikasi = (a, b) => b.jumlah - a.jumlah || a.nama.localeCompare(b.nama);

// Gabungkan daftar bidang aktif dengan rekap surat keluar. Bidang yang belum
// memiliki surat tetap tampil dengan angka 0 agar kartu dashboard konsisten.
const susunBidang = (profil, bidangAktif, rekap) => {
  const lingkup = lingkupData(profil);
  const tampil = lingkup.semua
    ? bidangAktif
    : bidangAktif.filter((bidang) => bidang.kode === lingkup.bidang);
  const peta = new Map(
    tampil.map((bidang) => [
      bidang.kode,
      { kode: bidang.kode, nama: bidang.nama, total: 0, klasifikasi: [] }
    ])
  );

  rekap.forEach((item) => {
    if (!lingkup.semua && item.bidang !== lingkup.bidang) return;
    if (!peta.has(item.bidang)) {
      peta.set(item.bidang, {
        kode: item.bidang,
        nama: item.bidang || 'Tanpa bidang',
        total: 0,
        klasifikasi: []
      });
    }
    const bidang = peta.get(item.bidang);
    bidang.total += item.jumlah;
    bidang.klasifikasi.push({
      jenisId: item.jenisId,
      kode: item.kode,
      nama: item.nama,
      golongan: item.golongan,
      jumlah: item.jumlah
    });
  });

  return [...peta.values()]
    .map((bidang) => ({
      ...bidang,
      klasifikasi: bidang.klasifikasi.sort(urutKlasifikasi)
    }))
    .sort((a, b) => b.total - a.total || a.nama.localeCompare(b.nama));
};

export const ringkasanDashboard = async (profil) => {
  const hariIni = awalHari();
  const bulanIni = awalBulan();
  const masuk = scopeMasuk(profil);
  const keluar = scopeKeluar(profil);

  const [
    masukHariIni,
    masukBulan,
    belumDiproses,
    keluarHariIni,
    keluarBulan,
    rekap,
    bidangAktif
  ] = await Promise.all([
    hitungSuratMasuk([...masuk, ['tglTerima', '>=', hariIni]]),
    hitungSuratMasuk([...masuk, ['tglTerima', '>=', bulanIni]]),
    hitungSuratMasuk([...masuk, ['status', '==', STATUS_MASUK.BARU]]),
    hitungSuratKeluar([...keluar, ['tglSurat', '>=', hariIni]]),
    hitungSuratKeluar([...keluar, ['tglSurat', '>=', bulanIni]]),
    rekapKlasifikasiKeluar({ where: keluar }),
    daftarBidang({ hanyaAktif: true })
  ]);

  return {
    masukHariIni,
    masukBulan,
    belumDiproses,
    keluarHariIni,
    keluarBulan,
    bidangSurat: susunBidang(profil, bidangAktif, rekap)
  };
};
