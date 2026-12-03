import {
  api,
  totpActivate,
  totpDisable,
  totpRecoveryCodes,
  totpSetup,
  totpStatus,
  wajibIzin
} from '../api/client.js';
import { renderShell, showToast } from '../components/ui.js';

const sesi = await wajibIzin('sandi.ubah');
renderShell({ active: 'ubah-sandi', session: sesi, title: 'Ganti Password' });

const form = document.querySelector('#sandi-form');
const error = document.querySelector('#sandi-error');
const simpan = document.querySelector('#sandi-save');

const tampil = (elemen, pesan) => {
  elemen.textContent = pesan;
  elemen.hidden = false;
};

form.addEventListener('submit', async (event) => {
  event.preventDefault();
  error.hidden = true;
  const sandiLama = form.elements.sandiLama.value;
  const sandiBaru = form.elements.sandiBaru.value;
  const sandiUlang = form.elements.sandiUlang.value;
  if (!sandiLama || !sandiBaru || !sandiUlang) return tampil(error, 'Semua kolom wajib diisi.');
  if (sandiBaru.length < 8) return tampil(error, 'Kata sandi baru minimal 8 karakter.');
  if (sandiBaru !== sandiUlang) return tampil(error, 'Ulangi kata sandi tidak sama.');

  simpan.disabled = true;
  try {
    await api.put('/auth/password', { sandiLama, sandiBaru });
    form.reset();
    showToast('Kata sandi berhasil diperbarui.');
  } catch (galat) {
    tampil(error, galat.message || 'Kata sandi gagal diperbarui.');
  } finally {
    simpan.disabled = false;
  }
});

const badge = document.querySelector('#totp-status-badge');
const statusText = document.querySelector('#totp-status-text');
const panelBelum = document.querySelector('#totp-belum');
const panelSetup = document.querySelector('#totp-setup');
const panelAktif = document.querySelector('#totp-aktif');
const panelPemulihan = document.querySelector('#totp-pemulihan');
const setupError = document.querySelector('#totp-setup-error');
const aksiError = document.querySelector('#totp-aksi-error');
const formAktifkan = document.querySelector('#totp-aktifkan-form');
const formNonaktif = document.querySelector('#totp-nonaktif-form');
const formRegen = document.querySelector('#totp-regen-form');

const panel = [panelBelum, panelSetup, panelAktif, panelPemulihan];
const tampilPanel = (aktif) => {
  panel.forEach((item) => {
    item.hidden = item !== aktif;
  });
};

const tampilKodePemulihan = (kode) => {
  const daftar = document.querySelector('#totp-pemulihan-list');
  daftar.replaceChildren();
  (kode || []).forEach((item) => {
    const li = document.createElement('li');
    li.textContent = item;
    daftar.append(li);
  });
  tampilPanel(panelPemulihan);
};

const muatStatus = async () => {
  try {
    const data = await totpStatus();
    if (!data.featureEnabled) {
      badge.textContent = 'Tidak aktif';
      badge.className = 'badge muted';
      statusText.textContent = 'Fitur autentikasi dua faktor dimatikan oleh administrator.';
      tampilPanel(null);
      return;
    }

    if (data.enabled) {
      badge.textContent = 'Aktif';
      badge.className = 'badge success';
      statusText.textContent = data.enforced
        ? '2FA wajib untuk akun Anda dan sudah aktif.'
        : 'Akun Anda dilindungi autentikasi dua faktor.';
      document.querySelector('#totp-sisa').textContent = String(data.recoveryCodesLeft ?? 0);
      // Saat kebijakan mewajibkan, jangan tampilkan opsi menonaktifkan.
      document.querySelector('#totp-nonaktif').hidden = Boolean(data.enforced);
      tampilPanel(panelAktif);
    } else {
      badge.textContent = 'Nonaktif';
      badge.className = 'badge warning';
      statusText.textContent = data.enforced
        ? '2FA wajib untuk akun Anda. Aktifkan sekarang.'
        : 'Aktifkan 2FA untuk lapisan keamanan tambahan.';
      tampilPanel(panelBelum);
    }
  } catch (galat) {
    badge.textContent = 'Tidak tersedia';
    badge.className = 'badge muted';
    statusText.textContent = galat.message || 'Status 2FA tidak dapat dimuat.';
    tampilPanel(null);
  }
};

document.querySelector('#totp-mulai').addEventListener('click', async () => {
  setupError.hidden = true;
  try {
    const data = await totpSetup();
    document.querySelector('#totp-qr').src = data.qrDataUrl;
    document.querySelector('#totp-secret').value = data.secret;
    formAktifkan.reset();
    tampilPanel(panelSetup);
    document.querySelector('#totp-kode').focus();
  } catch (galat) {
    showToast(galat.message || 'Gagal memulai pendaftaran 2FA.', 'error');
  }
});

formAktifkan.addEventListener('submit', async (event) => {
  event.preventDefault();
  setupError.hidden = true;
  const kode = document.querySelector('#totp-kode').value.trim();
  if (!/^\d{6}$/.test(kode)) return tampil(setupError, 'Masukkan 6 digit kode autentikasi.');

  const tombol = document.querySelector('#totp-aktifkan');
  tombol.disabled = true;
  try {
    const data = await totpActivate(kode);
    badge.textContent = 'Aktif';
    badge.className = 'badge success';
    statusText.textContent = 'Akun Anda dilindungi autentikasi dua faktor.';
    tampilKodePemulihan(data.recoveryCodes);
    showToast('2FA berhasil diaktifkan.');
  } catch (galat) {
    tampil(setupError, galat.message || 'Kode salah atau sudah dipakai.');
  } finally {
    tombol.disabled = false;
  }
});

document.querySelector('#totp-pemulihan-tutup').addEventListener('click', muatStatus);

document.querySelector('#totp-nonaktif').addEventListener('click', () => {
  formNonaktif.hidden = !formNonaktif.hidden;
  formRegen.hidden = true;
  aksiError.hidden = true;
});

document.querySelector('#totp-regen').addEventListener('click', () => {
  formRegen.hidden = !formRegen.hidden;
  formNonaktif.hidden = true;
  aksiError.hidden = true;
});

formNonaktif.addEventListener('submit', async (event) => {
  event.preventDefault();
  aksiError.hidden = true;
  const password = document.querySelector('#totp-nonaktif-sandi').value;
  const kode = document.querySelector('#totp-nonaktif-kode').value.trim();
  if (!password) return tampil(aksiError, 'Kata sandi wajib diisi.');
  if (!/^\d{6}$/.test(kode)) return tampil(aksiError, 'Masukkan 6 digit kode autentikasi.');

  try {
    await totpDisable(password, kode);
    formNonaktif.reset();
    formNonaktif.hidden = true;
    showToast('2FA dinonaktifkan.');
    await muatStatus();
  } catch (galat) {
    tampil(aksiError, galat.message || '2FA gagal dinonaktifkan.');
  }
});

formRegen.addEventListener('submit', async (event) => {
  event.preventDefault();
  aksiError.hidden = true;
  const password = document.querySelector('#totp-regen-sandi').value;
  if (!password) return tampil(aksiError, 'Kata sandi wajib diisi.');

  try {
    const data = await totpRecoveryCodes(password);
    formRegen.reset();
    formRegen.hidden = true;
    tampilKodePemulihan(data.recoveryCodes);
    showToast('Kode pemulihan baru dibuat.');
  } catch (galat) {
    tampil(aksiError, galat.message || 'Kode pemulihan gagal dibuat.');
  }
});

await muatStatus();
