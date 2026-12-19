import { api } from '../../api/client.js';
import { badge, copyToClipboard, showToast } from '../../components/ui.js';
import { bukaModal } from './shared.js';

const body = document.querySelector('#cron-keys-body');
const form = document.querySelector('#cron-form');
const namaKunci = document.querySelector('#cron-nama');
const wadahJob = document.querySelector('#cron-jobs');
const fieldKey = document.querySelector('#cron-key-value');
const tombolCopy = document.querySelector('#cron-copy');

let daftarJob = [];

const fmtTanggal = (nilai) => {
  if (!nilai) return '—';
  const tanggal = new Date(String(nilai).replace(' ', 'T'));
  if (Number.isNaN(tanggal.getTime())) return String(nilai);
  const waktu = tanggal.toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' });
  return `${tanggal.toLocaleDateString('id-ID', { day: '2-digit', month: 'short', year: 'numeric' })} ${waktu}`;
};

const selKosong = (teks) => {
  const baris = document.createElement('tr');
  const sel = document.createElement('td');
  sel.colSpan = 6;
  sel.className = 'muted';
  sel.style.textAlign = 'center';
  sel.textContent = teks;
  baris.append(sel);
  body.replaceChildren(baris);
};

const cekIzin = () =>
  Array.from(wadahJob.querySelectorAll('input[type="checkbox"]:checked')).map((input) => input.value);

const renderKunci = (kunci) => {
  body.replaceChildren();
  if (!kunci || !kunci.length) {
    selKosong('Belum ada kunci API cron.');
    return;
  }
  for (const item of kunci) {
    const baris = document.createElement('tr');
    const nama = document.createElement('td');
    nama.textContent = item.name || '—';
    const job = document.createElement('td');
    job.textContent = (item.allowedJobs || []).join(', ') || '—';
    const dibuat = document.createElement('td');
    dibuat.textContent = fmtTanggal(item.createdAt);
    const terakhir = document.createElement('td');
    terakhir.textContent = fmtTanggal(item.lastUsedAt);
    const status = document.createElement('td');
    status.append(badge(item.revokedAt ? 'Dicabut' : 'Aktif', item.revokedAt ? 'muted' : 'success'));
    const aksi = document.createElement('td');
    const tombol = document.createElement('button');
    tombol.className = 'button secondary small';
    tombol.type = 'button';
    tombol.textContent = 'Cabut';
    tombol.addEventListener('click', () => cabut(item.id));
    aksi.append(tombol);
    baris.append(nama, job, dibuat, terakhir, status, aksi);
    body.append(baris);
  }
};

const muat = async () => {
  selKosong('Memuat kunci API cron...');
  try {
    const [daftarJobs, daftarKunci] = await Promise.all([
      api.get('/cron/admin/jobs', { tanpaLogoutSesi: true }),
      api.get('/cron/keys', { tanpaLogoutSesi: true })
    ]);
    daftarJob = daftarJobs || [];
    wadahJob.replaceChildren();
    for (const job of daftarJob) {
      const opsi = document.createElement('span');
      opsi.className = 'check-option';
      const input = document.createElement('input');
      input.type = 'checkbox';
      input.name = 'allowedJobs';
      input.value = job.job_name;
      input.id = `cron-job-${job.job_name}`;
      if (job.job_name === 'backup_sql') input.checked = true;
      opsi.append(input, document.createTextNode(` ${job.job_name.replace(/_/g, ' ')}`));
      wadahJob.append(opsi);
    }
    renderKunci(daftarKunci || []);
  } catch (error) {
    showToast(error.message || 'Gagal memuat data cron.', 'error');
    selKosong('Gagal memuat kunci API cron.');
  }
};

const buat = async (event) => {
  event.preventDefault();
  const nama = namaKunci.value.trim();
  const izin = cekIzin();
  if (!nama) {
    showToast('Nama kunci wajib diisi.', 'error');
    return;
  }
  if (!izin.length) {
    showToast('Pilih minimal satu job.', 'error');
    return;
  }
  try {
    const hasil = await api.post('/cron/keys', { name: nama, allowedJobs: izin }, { tanpaLogoutSesi: true });
    const key = hasil?.key;
    if (key) {
      fieldKey.value = key;
      bukaModal('cron-key-modal');
    }
    showToast('Kunci API cron dibuat.');
    namaKunci.value = '';
    await muat();
  } catch (error) {
    showToast(error.message || 'Gagal membuat kunci API cron.', 'error');
  }
};

const cabut = async (id) => {
  try {
    await api.hapus(`/cron/keys/${encodeURIComponent(id)}`, { tanpaLogoutSesi: true });
    showToast('Kunci API cron dicabut.');
    await muat();
  } catch (error) {
    showToast(error.message || 'Gagal mencabut kunci API cron.', 'error');
  }
};

const salin = async () => {
  const teks = fieldKey.value.trim();
  if (!teks) return;
  await copyToClipboard(teks);
};

const inisialisasi = async () => {
  form?.addEventListener('submit', buat);
  tombolCopy?.addEventListener('click', salin);
  await muat();
};

export const initCronKey = inisialisasi;
