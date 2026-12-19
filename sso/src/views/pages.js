import { esc, renderLayout, urlSso } from './layout.js';
import { navigasiSso } from './nav.js';

export const inputTersembunyi = (data = {}) =>
  Object.entries(data)
    .filter(([, nilai]) => nilai !== undefined && nilai !== null)
    .map(([nama, nilai]) => `<input type="hidden" name="${esc(nama)}" value="${esc(nilai)}">`)
    .join('\n      ');

export const pesanAlert = (teks, jenis = 'galat') =>
  teks ? `<div class="alert ${jenis}" role="${jenis === 'galat' ? 'alert' : 'status'}">${esc(teks)}</div>` : '';

const kelompokSecret = (secret = '') =>
  String(secret)
    .replace(/\s+/g, '')
    .match(/.{1,4}/g)
    ?.join(' ') || '';

// ---------------------------------------------------------------------------
// Halaman galat umum (dipakai juga oleh renderError oidc-provider).
// ---------------------------------------------------------------------------
export const halamanGalat = ({ judul = 'Terjadi kesalahan', pesan = '', hrefKembali = '', labelKembali = 'Kembali' } = {}) =>
  renderLayout({
    judul,
    ukuran: 'sempit',
    isi: `
    <h1>${esc(judul)}</h1>
    ${pesan ? `<p class="sub">${esc(pesan)}</p>` : ''}
    ${hrefKembali ? `<div class="aksi-baris"><a class="btn" href="${esc(hrefKembali)}">${esc(labelKembali)}</a></div>` : ''}
    `
  });

// ---------------------------------------------------------------------------
// Login email + kata sandi.
// ---------------------------------------------------------------------------
export const halamanLogin = ({
  email = '',
  galat = '',
  csrf,
  next = '',
  aksi = urlSso('/login'),
  judul = 'Masuk ke akun SSO',
  subjudul = 'Gunakan akun yang sama untuk SiPrima dan aplikasi internal lainnya.',
  catatan = 'Lupa kata sandi atau butuh akun baru? Hubungi administrator SSO.'
} = {}) =>
  renderLayout({
    judul: 'Masuk',
    ukuran: 'sempit',
    isi: `
    <h1>${esc(judul)}</h1>
    <p class="sub">${esc(subjudul)}</p>
    ${pesanAlert(galat)}
    <form method="post" action="${esc(aksi)}" autocomplete="on" novalidate>
      ${inputTersembunyi({ _csrf: csrf, next })}
      <label for="email">Email</label>
      <input id="email" name="email" type="email" inputmode="email" autocomplete="username" maxlength="255" required autofocus value="${esc(email)}" placeholder="nama@asfrzn.web.id">
      <label for="password">Kata sandi</label>
      <input id="password" name="password" type="password" autocomplete="current-password" maxlength="200" required placeholder="Kata sandi Anda">
      <button type="submit" class="penuh">Masuk</button>
    </form>
    <p class="sub" style="margin-top:18px;margin-bottom:0">${esc(catatan)}</p>
    `
  });

