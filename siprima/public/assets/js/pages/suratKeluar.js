import { punyaIzin, wajibMasuk } from '../api/client.js';
import { daftarBidang } from '../api/master.api.js';
import { daftarNomorKosong, daftarSuratKeluar, eksporSuratKeluar, kedaluwarsaNomor } from '../api/suratKeluar.api.js';
import { badge, renderShell, showToast } from '../components/ui.js';
import { pesanTabel } from '../utils/dom.js';
import { eksporExcel } from '../utils/excel.js';
import { formatStatusKind, formatTanggal, formatWaktu } from '../utils/format.js';
import { siapkanForm } from './suratKeluarForm.js';

const sesi = await wajibMasuk();
if (!punyaIzin(sesi.profile, 'surat_keluar.baca')) {
  window.location.replace('./dashboard.html');
  throw new Error('Akses surat keluar dibatasi.');
}
renderShell({ active: 'keluar', session: sesi });

const body = document.querySelector('#list-body');
const note = document.querySelector('#list-note');
const pageLabel = document.querySelector('#page-label');
const prev = document.querySelector('#prev');
const next = document.querySelector('#next');

let halaman = 1;
let totalHalaman = 1;
let filter = {
  search: '',
  sifat: 'semua',
  status: 'semua',
  bidang: 'semua',
  tglMulai: '',
  tglSelesai: '',
  urut: 'tanggal_desc'
};
let items = [];

let bidang = [];
const namaBidang = (kode) => bidang.find((item) => item.kode === kode)?.nama || kode || '—';
try {
  bidang = await daftarBidang(false);
} catch {
  bidang = [];
}

const semuaBidang = sesi.profile.aksesData === 'SEMUA';
const bidangWrap = document.querySelector('#bidang-filter-wrap');
const bidangSelect = document.querySelector('#filter-form').elements.bidang;
if (semuaBidang && bidangSelect) {
  bidang
    .filter((item) => item.aktif !== false && item.kode)
    .forEach((item) => bidangSelect.append(new Option(`${item.nama} (${item.kode})`, item.kode)));
  bidangWrap.hidden = false;
} else if (bidangWrap) {
  bidangWrap.hidden = true;
}

const formPanel = siapkanForm({
  sesi,
  bidang,
  onSaved: async () => {
    halaman = 1;
    await muat();
  }
});

if (!punyaIzin(sesi.profile, 'surat_keluar.tulis')) {
  document.querySelector('#new-button').hidden = true;
}
if (sesi.profile.role === 'bidang' && !bidang.some((item) => item.kode === sesi.profile.bidang)) {
  document.querySelector('#new-button').disabled = true;
}

const sel = (teks) => {
  const td = document.createElement('td');
  td.textContent = teks || '—';
  return td;
};

// ===== Modal Nomor kosong & nomor batal =====
const nomorPanel = document.querySelector('#nomor-panel');
const nomorForm = document.querySelector('#nomor-form');
const nomorBody = document.querySelector('#nomor-body');
const nomorNote = document.querySelector('#nomor-note');

const rentangTanggal = (mulai, selesai) => {
  const bawah = mulai ? formatTanggal(mulai) : null;
  const atas = selesai ? formatTanggal(selesai) : null;
  if (bawah && atas) return `${bawah} – ${atas}`;
  if (bawah) return `dari ${bawah}`;
  if (atas) return `sampai ${atas}`;
  return '—';
};

const renderNomorKosong = (items) => {
  if (!items.length) {
    pesanTabel(nomorBody, 6, 'Tidak ada nomor kosong atau nomor batal untuk tahun ini.');
    return;
  }
  nomorBody.replaceChildren(
    ...items.map((item) => {
      const baris = document.createElement('tr');
      const jenis = document.createElement('td');
      jenis.append(
        badge(item.sumber === 'BATAL' ? 'Batal' : 'Kosong', item.sumber === 'BATAL' ? 'danger' : 'muted')
      );
      const keterangan = item.diBawahCounter
        ? `${item.keterangan} Di bawah counter; perlu menyesuaikan Counter Nomor.`
        : item.keterangan;
      baris.append(
        sel(String(item.seq)),
        jenis,
        sel(item.nomor || '—'),
        sel(formatTanggal(item.tanggal)),
        sel(rentangTanggal(item.tanggalMulai, item.tanggalSelesai)),
        sel(keterangan)
      );
      return baris;
    })
  );
};

const muatNomorKosong = async () => {
  const tahun = nomorForm.elements.tahun.value || String(new Date().getFullYear());
  nomorNote.textContent = 'Memuat…';
  try {
    const hasil = await daftarNomorKosong({ menu: 'SURAT_KELUAR', tahun });
    const items = Array.isArray(hasil?.items) ? hasil.items : [];
    renderNomorKosong(items);
    nomorNote.textContent =
      `Tahun ${hasil.tahun ?? tahun} · ${items.length} nomor · Counter ${hasil.counter ?? 0}`;
  } catch (error) {
    pesanTabel(nomorBody, 6, error.message || 'Gagal memuat.');
    nomorNote.textContent = 'Gagal memuat data.';
  }
};

const tutupNomor = () => {
  nomorPanel.hidden = true;
};

