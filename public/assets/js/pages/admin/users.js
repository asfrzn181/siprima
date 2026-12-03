import {
  buatPengguna,
  daftarPengguna,
  resetTotpPengguna,
  ubahPengguna
} from '../../api/admin.api.js';
import { daftarBidang } from '../../api/master.api.js';
import { badge, showToast } from '../../components/ui.js';
import { bukaModal, pesanBaris, renderPager, selTeks, tutupModal } from './shared.js';

const body = document.querySelector('#users-body');
const pager = document.querySelector('#users-pager');
const form = document.querySelector('#user-form');
const error = document.querySelector('#user-error');
const bidangSelect = form.elements.bidang;
const LABEL_PERAN = {
  admin: 'Admin',
  operator: 'Operator/Staf',
  pimpinan: 'Pimpinan/Viewer',
  bidang: 'Bidang'
};

let halaman = 1;

const isiBidang = (daftar, terpilih = '') => {
  bidangSelect.replaceChildren(new Option('Pilih bidang', ''));
  daftar
    .filter((item) => item.aktif !== false && item.kode)
    .forEach((item) => {
      const opsi = new Option(`${item.nama} (${item.kode})`, item.kode);
      opsi.selected = item.kode === terpilih;
      bidangSelect.append(opsi);
    });
};

const aturBidang = () => {
  const perlu = form.elements.role.value === 'bidang';
  bidangSelect.disabled = !perlu;
  if (!perlu) bidangSelect.value = '';
};

const buka = (item, daftarBidangAktif) => {
  error.hidden = true;
  form.reset();
  isiBidang(daftarBidangAktif, item?.bidang || '');
  document.querySelector('#user-modal-title').textContent = item ? 'Edit pengguna' : 'Tambah pengguna';
  form.elements.id.value = item?.id || '';
  form.elements.email.value = item?.email || '';
  form.elements.email.disabled = Boolean(item);
  form.elements.password.closest('label').hidden = Boolean(item);
  form.elements.password.required = !item;
  form.elements.password.value = '';
  form.elements.nama.value = item?.nama || '';
  form.elements.role.value = item?.role || 'bidang';
  form.elements.aktif.checked = item?.aktif !== false;
  aturBidang();
  bukaModal('user-modal');
};

export const muatPengguna = async (daftarBidangAktif) => {
  pesanBaris(body, 8, 'Memuat…');
  try {
    const hasil = await daftarPengguna(halaman);
    body.replaceChildren();
    if (!hasil.items.length) pesanBaris(body, 8, 'Belum ada pengguna.');
    const mulai = (halaman - 1) * (hasil.pagination.limit || 10);
    hasil.items.forEach((item, index) => {
      const baris = document.createElement('tr');
      const status = document.createElement('td');
      status.append(badge(item.aktif ? 'Aktif' : 'Nonaktif', item.aktif ? 'success' : 'muted'));
      const totp = document.createElement('td');
      if (item.totpEnabled) {
        totp.append(badge('Aktif', 'success'));
      } else if (item.totpResetRequired) {
        totp.append(badge('Wajib daftar ulang', 'warning'));
      } else {
        totp.append(badge('Nonaktif', 'muted'));
      }
      const aksi = document.createElement('td');
      const edit = document.createElement('button');
      edit.className = 'button small secondary';
      edit.type = 'button';
      edit.textContent = 'Edit';
      edit.addEventListener('click', () => buka(item, daftarBidangAktif));
      aksi.append(edit);
      if (item.totpEnabled || item.totpResetRequired) {
        const reset = document.createElement('button');
        reset.className = 'button small secondary';
        reset.type = 'button';
        reset.textContent = 'Reset 2FA';
        reset.addEventListener('click', async () => {
          if (
            !window.confirm(
              `Reset 2FA untuk ${item.nama}? Pengguna wajib mendaftar ulang saat login berikutnya.`
            )
          ) {
            return;
          }
          reset.disabled = true;
          try {
            await resetTotpPengguna(item.id);
            showToast('2FA pengguna direset. Pengguna wajib mendaftar ulang.');
            await muatPengguna(daftarBidangAktif);
          } catch (galat) {
            showToast(galat.message || 'Gagal mereset 2FA.', 'error');
          } finally {
            reset.disabled = false;
          }
        });
        aksi.append(reset);
      }
      baris.append(
        selTeks(String(mulai + index + 1)),
        selTeks(item.nama),
        selTeks(item.email),
        selTeks(LABEL_PERAN[item.role] || item.role),
        selTeks(item.bidang),
        status,
        totp,
        aksi
      );
      body.append(baris);
    });
    renderPager(pager, hasil.pagination, (halamanBaru) => {
      halaman = halamanBaru;
      muatPengguna(daftarBidangAktif);
    });
  } catch (galat) {
    pesanBaris(body, 8, galat.message || 'Gagal memuat pengguna.');
  }
};

export const initUsers = async () => {
  let daftar = [];
  try {
    daftar = await daftarBidang(true);
  } catch {
    daftar = [];
  }

  document.querySelector('#new-user').addEventListener('click', () => buka(null, daftar));
  form.elements.role.addEventListener('change', aturBidang);

  document.querySelector('#toggle-password').addEventListener('click', () => {
    const tampil = form.elements.password.type === 'text';
    form.elements.password.type = tampil ? 'password' : 'text';
    document.querySelector('#toggle-password').textContent = tampil ? 'Tampilkan' : 'Sembunyikan';
  });

  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    error.hidden = true;
    const id = form.elements.id.value;
    const data = {
      nama: form.elements.nama.value.trim(),
      role: form.elements.role.value,
      bidang: form.elements.role.value === 'bidang' ? form.elements.bidang.value : '',
      aktif: form.elements.aktif.checked
    };
    if (data.role === 'bidang' && !data.bidang) {
      error.textContent = 'Kode bidang wajib diisi untuk peran bidang.';
      error.hidden = false;
      return;
    }
    try {
      if (id) {
        await ubahPengguna(id, data);
      } else {
        await buatPengguna({
          ...data,
          email: form.elements.email.value.trim(),
          password: form.elements.password.value
        });
      }
      tutupModal('user-modal');
      if (!id) halaman = 1;
      await muatPengguna(daftar);
      showToast(id ? 'Profil pengguna diperbarui.' : 'Akun pengguna dibuat.');
    } catch (galat) {
      error.textContent = galat.message || 'Pengguna gagal disimpan.';
      error.hidden = false;
    }
  });

  await muatPengguna(daftar);
};