// ---------------------------------------------------------------------------
// Verifikasi dua langkah (TOTP atau kode pemulihan).
// Dipakai oleh login mandiri maupun alur interaksi OIDC.
// ---------------------------------------------------------------------------
export const halamanOtp = ({
  csrf,
  token,
  email = '',
  galat = '',
  aksi,
  batalHref = '',
  batalLabel = 'Kembali',
  mode = 'totp',
  next = '',
  judul = 'Verifikasi dua langkah'
} = {}) =>
  renderLayout({
    judul,
    ukuran: 'sempit',
    isi: `
    <h1>${esc(judul)}</h1>
    <p class="sub">Masukkan 6 digit kode dari aplikasi autentikator untuk <strong>${esc(email || 'akun Anda')}</strong>.</p>
    ${pesanAlert(galat)}
    <form method="post" action="${esc(aksi)}" autocomplete="off">
      ${inputTersembunyi({ _csrf: csrf, _challenge: token, mode: 'totp', next })}
      <label for="code">Kode autentikator</label>
      <input id="code" name="code" type="text" inputmode="numeric" pattern="[0-9]{6}" maxlength="6" autocomplete="one-time-code" required${mode === 'totp' ? ' autofocus' : ''} placeholder="000000" style="letter-spacing:.28em;text-align:center;font-size:1.25rem">
      <button type="submit" class="penuh">Verifikasi</button>
    </form>
    <details class="recovery"${mode === 'recovery' ? ' open' : ''}>
      <summary>Tidak bisa memakai aplikasi autentikator?</summary>
      <form method="post" action="${esc(aksi)}" autocomplete="off">
        ${inputTersembunyi({ _csrf: csrf, _challenge: token, mode: 'recovery', next })}
        <label for="recovery-code">Kode pemulihan</label>
        <input id="recovery-code" name="code" type="text" autocomplete="off" autocapitalize="characters" spellcheck="false" maxlength="20" required placeholder="XXXX-XXXX">
        <button type="submit" class="penuh sekunder">Gunakan kode pemulihan</button>
      </form>
    </details>
    ${batalHref ? `<p class="sub" style="margin-top:16px;margin-bottom:0"><a class="tautan" href="${esc(batalHref)}">${esc(batalLabel)}</a></p>` : ''}
    `
  });