document.querySelector('#cek-nomor').addEventListener('click', () => {
  nomorForm.elements.tahun.value = String(new Date().getFullYear());
  nomorPanel.hidden = false;
  nomorForm.elements.tahun.focus();
  muatNomorKosong();
});
document.querySelector('#tutup-nomor').addEventListener('click', tutupNomor);
nomorForm.addEventListener('submit', async (event) => {
  event.preventDefault();
  await muatNomorKosong();
});
nomorPanel.addEventListener('click', (event) => {
  if (event.target === nomorPanel) tutupNomor();
});
nomorPanel.addEventListener('keydown', (event) => {
  if (event.key === 'Escape') tutupNomor();
});

const render = () => {
  if (!items.length) {
    pesanTabel(body, 9, 'Tidak ada surat sesuai filter.');
    return;
  }
  body.replaceChildren(
    ...items.map((item) => {
      const baris = document.createElement('tr');
      const sifat = document.createElement('td');
      sifat.append(
        badge(item.sifat === 'sangat_rahasia' ? 'Sangat Rahasia' : item.sifat === 'rahasia' ? 'Rahasia' : item.sifat === 'terbatas' ? 'Terbatas' : 'Biasa', ['rahasia', 'sangat_rahasia'].includes(item.sifat) ? 'danger' : item.sifat === 'terbatas' ? 'warning' : 'muted')
      );
      const status = document.createElement('td');
      status.append(badge(item.status || 'Aktif', formatStatusKind(item.status)));
      const pembuat = document.createElement('td');
      const namaPembuat = document.createElement('span');
      namaPembuat.textContent = namaBidang(item.bidangPembuat);
      const waktuDibuat = document.createElement('small');
      waktuDibuat.className = 'cell-meta';
      waktuDibuat.textContent = item.dibuatPada ? formatWaktu(item.dibuatPada) : '';
      pembuat.append(namaPembuat, waktuDibuat);
      const aksi = document.createElement('td');
      const detail = document.createElement('button');
      detail.className = 'button small secondary';
      detail.type = 'button';
      detail.textContent = 'Detail';
      detail.addEventListener('click', async () => {
        try {
          await formPanel.buka(item);
        } catch (error) {
          showToast(error.message || 'Detail gagal dibuka.', 'error');
        }
      });
      aksi.append(detail);
      baris.append(
        sel(item.seq ? String(item.seq) : '—'),
        sel(item.noSurat),
        sel(formatTanggal(item.tglSurat)),
        sel(item.tujuan),
        sel(item.hal),
        pembuat,
        sifat,
        status,
        aksi
      );
      return baris;
    })
  );
};

const muat = async () => {
  note.textContent = 'Memuat…';
  try {
    const hasil = await daftarSuratKeluar({ ...filter, page: halaman });
    items = hasil.items;
    totalHalaman = hasil.pagination.totalPages;
    render();
    prev.disabled = halaman <= 1;
    next.disabled = halaman >= totalHalaman;
    pageLabel.textContent = `Halaman ${halaman} dari ${totalHalaman}`;
    note.textContent = `${hasil.pagination.total} surat ditemukan.`;
  } catch (error) {
    pesanTabel(body, 9, error.message || 'Gagal memuat.');
    note.textContent = 'Gagal memuat data.';
  }
};

document.querySelector('#filter-form').addEventListener('submit', async (event) => {
  event.preventDefault();
  const data = Object.fromEntries(new FormData(event.currentTarget));
  filter = {
    search: data.search.trim(),
    sifat: data.sifat,
    status: data.status,
    bidang: semuaBidang ? data.bidang : 'semua',
    tglMulai: data.tglMulai || '',
    tglSelesai: data.tglSelesai || '',
    urut: data.urut || 'tanggal_desc'
  };
  halaman = 1;
  await muat();
});

document.querySelector('#reset-filter').addEventListener('click', async () => {
  document.querySelector('#filter-form').reset();
  filter = {
    search: '',
    sifat: 'semua',
    status: 'semua',
    bidang: 'semua',
    tglMulai: '',
    tglSelesai: '',
    urut: 'tanggal_desc'
  };
  halaman = 1;
  await muat();
});

document.querySelector('#refresh').addEventListener('click', muat);
prev.addEventListener('click', async () => {
  if (halaman <= 1) return;
  halaman -= 1;
  await muat();
});
next.addEventListener('click', async () => {
  if (halaman >= totalHalaman) return;
  halaman += 1;
  await muat();
});

document.querySelector('#export').hidden = !punyaIzin(sesi.profile, 'surat_keluar.cetak');
document.querySelector('#export').addEventListener('click', async () => {
  try {
    const data = await eksporSuratKeluar(filter);
    const rows = data.map((item, index) => ({
      'No. Urut': item.seq || index + 1,
      'No. Surat': item.noSurat,
      'Tanggal Surat': formatTanggal(item.tglSurat),
      Tujuan: item.tujuan,
      Hal: item.hal,
      'Isi Ringkas': item.isiRingkas,
      'Bidang Pembuat': namaBidang(item.bidangPembuat),
      'Dibuat Pada': formatWaktu(item.dibuatPada),
      Sifat: item.sifat,
      Status: item.status
    }));
    await eksporExcel(rows, 'surat-keluar.xlsx', 'Surat Keluar');
  } catch (error) {
    showToast(error.message || 'Ekspor gagal.', 'error');
  }
});

try {
  await formPanel.muatMaster();
} catch {
  // Master nomor opsional untuk tampilan; kegagalan tidak boleh menghentikan tabel.
}
await muat();

if (punyaIzin(sesi.profile, 'nomor.verifikasi')) {
  kedaluwarsaNomor().catch(() => {});
}
