import { login, ssoStatus, verifyRecovery, verifyTotp } from '../api/client.js';

const loginForm = document.querySelector('#login-form');
const otpForm = document.querySelector('#otp-form');
const panel = [loginForm, otpForm];

const loginError = document.querySelector('#login-error');
const otpError = document.querySelector('#otp-error');
const ssoError = document.querySelector('#sso-error');
const ssoArea = document.querySelector('#sso-area');
const ssoLink = document.querySelector('#sso-login');
const otpToggle = document.querySelector('#otp-recovery-toggle');
const otpBack = document.querySelector('#otp-back');

const PESAN_SSO = {
  sso_peran:
    'Akun SSO Anda belum memiliki peran SiPrima. Minta admin SSO menetapkan peran admin, operator, pimpinan, atau bidang.',
  sso_bidang:
    'Bidang akun SSO Anda belum terdaftar atau tidak aktif di SiPrima. Minta admin menambahkan bidang tersebut di Master Bidang SiPrima.',
  sso_akun: 'Akun SSO belum dapat ditautkan ke akun SiPrima. Hubungi admin SiPrima.',
  sso_email: 'Akun SSO tidak memiliki email yang dapat ditautkan ke SiPrima.',
  sso_dibatalkan: 'Masuk dengan SSO dibatalkan.',
  sso_nonaktif:
    'Akun SiPrima atau integrasi SSO sedang tidak aktif. Gunakan login lokal atau hubungi admin.',
  sso_gagal: 'Masuk dengan SSO gagal. Silakan coba lagi atau gunakan login lokal.'
};

let challengeToken = '';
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
  sembunyikanError(loginError, otpError, ssoError);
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

otpToggle.addEventListener('click', () => aturModePemulihan(!modePemulihan));

otpBack.addEventListener('click', () => {
  challengeToken = '';
  loginForm.reset();
  otpForm.reset();
  aturModePemulihan(false);
  tampilkan(loginForm);
});

const halaman = new URL(window.location.href);
const kodeGalatSso = halaman.searchParams.get('sso_error');
if (kodeGalatSso) {
  tampilError(ssoError, PESAN_SSO[kodeGalatSso] || PESAN_SSO.sso_gagal);
  halaman.searchParams.delete('sso_error');
  window.history.replaceState(null, '', `${halaman.pathname}${halaman.search}${halaman.hash}`);
}

const jalurDasar = (() => {
  const jalur = new URL('.', document.baseURI).pathname;
  return jalur === '/' ? '' : jalur.replace(/\/+$/, '');
})();

ssoStatus()
  .then((status) => {
    if (!status?.enabled) return;
    if (ssoLink) ssoLink.href = `${jalurDasar}/api/auth/sso/login`;
    if (ssoArea) ssoArea.hidden = false;
  })
  .catch(() => {});