// ---------------------------------------------------------------------------
// Halaman pengaturan akun (2FA didaftarkan di sini, bukan saat login).
// ---------------------------------------------------------------------------
export const halamanAkun = ({
  user,
  peran = [],
  peranGlobal = null,
  bidang = [],
  aksesBidang = {},
  izin = [],
  admin = false,
  totpEnabled = false,
  recoveryTersisa = 0,
  csrf,
  pesan = '',
  galat = '',
  totpTersedia = true
} = {}) => {
  const daftarPeranGlobal = Array.isArray(peranGlobal)
    ? peranGlobal
    : Array.isArray(peran)
      ? peran
      : user?.role
        ? [{ slug: user.role, name: user.role }]
        : [];
  const daftarIzin = Array.isArray(izin) ? izin : [];
  const daftarBidang = Array.isArray(bidang) ? bidang : [];
  const petaRoleBidang = aksesBidang?.roles_bidang || {};
  const petaIzinBidang = aksesBidang?.permissions_bidang || {};
  const namaBidang = new Map(daftarBidang.map((item) => [item.kode, item.nama]));
  const badgePeranGlobal = daftarPeranGlobal
    .map((role) => `<span class="badge">${esc(role.name || role.slug)}</span>`)
    .join('');
  const badgePeranBidang = Object.entries(petaRoleBidang)
    .flatMap(([kode, daftar]) =>
      (daftar || []).map(
        (slug) =>
          `<span class="badge info" title="Khusus bidang ${esc(namaBidang.get(kode) || kode)}">${esc(
            slug
          )} @ ${esc(kode)}</span>`
      )
    )
    .join('');
  const semuaBadgePeran =
    badgePeranGlobal || badgePeranBidang
      ? `${badgePeranGlobal}${badgePeranBidang}`
      : '<span class="badge">user</span>';
  const badgeBidang = daftarBidang
    .map(
      (item) =>
        `<span class="badge ${Number(item.aktif) === 1 ? 'info' : 'nonaktif'}">${esc(
          item.nama || item.kode
        )} <span class="kode-slug">${esc(item.kode)}</span></span>`
    )
    .join('');
  const izinBidangHtml = Object.entries(petaIzinBidang)
    .map(
      ([kode, daftar]) => `
          <div style="margin-top:6px">
            <span class="sub">Khusus ${esc(namaBidang.get(kode) || kode)} (<span class="kode-slug">${esc(kode)}</span>):</span>
            <span class="daftar-badge" style="margin-top:3px">${(daftar || [])
              .map((slug) => `<span class="badge info">${esc(slug)}</span>`)
              .join('')}</span>
          </div>`
    )
    .join('');
  return renderLayout({
    judul: 'Akun saya',
    ukuran: 'lebar',
    nav: navigasiSso({ aktif: 'akun', izin: daftarIzin, admin }),
    isi: `
    <h1>Akun saya</h1>
    <p class="sub">Kelola profil, peran, bidang, dan keamanan akun SSO Anda.</p>
    ${pesanAlert(pesan, 'sukses')}
    ${pesanAlert(galat)}

    <div class="panel" style="margin-top:14px">
      <h2>Profil</h2>
      <div class="baris-info"><span>Nama</span><strong>${esc(user?.name || '-')}</strong></div>
      <div class="baris-info"><span>Email</span><strong>${esc(user?.email || '-')}</strong></div>
      <div class="baris-info">
        <span>Peran</span>
        <strong>
          <span class="daftar-badge">
            ${semuaBadgePeran}
          </span>
        </strong>
      </div>
      <div class="baris-info">
        <span>Bidang</span>
        <strong>
          ${
            badgeBidang
              ? `<span class="daftar-badge">${badgeBidang}</span>`
              : '<span class="sub">Belum terdaftar di bidang</span>'
          }
        </strong>
      </div>
      <div class="baris-info">
        <span>Izin efektif</span>
        <strong>
          ${
            daftarIzin.length || izinBidangHtml
              ? `${
                  daftarIzin.length
                    ? `<span class="daftar-badge">${daftarIzin
                        .map(
                          (item) =>
                            `<span class="badge info" title="${esc(item.name || '')}">${esc(item.slug)}</span>`
                        )
                        .join('')}</span>`
                    : '<span class="sub">Tidak ada izin global</span>'
                }${izinBidangHtml}`
              : '<span class="sub">Belum ada izin khusus</span>'
          }
        </strong>
      </div>
      <details class="recovery" style="margin-top:12px">
        <summary>Ubah nama profil</summary>
        <form method="post" action="${esc(urlSso('/account/profil'))}" autocomplete="off">
          ${inputTersembunyi({ _csrf: csrf })}
          <label for="profil-name">Nama</label>
          <input id="profil-name" name="name" type="text" maxlength="150" required value="${esc(user?.name || '')}">
          <div class="aksi-baris">
            <button type="submit" class="kecil">Simpan nama</button>
          </div>
        </form>
        <p class="sub" style="margin-top:8px;margin-bottom:0">Email hanya dapat diubah oleh administrator SSO.</p>
      </details>
    </div>

    <div class="panel">
      <h2>Kata sandi</h2>
      <p class="sub">Gunakan minimal 10 karakter. Setelah kata sandi diubah, sesi di perangkat lain akan dicabut.</p>
      <details class="recovery" style="margin-top:8px">
        <summary>Ubah kata sandi</summary>
        <form method="post" action="${esc(urlSso('/account/password'))}" autocomplete="off">
          ${inputTersembunyi({ _csrf: csrf })}
          <label for="sandi-lama">Kata sandi saat ini</label>
          <input id="sandi-lama" name="password_lama" type="password" autocomplete="current-password" maxlength="200" required>
          <label for="sandi-baru">Kata sandi baru</label>
          <input id="sandi-baru" name="password_baru" type="password" autocomplete="new-password" minlength="10" maxlength="200" required>
          <label for="sandi-ulang">Ulangi kata sandi baru</label>
          <input id="sandi-ulang" name="password_ulang" type="password" autocomplete="new-password" minlength="10" maxlength="200" required>
          <div class="aksi-baris">
            <button type="submit" class="kecil">Ubah kata sandi</button>
          </div>
        </form>
      </details>
    </div>

    <div class="panel">
      <h2>Autentikasi dua faktor (2FA)
        ${totpEnabled
          ? '<span class="badge aktif">Aktif</span>'
          : '<span class="badge nonaktif">Nonaktif</span>'}
      </h2>
      <p class="sub">
        ${totpEnabled
          ? `Login akan meminta kode 6 digit dari aplikasi autentikator. Sisa kode pemulihan: <strong>${esc(recoveryTersisa)}</strong>.`
          : 'Tambahkan lapisan keamanan: setelah aktif, login memerlukan kata sandi dan kode dari aplikasi autentikator.'}
      </p>
      ${Number(user?.totp_reset_required) === 1 ? '<div class="alert info">2FA Anda sebelumnya direset oleh administrator. Silakan daftarkan ulang autentikator.</div>' : ''}
      ${totpEnabled
        ? `
      <details class="recovery" style="margin-top:8px">
        <summary>Nonaktifkan 2FA</summary>
        <form method="post" action="${esc(urlSso('/account/totp/disable'))}" autocomplete="off">
          ${inputTersembunyi({ _csrf: csrf })}
          <label for="disable-password">Kata sandi saat ini</label>
          <input id="disable-password" name="password" type="password" autocomplete="current-password" maxlength="200" required>
          <label for="disable-code">Kode autentikator (6 digit)</label>
          <input id="disable-code" name="code" type="text" inputmode="numeric" pattern="[0-9]{6}" maxlength="6" autocomplete="one-time-code" required placeholder="000000">
          <div class="aksi-baris">
            <button type="submit" class="bahaya">Nonaktifkan 2FA</button>
          </div>
        </form>
      </details>`
        : totpTersedia
          ? `
      <form method="post" action="${esc(urlSso('/account/totp/setup'))}">
        ${inputTersembunyi({ _csrf: csrf })}
        <div class="aksi-baris">
          <button type="submit">Aktifkan 2FA</button>
        </div>
      </form>`
          : '<div class="alert info" style="margin:12px 0 0">Fitur 2FA sedang dinonaktifkan oleh administrator server.</div>'}
    </div>

    <div class="panel">
      <h2>Keluar</h2>
      <p class="sub">Akhiri sesi SSO di browser ini.</p>
      <form method="post" action="${esc(urlSso('/logout'))}">
        ${inputTersembunyi({ _csrf: csrf })}
        <button type="submit" class="sekunder">Keluar</button>
      </form>
    </div>
    `
  });
};

