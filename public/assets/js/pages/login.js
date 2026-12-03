import {
  confirmTotpEnrollment,
  login,
  startTotpEnrollment,
  verifyRecovery,
  verifyTotp
} from '../api/client.js';

const loginForm = document.querySelector('#login-form');
const otpForm = document.querySelector('#otp-form');
const enrollForm = document.querySelector('#enroll-form');
const recoveryPanel = document.querySelector('#recovery-panel');
const panel = [loginForm, otpForm, enrollForm, recoveryPanel];

const loginError = document.querySelector('#login-error');
const otpError = document.querySelector('#otp-error');
const enrollError = document.querySelector('#enroll-error');
const otpToggle = document.querySelector('#otp-recovery-toggle');
const otpBack = document.querySelector('#otp-back');

let challengeToken = '';
let profilSetelah = null;
let modePemulihan = false;

const tampilkan = (aktif) => {
  panel.forEach((item) => {
    item.hidden = item !== aktif;
  });
};

const tampilError = (elemen, pesan) => {
  elemen.textContent = pesan;
  elemen.hidden = false;
};

const sembunyikanError = (...daftar) => {
  daftar.forEach((elemen) => {
    elemen.hidden = true;
  });
};

const arahkan = (profile) => {
  window.location.href = profile.role === 'bidang' ? './surat-keluar.html' : './dashboard.html';
};

const aturModePemulihan = (aktif) => {
  modePemulihan = aktif;
  const input = otpForm.elements.code;
  input.value = '';
  input.maxLength = aktif ? 20 : 6;
  input.inputMode = aktif ? 'text' : 'numeric';
  input.autocomplete = aktif ? 'off' : 'one-time-code';
  otpForm.querySelector('label[for="otp-code"]').textContent = aktif
    ? 'Kode pemulihan'
    : 'Kode verifikasi';
  otpToggle.textContent = aktif ? 'Gunakan kode autentikator' : 'Gunakan kode pemulihan';
  otpError.hidden = true;
  input.focus();
};

const tampilkanKodePemulihan = (kode) => {
  const daftar = document.querySelector('#recovery-list');
  daftar.replaceChildren();
  (kode || []).forEach((item) => {
    const li = document.createElement('li');
    li.textContent = item;
    daftar.append(li);
  });
  tampilkan(recoveryPanel);
};

const mulaiEnrollment = async () => {
  try {
    const data = await startTotpEnrollment(challengeToken);
    document.querySelector('#enroll-qr').src = data.qrDataUrl;
    document.querySelector('#enroll-secret').value = data.secret;
    enrollForm.elements.code.value = '';
    enrollError.hidden = true;
    tampilkan(enrollForm);
    enrollForm.elements.code.focus();
  } catch (galat) {
    tampilError(loginError, galat.message || 'Pendaftaran autentikasi dua faktor gagal.');
    tampilkan(loginForm);
  }
};

const togglePassword = document.querySelector('#toggle-password');
const inputPassword = loginForm.elements.password;
if (togglePassword && inputPassword) {
  togglePassword.addEventListener('click', () => {
    const tampil = inputPassword.type === 'password';
    inputPassword.type = tampil ? 'text' : 'password';
    togglePassword.textContent = tampil ? 'Sembunyikan' : 'Tampilkan';
    togglePassword.setAttribute('aria-label', tampil ? 'Sembunyikan kata sandi' : 'Tampilkan kata sandi');
  });
}

loginForm.addEventListener('submit', async (event) => {
  event.preventDefault();
  sembunyikanError(loginError, otpError, enrollError);
  const email = loginForm.elements.email.value.trim();
  const password = loginForm.elements.password.value;
  if (!email || !password) {
    tampilError(loginError, 'Email dan kata sandi wajib diisi.');
    return;
  }

  const tombol = loginForm.querySelector('button[type="submit"]');
  tombol.disabled = true;
  tombol.textContent = 'Memeriksa…';
  try {
    const data = await login(email, password);
    if (data.totpRequired) {
      challengeToken = data.challengeToken;
      aturModePemulihan(false);
      tampilkan(otpForm);
      otpForm.elements.code.focus();
    } else if (data.enrollmentRequired) {
      challengeToken = data.challengeToken;
      await mulaiEnrollment();
    } else {
      arahkan(data.profile);
    }
  } catch (galat) {
    tampilError(loginError, galat.message || 'Gagal masuk.');
  } finally {
    tombol.disabled = false;
    tombol.textContent = 'Masuk';
  }
});

otpForm.addEventListener('submit', async (event) => {
  event.preventDefault();
  sembunyikanError(otpError);
  const kode = otpForm.elements.code.value.trim();
  if (!modePemulihan && !/^\d{6}$/.test(kode)) {
    tampilError(otpError, 'Masukkan 6 digit kode autentikasi.');
    return;
  }
  if (modePemulihan && kode.length < 8) {
    tampilError(otpError, 'Masukkan kode pemulihan yang valid.');
    return;
  }

  const tombol = otpForm.querySelector('button[type="submit"]');
  tombol.disabled = true;
  tombol.textContent = 'Memverifikasi…';
  try {
    const data = modePemulihan
      ? await verifyRecovery(challengeToken, kode)
      : await verifyTotp(challengeToken, kode);
    arahkan(data.profile);
  } catch (galat) {
    tampilError(otpError, galat.message || 'Verifikasi gagal.');
  } finally {
    tombol.disabled = false;
    tombol.textContent = 'Verifikasi';
  }
});

enrollForm.addEventListener('submit', async (event) => {
  event.preventDefault();
  sembunyikanError(enrollError);
  const kode = enrollForm.elements.code.value.trim();
  if (!/^\d{6}$/.test(kode)) {
    tampilError(enrollError, 'Masukkan 6 digit kode autentikasi.');
    return;
  }

  const tombol = enrollForm.querySelector('button[type="submit"]');
  tombol.disabled = true;
  tombol.textContent = 'Mengaktifkan…';
  try {
    const data = await confirmTotpEnrollment(challengeToken, kode);
    profilSetelah = data.profile;
    tampilkanKodePemulihan(data.recoveryCodes);
  } catch (galat) {
    tampilError(enrollError, galat.message || 'Kode salah atau sudah dipakai.');
  } finally {
    tombol.disabled = false;
    tombol.textContent = 'Aktifkan';
  }
});

otpToggle.addEventListener('click', () => aturModePemulihan(!modePemulihan));

otpBack.addEventListener('click', () => {
  challengeToken = '';
  loginForm.reset();
  otpForm.reset();
  aturModePemulihan(false);
  tampilkan(loginForm);
});

document.querySelector('#recovery-lanjut').addEventListener('click', () => {
  if (profilSetelah) arahkan(profilSetelah);
});
