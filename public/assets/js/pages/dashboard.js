import { wajibIzin } from '../api/client.js';
import { ringkasanDashboard } from '../api/admin.api.js';
import { renderShell, showToast } from '../components/ui.js';

const session = await wajibIzin('dashboard.baca');
renderShell({ active: 'dashboard', session, title: 'Dashboard' });
document.querySelector('#welcome').textContent =
  `Selamat datang, ${session.profile.nama || session.user.email}.`;

const grid = document.querySelector('#bidang-grid');
const refresh = document.querySelector('#refresh');
const panel = document.querySelector('#klasifikasi-panel');
const judul = document.querySelector('#klasifikasi-title');
const note = document.querySelector('#klasifikasi-note');
const daftar = document.querySelector('#klasifikasi-list');
const tutup = document.querySelector('#tutup-klasifikasi');

const pesanGrid = (teks) => {
  const paragraf = document.createElement('p');
  paragraf.className = 'muted';
  paragraf.textContent = teks;
  grid.replaceChildren(paragraf);
};

const urutKlasifikasi = (a, b) => b.jumlah - a.jumlah || a.nama.localeCompare(b.nama);

const bukaKlasifikasi = (bidang) => {
  const klasifikasi = klasifikasiBidang(bidang);
  judul.textContent = bidang.nama;
  note.textContent = `${bidang.total} surat keluar aktif · ${klasifikasi.length} jenis klasifikasi`;
  daftar.replaceChildren();

  if (!klasifikasi.length) {
    const kosong = document.createElement('p');
    kosong.className = 'muted';
    kosong.textContent = 'Belum ada surat keluar aktif untuk bidang ini.';
    daftar.append(kosong);
  } else {
    const maksimal = Math.max(...klasifikasi.map((item) => item.jumlah), 1);
    klasifikasi.forEach((item, index) => {
      const baris = document.createElement('div');
      baris.className = 'klasifikasi-row';

      const nomor = document.createElement('span');
      nomor.className = 'klasifikasi-rank';
      nomor.textContent = String(index + 1);

      const isi = document.createElement('div');
      isi.className = 'klasifikasi-isi';

      const label = document.createElement('div');
      label.className = 'klasifikasi-label';
      const nama = document.createElement('strong');
      nama.textContent = item.nama;
      label.append(nama);
      if (item.kode) {
        const kode = document.createElement('span');
        kode.className = 'klasifikasi-kode';
        kode.textContent = item.kode;
        label.append(kode);
      }

      const bar = document.createElement('div');
      bar.className = 'klasifikasi-bar';
      const isiBar = document.createElement('span');
      isiBar.style.width = `${Math.round((item.jumlah / maksimal) * 100)}%`;
      bar.append(isiBar);

      isi.append(label, bar);

      const jumlah = document.createElement('span');
      jumlah.className = 'klasifikasi-jumlah';
      jumlah.textContent = String(item.jumlah);

      baris.append(nomor, isi, jumlah);
      daftar.append(baris);
    });
  }

  panel.hidden = false;
  tutup.focus();
};

const tutupKlasifikasi = () => {
  panel.hidden = true;
};

const klasifikasiBidang = (bidang) =>
  (Array.isArray(bidang.klasifikasi) ? [...bidang.klasifikasi] : []).sort(urutKlasifikasi);

const buatKartu = (bidang) => {
  const klasifikasi = klasifikasiBidang(bidang);
  const kartu = document.createElement('button');
  kartu.type = 'button';
  kartu.className = 'stat-card bidang-card';
  kartu.setAttribute('aria-label', `Lihat klasifikasi surat ${bidang.nama}`);
  kartu.append(
    Object.assign(document.createElement('span'), {
      className: 'stat-label',
      textContent: bidang.nama
    }),
    Object.assign(document.createElement('strong'), { textContent: String(bidang.total) }),
    Object.assign(document.createElement('small'), { textContent: 'surat keluar aktif' })
  );

  const teratas = klasifikasi[0];
  const keterangan = document.createElement('small');
  keterangan.className = 'bidang-top';
  keterangan.textContent = teratas
    ? `Terbanyak: ${teratas.nama} (${teratas.jumlah})`
    : 'Belum ada klasifikasi';
  kartu.append(keterangan);

  kartu.append(
    Object.assign(document.createElement('span'), {
      className: 'bidang-hint',
      textContent: 'Lihat klasifikasi →'
    })
  );

  kartu.addEventListener('click', () => bukaKlasifikasi(bidang));
  return kartu;
};

const muat = async () => {
  refresh.disabled = true;
  pesanGrid('Memuat ringkasan bidang…');
  try {
    const stats = await ringkasanDashboard();
    document.querySelector('#masuk-hari-ini').textContent = stats.masukHariIni;
    document.querySelector('#keluar-hari-ini').textContent = stats.keluarHariIni;
    document.querySelector('#belum-diproses').textContent = stats.belumDiproses;
    document.querySelector('#masuk-bulan').textContent = `Bulan ini: ${stats.masukBulan} surat`;
    document.querySelector('#keluar-bulan').textContent = `Bulan ini: ${stats.keluarBulan} surat`;

    const bidangSurat = Array.isArray(stats.bidangSurat) ? stats.bidangSurat : null;
    if (!bidangSurat) {
      pesanGrid(
        'Server belum mengirim ringkasan per bidang. Unggah backend terbaru lalu restart aplikasi.'
      );
    } else if (!bidangSurat.length) {
      pesanGrid('Belum ada bidang aktif.');
    } else {
      grid.replaceChildren(...bidangSurat.map(buatKartu));
    }
  } catch (error) {
    showToast(error.message || 'Ringkasan gagal dimuat.', 'error');
    pesanGrid('Ringkasan gagal dimuat. Periksa koneksi lalu muat ulang.');
  } finally {
    refresh.disabled = false;
  }
};

tutup.addEventListener('click', tutupKlasifikasi);
panel.addEventListener('click', (event) => {
  if (event.target === panel) tutupKlasifikasi();
});
document.addEventListener('keydown', (event) => {
  if (event.key === 'Escape' && !panel.hidden) tutupKlasifikasi();
});

refresh.addEventListener('click', muat);
await muat();