// ---------------------------------------------------------------------------
// Pendaftaran autentikator (QR + kunci manual) di halaman akun.
// ---------------------------------------------------------------------------
export const halamanEnroll = ({
  email = '',
  secret = '',
  otpauthUri = '',
  qrDataUrl = '',
  csrf,
  galat = ''
} = {}) =>
  renderLayout({
    judul: 'Aktifkan 2FA',
    ukuran: 'sempit',
    isi: `
    <h1>Aktifkan autentikasi dua faktor</h1>
    <p class="sub">Pindai kode QR berikut dengan aplikasi autentikator (Google Authenticator, Authy, Microsoft Authenticator, dsb.) untuk <strong>${esc(email || 'akun Anda')}</strong>.</p>
    ${pesanAlert(galat)}
    ${qrDataUrl ? `<div class="qr"><img src="${esc(qrDataUrl)}" alt="Kode QR autentikator" width="220" height="220"></div>` : ''}
    <p class="sub" style="margin-bottom:6px">Atau masukkan kunci berikut secara manual:</p>
    <div class="secret" aria-label="Kunci rahasia TOTP">${esc(kelompokSecret(secret))}</div>
    ${otpauthUri ? `<details class="recovery"><summary>Detail URI otpauth</summary><p class="sub" style="margin-top:8px;word-break:break-all">${esc(otpauthUri)}</p></details>` : ''}
    <form method="post" action="${esc(urlSso('/account/totp/activate'))}" autocomplete="off">
      ${inputTersembunyi({ _csrf: csrf })}
      <label for="activate-code">Kode 6 digit dari aplikasi autentikator</label>
      <input id="activate-code" name="code" type="text" inputmode="numeric" pattern="[0-9]{6}" maxlength="6" autocomplete="one-time-code" required autofocus placeholder="000000" style="letter-spacing:.28em;text-align:center;font-size:1.2rem">
      <button type="submit" class="penuh">Verifikasi &amp; aktifkan</button>
    </form>
    <p class="sub" style="margin-top:16px;margin-bottom:0"><a class="tautan" href="${esc(urlSso('/account'))}">Batalkan dan kembali ke akun</a></p>
    `
  });

// ---------------------------------------------------------------------------
// Kode pemulihan ditampilkan sekali setelah aktivasi 2FA.
// ---------------------------------------------------------------------------
export const halamanRecoveryCodes = ({ recoveryCodes = [], email = '' } = {}) =>
  renderLayout({
    judul: 'Kode pemulihan 2FA',
    ukuran: 'sempit',
    isi: `
    <h1>Simpan kode pemulihan Anda</h1>
    <p class="sub">2FA untuk <strong>${esc(email || 'akun Anda')}</strong> sudah aktif. Kode berikut hanya ditampilkan sekali dan masing-masing hanya bisa dipakai satu kali bila Anda kehilangan akses ke aplikasi autentikator.</p>
    <div class="alert sukses">Simpan di tempat aman dan jangan bagikan kepada siapa pun.</div>
    <ul class="kode-pemulihan">
      ${recoveryCodes.map((kode) => `<li>${esc(kode)}</li>`).join('\n      ')}
    </ul>
    <div class="aksi-baris">
      <a class="btn penuh" href="${esc(urlSso('/account'))}">Selesai, kembali ke akun</a>
    </div>
    `
  });

// ---------------------------------------------------------------------------
// Halaman persetujuan (consent) untuk klien pihak ketiga.
// Klien first-party mendapat grant otomatis lewat loadExistingGrant.
// ---------------------------------------------------------------------------
const DESKRIPSI_SCOPE = {
  openid: 'Memverifikasi identitas dasar akun Anda (sub).',
  profile: 'Melihat nama, nama pengguna, dan waktu pembaruan profil.',
  email: 'Melihat alamat email dan status verifikasinya.',
  roles: 'Melihat peran, izin akses, dan bidang RBAC Anda di SSO.',
  offline_access: 'Tetap mengakses akun saat Anda tidak sedang aktif (refresh token).'
};

const LABEL_CLAIM = {
  sub: 'ID pengguna (sub)',
  name: 'Nama',
  preferred_username: 'Nama pengguna',
  email: 'Email',
  email_verified: 'Status verifikasi email',
  roles: 'Peran global',
  permissions: 'Izin akses global',
  bidang: 'Bidang',
  roles_bidang: 'Peran khusus bidang',
  permissions_bidang: 'Izin akses khusus bidang',
  updated_at: 'Waktu pembaruan profil'
};

export const halamanConsent = ({
  clientName = 'Aplikasi',
  clientId = '',
  scopes = [],
  claims = [],
  uid,
  csrf,
  email = ''
} = {}) => {
  const daftarScope = [...new Set(scopes)].filter(Boolean);
  const daftarClaims = [...new Set(claims)].filter(Boolean);
  const inisial = String(clientName || 'A').trim().charAt(0).toUpperCase() || 'A';
  return renderLayout({
    judul: `Izinkan ${clientName}?`,
    isi: `
    <h1>Izinkan akses ke akun Anda?</h1>
    <p class="sub">Anda masuk sebagai <strong>${esc(email || 'pengguna')}</strong>.</p>
    <div class="klien">
      <span class="logo" aria-hidden="true">${esc(inisial)}</span>
      <div>
        <strong>${esc(clientName)}</strong>
        <small>${esc(clientId)}</small>
      </div>
    </div>
    <p>${esc(clientName)} meminta izin berikut:</p>
    <ul class="daftar-izin">
      ${daftarScope.map((scope) => `<li><strong>${esc(scope)}</strong> — ${esc(DESKRIPSI_SCOPE[scope] || 'Izin tambahan dari aplikasi.')}</li>`).join('\n      ')}
    </ul>
    ${daftarClaims.length ? `<p class="sub" style="margin-top:12px;margin-bottom:4px">Data akun yang dibagikan: ${daftarClaims.map((klaim) => esc(LABEL_CLAIM[klaim] || klaim)).join(', ')}.</p>` : ''}
    <p class="sub">Anda dapat menolak permintaan ini. Aplikasi tidak akan menerima data akun Anda.</p>
    <div class="aksi-baris">
      <form method="post" action="${esc(urlSso(`/interaction/${encodeURIComponent(uid)}/confirm`))}">
        ${inputTersembunyi({ _csrf: csrf })}
        <button type="submit">Izinkan</button>
      </form>
      <form method="post" action="${esc(urlSso(`/interaction/${encodeURIComponent(uid)}/abort`))}">
        ${inputTersembunyi({ _csrf: csrf })}
        <button type="submit" class="sekunder">Tolak</button>
      </form>
    </div>
    `
  });
};
