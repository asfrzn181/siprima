import { esc, renderLayout, urlSso } from './layout.js';
import { navigasiSso } from './nav.js';
import { inputTersembunyi, pesanAlert } from './pages.js';

const formatWaktu = (nilai) => {
  if (!nilai) return '-';
  const waktu = new Date(nilai);
  if (Number.isNaN(waktu.getTime())) return '-';
  return waktu.toLocaleString('id-ID', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit'
  });
};

const badgesPeran = (peran = []) =>
  peran.length
    ? `<span class="daftar-badge">${peran
        .map((role) => `<span class="badge">${esc(role.name || role.slug)}</span>`)
        .join('')}</span>`
    : '<span class="sub">-</span>';

const badgesBidang = (bidang = []) =>
  bidang.length
    ? `<span class="daftar-badge">${bidang
        .map(
          (item) =>
            `<span class="badge ${Number(item.aktif) === 1 ? 'info' : 'nonaktif'}">${esc(
              item.nama || item.bidang_nama || item.kode || item.bidang_kode || ''
            )} <span class="kode-slug">${esc(
              item.kode || item.bidang_kode || ''
            )}</span></span>`
        )
        .join('')}</span>`
    : '<span class="sub">-</span>';

const ringkasanPeranBidang = (aksesBidang = {}, semuaBidang = []) => {
  const petaRole = aksesBidang?.roles_bidang || {};
  const petaIzin = aksesBidang?.permissions_bidang || {};
  const daftarKode = [...new Set([...Object.keys(petaRole), ...Object.keys(petaIzin)])];
  if (!daftarKode.length) return '<span class="sub">Tidak ada peran khusus bidang</span>';
  const namaByKode = new Map((semuaBidang || []).map((item) => [item.kode, item.nama]));
  return daftarKode
    .map(
      (kode) => `<div style="margin-bottom:6px">
        <strong>${esc(namaByKode.get(kode) || kode)}</strong> <span class="kode-slug">${esc(kode)}</span>
        <div class="daftar-badge" style="margin-top:4px">${
          (petaRole[kode] || [])
            .map((slug) => `<span class="badge">${esc(slug)}</span>`)
            .join('') || '<span class="sub">-</span>'
        }</div>
        ${
          (petaIzin[kode] || []).length
            ? `<div class="sub" style="margin-top:3px">Izin: ${petaIzin[kode]
                .map((slug) => `<span class="kode-slug">${esc(slug)}</span>`)
                .join(' ')}</div>`
            : ''
        }
      </div>`
    )
    .join('');
};

const navAdmin = (aktif, izin, admin) => navigasiSso({ aktif, izin, admin });

const bolehAksi = (izin, admin, slug) =>
  Boolean(admin) || (Array.isArray(izin) && izin.some((item) => item.slug === slug));

const centangPeran = (
  semuaRole,
  terpilih = [],
  { nama = 'role_ids', kecualiAdmin = false } = {}
) => {
  const dipilih = new Set((terpilih || []).map((id) => Number(id)));
  const daftar = (semuaRole || []).filter(
    (role) => !(kecualiAdmin && role.slug === 'admin')
  );
  if (!daftar.length) return '<p class="sub">Tidak ada peran yang dapat dipilih.</p>';
  return daftar
    .map(
      (role) => `
      <label class="centang">
        <input type="checkbox" name="${esc(nama)}" value="${esc(role.id)}"${
          dipilih.has(Number(role.id)) ? ' checked' : ''
        }>
        <span>${esc(role.name)} <span class="kode-slug">${esc(role.slug)}</span>${
          Number(role.is_system) === 1 ? ' <span class="badge info">sistem</span>' : ''
        }${role.slug === 'admin' ? ' <span class="badge">selalu global</span>' : ''}</span>
      </label>`
    )
    .join('');
};

const centangBidang = (semuaBidang = [], terpilih = []) => {
  const dipilih = new Set((terpilih || []).map((id) => Number(id)));
  if (!semuaBidang.length) {
    return `<p class="sub">Belum ada master bidang. <a class="tautan" href="${esc(
      urlSso('/admin/bidang/new')
    )}">Tambah bidang</a> terlebih dahulu.</p>`;
  }
  return semuaBidang
    .map(
      (bidang) => `
      <label class="centang">
        <input type="checkbox" name="bidang_ids" value="${esc(bidang.id)}"${
          dipilih.has(Number(bidang.id)) ? ' checked' : ''
        }>
        <span>${esc(bidang.nama)} <span class="kode-slug">${esc(bidang.kode)}</span>${
          Number(bidang.aktif) === 1 ? '' : ' <span class="badge nonaktif">nonaktif</span>'
        }</span>
      </label>`
    )
    .join('');
};

const pilihPeranBidang = (semuaBidang = [], semuaRole = [], peta = {}, terpilihBidang = []) => {
  const petaAman = peta || {};
  const idTerpilih = new Set((terpilihBidang || []).map((id) => Number(id)));
  const bidangTampil = (semuaBidang || []).filter((bidang) => {
    const dipilih = petaAman[String(bidang.id)] || petaAman[Number(bidang.id)] || [];
    return Number(bidang.aktif) === 1 || idTerpilih.has(Number(bidang.id)) || dipilih.length > 0;
  });
  if (!bidangTampil.length) {
    return '<p class="sub">Buat master bidang terlebih dahulu untuk memberi peran khusus bidang.</p>';
  }
  return bidangTampil
    .map((bidang) => {
      const terpilih = petaAman[String(bidang.id)] || petaAman[Number(bidang.id)] || [];
      return `<details class="recovery" style="margin-top:10px;padding-top:8px">
        <summary>${esc(bidang.nama)} <span class="kode-slug">${esc(bidang.kode)}</span>${
          Number(bidang.aktif) === 1 ? '' : ' <span class="badge nonaktif">nonaktif</span>'
        }</summary>
        <div class="daftar-centang" style="margin-top:8px">${centangPeran(
          semuaRole,
          terpilih,
          { nama: `role_bidang_${bidang.id}`, kecualiAdmin: true }
        )}</div>
      </details>`;
    })
    .join('');
};

const kelompokIzin = (permissions, terpilih = [], { nonaktif = false } = {}) => {
  const dipilih = new Set((terpilih || []).map((id) => Number(id)));
  const grup = new Map();
  for (const permission of permissions) {
    const app = permission.app || 'lain';
    if (!grup.has(app)) grup.set(app, []);
    grup.get(app).push(permission);
  }
  return [...grup.entries()]
    .map(
      ([app, daftar]) => `
      <div class="kelompok-izin">
        <h3>Aplikasi: ${esc(app)}</h3>
        ${daftar
          .map(
            (permission) => `
        <label class="centang">
          <input type="checkbox" name="permission_ids" value="${esc(permission.id)}"${
            dipilih.has(Number(permission.id)) ? ' checked' : ''
          }${nonaktif ? ' disabled' : ''}>
          <span>
            <span class="kode-slug">${esc(permission.slug)}</span>
            — ${esc(permission.name)}
            ${permission.description ? `<small>${esc(permission.description)}</small>` : ''}
          </span>
        </label>`
          )
          .join('')}
      </div>`
    )
    .join('');
};

const tombolKembali = (href, label) =>
  `<a class="btn sekunder kecil" href="${esc(href)}">${esc(label)}</a>`;

// ---------------------------------------------------------------------------
// Dasbor admin
// ---------------------------------------------------------------------------
export const halamanAdminDasbor = ({ ringkasan, izin = [], admin = false } = {}) => {
  const tautanAksi = [
    bolehAksi(izin, admin, 'sso.users.read')
      ? `<a class="btn" href="${esc(urlSso('/admin/users'))}">Kelola pengguna</a>`
      : '',
    bolehAksi(izin, admin, 'sso.users.manage')
      ? `<a class="btn sekunder" href="${esc(urlSso('/admin/users/new'))}">Tambah pengguna</a>`
      : '',
    bolehAksi(izin, admin, 'sso.roles.read')
      ? `<a class="btn sekunder" href="${esc(urlSso('/admin/roles'))}">Kelola peran &amp; izin</a>`
      : '',
    bolehAksi(izin, admin, 'sso.bidang.read')
      ? `<a class="btn sekunder" href="${esc(urlSso('/admin/bidang'))}">Kelola bidang</a>`
      : ''
  ]
    .filter(Boolean)
    .join('\n        ');
  return renderLayout({
    judul: 'Dasbor admin',
    ukuran: 'lebar-penuh',
    nav: navAdmin('dasbor', izin, admin),
    isi: `
    <div class="judul-baris">
      <div>
        <h1>Dasbor admin</h1>
        <p class="sub">Kelola akun, peran, izin, dan bidang RBAC yang dibagikan ke aplikasi klien.</p>
      </div>
    </div>
    <div class="kartu-stat">
      <div class="stat"><span>Total pengguna</span><strong>${esc(ringkasan?.user?.total ?? 0)}</strong></div>
      <div class="stat"><span>Pengguna aktif</span><strong>${esc(ringkasan?.user?.aktif ?? 0)}</strong></div>
      <div class="stat"><span>Pengguna nonaktif</span><strong>${esc(ringkasan?.user?.nonaktif ?? 0)}</strong></div>
      <div class="stat"><span>2FA aktif</span><strong>${esc(ringkasan?.user?.totp ?? 0)}</strong></div>
      <div class="stat"><span>Peran</span><strong>${esc(ringkasan?.jumlahRole ?? 0)}</strong></div>
      <div class="stat"><span>Izin</span><strong>${esc(ringkasan?.jumlahIzin ?? 0)}</strong></div>
      <div class="stat"><span>Bidang</span><strong>${esc(ringkasan?.jumlahBidang ?? 0)}</strong></div>
    </div>
    <div class="panel" style="margin-top:14px">
      <h2>Mulai kelola</h2>
      <p class="sub">Akun pengguna, hak akses, dan bidangnya dikelola terpusat di SSO. Aplikasi klien cukup membaca klaim <span class="kode-slug">roles</span>, <span class="kode-slug">permissions</span>, <span class="kode-slug">bidang</span>, <span class="kode-slug">roles_bidang</span>, dan <span class="kode-slug">permissions_bidang</span>.</p>
      <div class="aksi-baris">
        ${tautanAksi}
      </div>
    </div>
    <div class="panel">
      <h2>RBAC fleksibel + berbasis bidang</h2>
      <p class="sub">Setiap pengguna dapat memiliki satu atau beberapa peran. Peran yang diberikan secara global berlaku di semua bidang. Peran yang dibatasi ke bidang tertentu (misalnya peran <span class="kode-slug">bidang</span> untuk bidang Mutasi) hanya memberi izin pada bidang tersebut. Peran <span class="kode-slug">admin</span> selalu global dan memiliki seluruh izin.</p>
    </div>
    `
  });
};

// ---------------------------------------------------------------------------
// Daftar pengguna
// ---------------------------------------------------------------------------
const urlHalamanUser = (q, halaman) => {
  const params = new URLSearchParams();
  if (q) params.set('q', q);
  if (halaman > 1) params.set('page', String(halaman));
  const query = params.toString();
  return `${urlSso('/admin/users')}${query ? `?${query}` : ''}`;
};

const buatPaginasi = (q, halaman, totalHalaman) => {
  if (totalHalaman <= 1) return '';
  const nomor = new Set([1, totalHalaman, halaman - 1, halaman, halaman + 1]);
  const urut = [...nomor].filter((n) => n >= 1 && n <= totalHalaman).sort((a, b) => a - b);
  const bagian = [];
  let sebelumnya = 0;
  for (const n of urut) {
    if (n - sebelumnya > 1) bagian.push('<span class="nonaktif">…</span>');
    bagian.push(
      n === halaman
        ? `<span class="aktif" aria-current="page">${n}</span>`
        : `<a href="${esc(urlHalamanUser(q, n))}">${n}</a>`
    );
    sebelumnya = n;
  }
  return `<nav class="paginasi" aria-label="Halaman daftar pengguna">${bagian.join('')}</nav>`;
};

export const halamanAdminUsers = ({
  users = [],
  q = '',
  halaman = 1,
  total = 0,
  totalHalaman = 1,
  izin = [],
  admin = false,
  pesan = '',
  galat = ''
} = {}) => {
  const bolehKelola = bolehAksi(izin, admin, 'sso.users.manage');
  return renderLayout({
    judul: 'Pengguna',
    ukuran: 'lebar-penuh',
    nav: navAdmin('pengguna', izin, admin),
    isi: `
    <div class="judul-baris">
      <div>
        <h1>Pengguna</h1>
        <p class="sub">${esc(total)} akun terdaftar di SSO.</p>
      </div>
      ${bolehKelola ? `<a class="btn" href="${esc(urlSso('/admin/users/new'))}">Tambah pengguna</a>` : ''}
    </div>
    ${pesanAlert(pesan, 'sukses')}
    ${pesanAlert(galat)}

    <div class="toolbar">
      <form method="get" action="${esc(urlSso('/admin/users'))}">
        <input type="search" name="q" value="${esc(q)}" placeholder="Cari nama atau email…" aria-label="Cari pengguna">
        <button type="submit" class="sekunder">Cari</button>
      </form>
      ${q ? `<a class="tautan" href="${esc(urlSso('/admin/users'))}">Reset pencarian</a>` : ''}
    </div>

    <div class="tabel-gulir">
      ${
        users.length
          ? `<table class="tabel">
        <thead>
          <tr>
            <th>Pengguna</th>
            <th>Peran</th>
            <th>Bidang</th>
            <th>Status</th>
            <th>2FA</th>
            <th>Login terakhir</th>
            <th>Aksi</th>
          </tr>
        </thead>
        <tbody>
          ${users
            .map(
              (user) => `<tr>
            <td>
              <strong>${esc(user.name)}</strong>
              <div class="sub">${esc(user.email)}</div>
            </td>
            <td>${badgesPeran(user.peran)}</td>
            <td>${badgesBidang(user.bidang)}</td>
            <td>${
              Number(user.aktif) === 1
                ? '<span class="badge aktif">Aktif</span>'
                : '<span class="badge nonaktif">Nonaktif</span>'
            }</td>
            <td>${
              Number(user.totp_enabled) === 1
                ? '<span class="badge aktif">Aktif</span>'
                : '<span class="badge">Tidak</span>'
            }</td>
            <td>${esc(formatWaktu(user.last_login_at))}</td>
            <td><a class="tautan" href="${esc(urlSso(`/admin/users/${user.id}`))}">Detail</a></td>
          </tr>`
            )
            .join('')}
        </tbody>
      </table>`
          : '<div class="tidak-ada">Tidak ada pengguna yang cocok.</div>'
      }
    </div>
    ${buatPaginasi(q, halaman, totalHalaman)}
    `
  });
};

// ---------------------------------------------------------------------------
// Form pengguna baru
// ---------------------------------------------------------------------------
export const halamanAdminUserBaru = ({
  semuaRole = [],
  semuaBidang = [],
  nilai = {},
  izin = [],
  admin = false,
  csrf,
  galat = ''
} = {}) =>
  renderLayout({
    judul: 'Tambah pengguna',
    ukuran: 'lebar-penuh',
    nav: navAdmin('pengguna', izin, admin),
    isi: `
    <div class="judul-baris">
      <div>
        <h1>Tambah pengguna</h1>
        <p class="sub">Buat akun SSO baru, pilih bidangnya, dan tetapkan peran RBAC-nya.</p>
      </div>
      ${tombolKembali(urlSso('/admin/users'), 'Kembali')}
    </div>
    ${pesanAlert(galat)}
    <form method="post" action="${esc(urlSso('/admin/users/new'))}" autocomplete="off">
      ${inputTersembunyi({ _csrf: csrf })}
      <div class="form-dua">
        <div>
          <label for="user-name">Nama lengkap</label>
          <input id="user-name" name="name" type="text" maxlength="150" required value="${esc(nilai.name || '')}">
        </div>
        <div>
          <label for="user-email">Email</label>
          <input id="user-email" name="email" type="email" maxlength="255" required value="${esc(nilai.email || '')}">
        </div>
        <div class="penuh">
          <label for="user-password">Kata sandi awal</label>
          <input id="user-password" name="password" type="password" minlength="10" maxlength="200" autocomplete="new-password" required>
          <p class="sub" style="margin:6px 0 0">Minimal 10 karakter. Sampaikan kepada pengguna melalui jalur aman.</p>
        </div>
      </div>
      <label class="centang" style="margin-top:14px">
        <input type="checkbox" name="aktif" value="1" checked>
        <span>Akun aktif</span>
      </label>
      <div class="panel">
        <h2>Peran global</h2>
        <p class="sub">Peran global berlaku di semua bidang. Pilih minimal satu peran (global atau peran khusus bidang di bawah).</p>
        <div class="daftar-centang">${centangPeran(semuaRole, nilai.role_ids || [])}</div>
      </div>
      <div class="panel">
        <h2>Bidang &amp; peran khusus bidang</h2>
        <p class="sub">Centang bidang keanggotaan pengguna. Peran khusus bidang hanya memberi izin ketika pengguna berada pada bidang tersebut, misalnya peran <span class="kode-slug">bidang</span> untuk bidang Mutasi.</p>
        <label>Keanggotaan bidang</label>
        <div class="daftar-centang">${centangBidang(semuaBidang, nilai.bidang_ids || [])}</div>
        <label style="margin-top:14px">Peran per bidang</label>
        ${pilihPeranBidang(semuaBidang, semuaRole, nilai.role_bidang || {}, nilai.bidang_ids || [])}
      </div>
      <div class="aksi-baris">
        <button type="submit">Simpan pengguna</button>
        <a class="btn sekunder" href="${esc(urlSso('/admin/users'))}">Batal</a>
      </div>
    </form>
    `
  });

// ---------------------------------------------------------------------------
// Detail / edit pengguna
// ---------------------------------------------------------------------------
export const halamanAdminUserDetail = ({
  detail,
  izin = [],
  admin = false,
  csrf,
  pesan = '',
  galat = ''
} = {}) => {
  const user = detail?.user || {};
  const semuaRole = detail?.semuaRole || [];
  const semuaBidang = detail?.semuaBidang || [];
  const aksesBidang = detail?.aksesBidang || {};
  const izinUser = detail?.izin || [];
  const bidangUser = user.bidang || [];
  const terpilih = (user.peran_global || []).map((role) => role.id);
  const bidangIds = bidangUser.map((bidang) => bidang.id);
  const petaPeranBidang = {};
  for (const baris of detail?.peranBidang || []) {
    const kunci = String(baris.bidang_id);
    if (!petaPeranBidang[kunci]) petaPeranBidang[kunci] = [];
    petaPeranBidang[kunci].push(baris.role_id);
  }
  const bolehKelola = bolehAksi(izin, admin, 'sso.users.manage');
  return renderLayout({
    judul: `Pengguna ${user.name || ''}`,
    ukuran: 'lebar-penuh',
    nav: navAdmin('pengguna', izin, admin),
    isi: `
    <div class="judul-baris">
      <div>
        <h1>${esc(user.name || 'Pengguna')}</h1>
        <p class="sub">${esc(user.email || '')} · terdaftar ${esc(formatWaktu(user.created_at))}</p>
      </div>
      ${tombolKembali(urlSso('/admin/users'), 'Kembali ke daftar')}
    </div>
    ${pesanAlert(pesan, 'sukses')}
    ${pesanAlert(galat)}

    <div class="panel" style="margin-top:14px">
      <h2>Ringkasan</h2>
      <div class="baris-info"><span>Status</span><strong>${
        Number(user.aktif) === 1
          ? '<span class="badge aktif">Aktif</span>'
          : '<span class="badge nonaktif">Nonaktif</span>'
      }</strong></div>
      <div class="baris-info"><span>2FA</span><strong>${
        Number(user.totp_enabled) === 1
          ? '<span class="badge aktif">Aktif</span>'
          : '<span class="badge">Tidak aktif</span>'
      }</strong></div>
      <div class="baris-info"><span>Login terakhir</span><strong>${esc(formatWaktu(user.last_login_at))}</strong></div>
      <div class="baris-info"><span>Bidang</span><strong>${badgesBidang(bidangUser)}</strong></div>
      <div class="baris-info"><span>Akses per bidang</span><strong>${ringkasanPeranBidang(aksesBidang, semuaBidang)}</strong></div>
      <div class="baris-info"><span>Izin global</span><strong>${
        izinUser.length
          ? `<span class="daftar-badge">${izinUser
              .map((item) => `<span class="badge info">${esc(item.slug)}</span>`)
              .join('')}</span>`
          : '<span class="sub">Tidak ada</span>'
      }</strong></div>
    </div>

    ${
      bolehKelola
        ? `
    <form method="post" action="${esc(urlSso(`/admin/users/${user.id}`))}" autocomplete="off" style="margin-top:16px">
      ${inputTersembunyi({ _csrf: csrf })}
      <div class="panel" style="margin-top:0">
        <h2>Profil &amp; peran</h2>
        <div class="form-dua">
          <div>
            <label for="detail-name">Nama lengkap</label>
            <input id="detail-name" name="name" type="text" maxlength="150" required value="${esc(user.name || '')}">
          </div>
          <div>
            <label for="detail-email">Email</label>
            <input id="detail-email" name="email" type="email" maxlength="255" required value="${esc(user.email || '')}">
          </div>
        </div>
        <label class="centang" style="margin-top:14px">
          <input type="checkbox" name="aktif" value="1"${Number(user.aktif) === 1 ? ' checked' : ''}>
          <span>Akun aktif</span>
        </label>
        <label style="margin-top:14px">Peran global</label>
        <div class="daftar-centang">${centangPeran(semuaRole, terpilih)}</div>
        <label style="margin-top:14px">Keanggotaan bidang</label>
        <div class="daftar-centang">${centangBidang(semuaBidang, bidangIds)}</div>
        <label style="margin-top:14px">Peran khusus bidang</label>
        <p class="sub" style="margin-top:0">Peran di bawah hanya berlaku pada bidang tersebut. Peran <span class="kode-slug">admin</span> selalu global.</p>
        ${pilihPeranBidang(semuaBidang, semuaRole, petaPeranBidang, bidangIds)}
        <div class="aksi-baris">
          <button type="submit">Simpan perubahan</button>
        </div>
      </div>
    </form>

    <div class="panel">
      <h2>Reset kata sandi</h2>
      <p class="sub">Mengatur kata sandi baru akan mencabut seluruh sesi pengguna ini.</p>
      <form method="post" action="${esc(urlSso(`/admin/users/${user.id}/password`))}" autocomplete="off">
        ${inputTersembunyi({ _csrf: csrf })}
        <label for="reset-password">Kata sandi baru</label>
        <input id="reset-password" name="password" type="password" minlength="10" maxlength="200" autocomplete="new-password" required>
        <div class="aksi-baris">
          <button type="submit" class="sekunder">Reset kata sandi</button>
        </div>
      </form>
    </div>

    <div class="panel">
      <h2>Tindakan keamanan</h2>
      <p class="sub">Gunakan jika pengguna kehilangan perangkat autentikator atau ingin mengakhiri semua sesinya.</p>
      <div class="aksi-baris">
        <form method="post" action="${esc(urlSso(`/admin/users/${user.id}/2fa-reset`))}">
          ${inputTersembunyi({ _csrf: csrf })}
          <button type="submit" class="sekunder">Reset 2FA</button>
        </form>
        <form method="post" action="${esc(urlSso(`/admin/users/${user.id}/sessions-revoke`))}">
          ${inputTersembunyi({ _csrf: csrf })}
          <button type="submit" class="bahaya">Cabut semua sesi</button>
        </form>
      </div>
    </div>`
        : `<div class="panel"><h2>Akses lihat saja</h2><p class="sub">Anda dapat melihat detail pengguna, tetapi tidak memiliki izin untuk mengubah akun ini.</p></div>`
    }
    `
  });
};

// ---------------------------------------------------------------------------
// Daftar peran
// ---------------------------------------------------------------------------
export const halamanAdminRoles = ({ roles = [], izin = [], admin = false, pesan = '', galat = '' } = {}) => {
  const bolehKelola = bolehAksi(izin, admin, 'sso.roles.manage');
  return renderLayout({
    judul: 'Peran',
    ukuran: 'lebar-penuh',
    nav: navAdmin('peran', izin, admin),
    isi: `
    <div class="judul-baris">
      <div>
        <h1>Peran &amp; izin</h1>
        <p class="sub">Kelompokkan izin ke dalam peran, lalu tetapkan peran ke pengguna secara global atau khusus bidang tertentu lewat halaman pengguna.</p>
      </div>
      ${bolehKelola ? `<a class="btn" href="${esc(urlSso('/admin/roles/new'))}">Tambah peran</a>` : ''}
    </div>
    ${pesanAlert(pesan, 'sukses')}
    ${pesanAlert(galat)}

    <div class="tabel-gulir">
      ${
        roles.length
          ? `<table class="tabel">
        <thead>
          <tr>
            <th>Peran</th>
            <th>Slug</th>
            <th>Deskripsi</th>
            <th>Pengguna</th>
            <th>Izin</th>
            <th>Aksi</th>
          </tr>
        </thead>
        <tbody>
          ${roles
            .map(
              (role) => `<tr>
            <td>
              <strong>${esc(role.name)}</strong>
              ${Number(role.is_system) === 1 ? ' <span class="badge info">sistem</span>' : ''}
            </td>
            <td><span class="kode-slug">${esc(role.slug)}</span></td>
            <td>${esc(role.description || '-')}</td>
            <td>${esc(role.jumlah_user ?? 0)}</td>
            <td>${role.slug === 'admin' ? 'Semua izin' : esc(role.jumlah_izin ?? 0)}</td>
            <td><a class="tautan" href="${esc(urlSso(`/admin/roles/${role.id}`))}">Detail</a></td>
          </tr>`
            )
            .join('')}
        </tbody>
      </table>`
          : '<div class="tidak-ada">Belum ada peran.</div>'
      }
    </div>
    `
  });
};

export const halamanAdminRoleBaru = ({
  permissions = [],
  nilai = {},
  izin = [],
  admin = false,
  csrf,
  galat = ''
} = {}) =>
  renderLayout({
    judul: 'Tambah peran',
    ukuran: 'lebar-penuh',
    nav: navAdmin('peran', izin, admin),
    isi: `
    <div class="judul-baris">
      <div>
        <h1>Tambah peran</h1>
        <p class="sub">Buat peran baru dan pilih izin yang dimilikinya.</p>
      </div>
      ${tombolKembali(urlSso('/admin/roles'), 'Kembali')}
    </div>
    ${pesanAlert(galat)}
    <form method="post" action="${esc(urlSso('/admin/roles/new'))}" autocomplete="off">
      ${inputTersembunyi({ _csrf: csrf })}
      <div class="form-dua">
        <div>
          <label for="role-name">Nama peran</label>
          <input id="role-name" name="name" type="text" maxlength="100" required value="${esc(nilai.name || '')}">
        </div>
        <div>
          <label for="role-slug">Slug peran</label>
          <input id="role-slug" name="slug" type="text" maxlength="50" required pattern="[a-z0-9][a-z0-9._-]{1,49}" value="${esc(nilai.slug || '')}" placeholder="contoh: admin-surat">
        </div>
        <div class="penuh">
          <label for="role-desc">Deskripsi</label>
          <textarea id="role-desc" name="description" maxlength="255">${esc(nilai.description || '')}</textarea>
        </div>
      </div>
      <div class="panel">
        <h2>Izin</h2>
        <p class="sub">Izin dapat diubah lagi nanti. Buat izin baru di halaman <a class="tautan" href="${esc(urlSso('/admin/permissions'))}">Izin</a>.</p>
        <div class="daftar-centang">${kelompokIzin(permissions, nilai.permission_ids || [])}</div>
      </div>
      <div class="aksi-baris">
        <button type="submit">Simpan peran</button>
        <a class="btn sekunder" href="${esc(urlSso('/admin/roles'))}">Batal</a>
      </div>
    </form>
    `
  });

export const halamanAdminRoleDetail = ({
  data,
  izin = [],
  admin = false,
  csrf,
  pesan = '',
  galat = ''
} = {}) => {
  const role = data?.role || {};
  const permissions = data?.permissions || [];
  const jumlahUser = Number(data?.jumlahUser || 0);
  const adminRole = role.slug === 'admin';
  const bolehKelola = bolehAksi(izin, admin, 'sso.roles.manage');
  return renderLayout({
    judul: `Peran ${role.name || ''}`,
    ukuran: 'lebar-penuh',
    nav: navAdmin('peran', izin, admin),
    isi: `
    <div class="judul-baris">
      <div>
        <h1>${esc(role.name || 'Peran')}</h1>
        <p class="sub"><span class="kode-slug">${esc(role.slug || '')}</span> · ${esc(jumlahUser)} pengguna</p>
      </div>
      ${tombolKembali(urlSso('/admin/roles'), 'Kembali ke daftar')}
    </div>
    ${pesanAlert(pesan, 'sukses')}
    ${pesanAlert(galat)}

    ${
      bolehKelola
        ? `
    <form method="post" action="${esc(urlSso(`/admin/roles/${role.id}`))}" autocomplete="off">
      ${inputTersembunyi({ _csrf: csrf })}
      <div class="panel" style="margin-top:14px">
        <h2>Data peran</h2>
        <div class="form-dua">
          <div>
            <label for="role-edit-name">Nama peran</label>
            <input id="role-edit-name" name="name" type="text" maxlength="100" required value="${esc(role.name || '')}">
          </div>
          <div>
            <label for="role-edit-slug">Slug</label>
            <input id="role-edit-slug" type="text" value="${esc(role.slug || '')}" disabled>
            <p class="sub" style="margin:6px 0 0">Slug tidak dapat diubah karena dipakai di klaim token.</p>
          </div>
          <div class="penuh">
            <label for="role-edit-desc">Deskripsi</label>
            <textarea id="role-edit-desc" name="description" maxlength="255">${esc(role.description || '')}</textarea>
          </div>
        </div>
      </div>
      <div class="panel">
        <h2>Izin peran</h2>
        ${
          adminRole
            ? `<div class="peringatan">Peran <span class="kode-slug">admin</span> selalu memiliki seluruh izin, termasuk izin yang dibuat nanti.</div>
               <div class="daftar-centang">${kelompokIzin(permissions, permissions.map((item) => item.id), { nonaktif: true })}</div>`
            : `<p class="sub">Centang izin yang diberikan kepada peran ini.</p>
               <div class="daftar-centang">${kelompokIzin(permissions, data?.izinIds || [])}</div>`
        }
      </div>
      <div class="aksi-baris">
        <button type="submit">Simpan perubahan</button>
        <a class="btn sekunder" href="${esc(urlSso('/admin/roles'))}">Batal</a>
      </div>
    </form>
    ${
      Number(role.is_system) === 1
        ? '<div class="panel"><h2>Hapus peran</h2><p class="sub">Peran sistem tidak dapat dihapus.</p></div>'
        : `<div class="panel">
      <h2>Hapus peran</h2>
      <p class="sub">${
        jumlahUser > 0
          ? 'Peran masih dipakai pengguna sehingga belum dapat dihapus.'
          : 'Peran tidak dipakai pengguna dan dapat dihapus permanen.'
      }</p>
      ${
        jumlahUser > 0
          ? ''
          : `<form method="post" action="${esc(urlSso(`/admin/roles/${role.id}/hapus`))}">
        ${inputTersembunyi({ _csrf: csrf })}
        <button type="submit" class="bahaya">Hapus peran</button>
      </form>`
      }
    </div>`
    }`
        : `
    <div class="panel" style="margin-top:14px">
      <h2>Data peran</h2>
      <div class="baris-info"><span>Nama</span><strong>${esc(role.name || '-')}</strong></div>
      <div class="baris-info"><span>Slug</span><strong><span class="kode-slug">${esc(role.slug || '')}</span></strong></div>
      <div class="baris-info"><span>Deskripsi</span><strong>${esc(role.description || '-')}</strong></div>
    </div>
    <div class="panel">
      <h2>Izin peran</h2>
      ${adminRole ? '<div class="peringatan">Peran <span class="kode-slug">admin</span> selalu memiliki seluruh izin, termasuk izin yang dibuat nanti.</div>' : ''}
      <div class="daftar-centang">${kelompokIzin(permissions, adminRole ? permissions.map((item) => item.id) : data?.izinIds || [], { nonaktif: true })}</div>
    </div>
    <div class="panel"><h2>Akses lihat saja</h2><p class="sub">Anda dapat melihat peran, tetapi tidak memiliki izin untuk mengubahnya.</p></div>`
    }
    `
  });
};

// ---------------------------------------------------------------------------
// Izin
// ---------------------------------------------------------------------------
export const halamanAdminPermissions = ({
  permissions = [],
  izin = [],
  admin = false,
  csrf,
  nilai = {},
  pesan = '',
  galat = ''
} = {}) => {
  const bolehKelola = bolehAksi(izin, admin, 'sso.roles.manage');
  return renderLayout({
    judul: 'Izin',
    ukuran: 'lebar-penuh',
    nav: navAdmin('izin', izin, admin),
    isi: `
    <div class="judul-baris">
      <div>
        <h1>Izin</h1>
        <p class="sub">Daftar izin granular yang dapat diberikan ke peran. Gunakan format <span class="kode-slug">aplikasi.modul.aksi</span>.</p>
      </div>
    </div>
    ${pesanAlert(pesan, 'sukses')}
    ${pesanAlert(galat)}

    <div class="tabel-gulir">
      ${
        permissions.length
          ? `<table class="tabel">
        <thead>
          <tr>
            <th>Slug</th>
            <th>Nama</th>
            <th>Aplikasi</th>
            <th>Dipakai peran lain</th>
            <th>Aksi</th>
          </tr>
        </thead>
        <tbody>
          ${permissions
            .map(
              (permission) => `<tr>
            <td><span class="kode-slug">${esc(permission.slug)}</span></td>
            <td>${esc(permission.name)}${permission.description ? `<div class="sub">${esc(permission.description)}</div>` : ''}</td>
            <td>${esc(permission.app)}</td>
            <td>${esc(permission.jumlah_role ?? 0)}</td>
            <td><a class="tautan" href="${esc(urlSso(`/admin/permissions/${permission.id}`))}">Detail</a></td>
          </tr>`
            )
            .join('')}
        </tbody>
      </table>`
          : '<div class="tidak-ada">Belum ada izin.</div>'
      }
    </div>

    ${
      bolehKelola
        ? `<div class="panel">
      <h2>Tambah izin baru</h2>
      <form method="post" action="${esc(urlSso('/admin/permissions/new'))}" autocomplete="off">
        ${inputTersembunyi({ _csrf: csrf })}
        <div class="form-dua">
          <div>
            <label for="perm-slug">Slug izin</label>
            <input id="perm-slug" name="slug" type="text" maxlength="100" required pattern="[a-z0-9][a-z0-9._:-]{2,99}" value="${esc(nilai.slug || '')}" placeholder="siprima.surat.baca">
          </div>
          <div>
            <label for="perm-name">Nama izin</label>
            <input id="perm-name" name="name" type="text" maxlength="150" required value="${esc(nilai.name || '')}" placeholder="Melihat surat">
          </div>
          <div>
            <label for="perm-app">Aplikasi</label>
            <input id="perm-app" name="app" type="text" maxlength="50" required value="${esc(nilai.app || 'siprima')}" placeholder="siprima">
          </div>
          <div>
            <label for="perm-desc">Deskripsi</label>
            <input id="perm-desc" name="description" type="text" maxlength="255" value="${esc(nilai.description || '')}">
          </div>
        </div>
        <div class="aksi-baris">
          <button type="submit">Tambah izin</button>
        </div>
      </form>
    </div>`
        : ''
    }
    `
  });
};

export const halamanAdminPermissionDetail = ({
  permission = {},
  izin = [],
  admin = false,
  csrf,
  pesan = '',
  galat = ''
} = {}) => {
  const bolehKelola = bolehAksi(izin, admin, 'sso.roles.manage');
  return renderLayout({
    judul: `Izin ${permission.slug || ''}`,
    ukuran: 'lebar-penuh',
    nav: navAdmin('izin', izin, admin),
    isi: `
    <div class="judul-baris">
      <div>
        <h1><span class="kode-slug">${esc(permission.slug || '')}</span></h1>
        <p class="sub">Ubah label, aplikasi, atau deskripsi izin. Slug tidak dapat diubah.</p>
      </div>
      ${tombolKembali(urlSso('/admin/permissions'), 'Kembali ke daftar')}
    </div>
    ${pesanAlert(pesan, 'sukses')}
    ${pesanAlert(galat)}

    ${
      bolehKelola
        ? `
    <form method="post" action="${esc(urlSso(`/admin/permissions/${permission.id}`))}" autocomplete="off">
      ${inputTersembunyi({ _csrf: csrf })}
      <div class="panel" style="margin-top:14px">
        <h2>Data izin</h2>
        <div class="form-dua">
          <div>
            <label for="perm-edit-name">Nama izin</label>
            <input id="perm-edit-name" name="name" type="text" maxlength="150" required value="${esc(permission.name || '')}">
          </div>
          <div>
            <label for="perm-edit-app">Aplikasi</label>
            <input id="perm-edit-app" name="app" type="text" maxlength="50" required value="${esc(permission.app || 'sso')}">
          </div>
          <div class="penuh">
            <label for="perm-edit-desc">Deskripsi</label>
            <textarea id="perm-edit-desc" name="description" maxlength="255">${esc(permission.description || '')}</textarea>
          </div>
        </div>
        <div class="aksi-baris">
          <button type="submit">Simpan perubahan</button>
        </div>
      </div>
    </form>

    <div class="panel">
      <h2>Hapus izin</h2>
      <p class="sub">Izin yang masih diberikan ke peran selain admin tidak dapat dihapus.</p>
      <form method="post" action="${esc(urlSso(`/admin/permissions/${permission.id}/hapus`))}">
        ${inputTersembunyi({ _csrf: csrf })}
        <button type="submit" class="bahaya">Hapus izin</button>
      </form>
    </div>`
        : `
    <div class="panel" style="margin-top:14px">
      <h2>Data izin</h2>
      <div class="baris-info"><span>Nama</span><strong>${esc(permission.name || '-')}</strong></div>
      <div class="baris-info"><span>Aplikasi</span><strong>${esc(permission.app || '-')}</strong></div>
      <div class="baris-info"><span>Deskripsi</span><strong>${esc(permission.description || '-')}</strong></div>
    </div>
    <div class="panel"><h2>Akses lihat saja</h2><p class="sub">Anda dapat melihat izin, tetapi tidak memiliki izin untuk mengubahnya.</p></div>`
    }
    `
  });
};

// ---------------------------------------------------------------------------
// Bidang
// ---------------------------------------------------------------------------
export const halamanAdminBidang = ({
  bidang = [],
  izin = [],
  admin = false,
  pesan = '',
  galat = ''
} = {}) => {
  const bolehKelola = bolehAksi(izin, admin, 'sso.bidang.manage');
  return renderLayout({
    judul: 'Bidang',
    ukuran: 'lebar-penuh',
    nav: navAdmin('bidang', izin, admin),
    isi: `
    <div class="judul-baris">
      <div>
        <h1>Bidang</h1>
        <p class="sub">Master bidang untuk RBAC berbasis bidang. Pengguna dan peran dapat dibatasi ke bidang tertentu.</p>
      </div>
      ${bolehKelola ? `<a class="btn" href="${esc(urlSso('/admin/bidang/new'))}">Tambah bidang</a>` : ''}
    </div>
    ${pesanAlert(pesan, 'sukses')}
    ${pesanAlert(galat)}

    <div class="tabel-gulir">
      ${
        bidang.length
          ? `<table class="tabel">
        <thead>
          <tr>
            <th>Kode</th>
            <th>Nama bidang</th>
            <th>Deskripsi</th>
            <th>Pengguna</th>
            <th>Peran khusus</th>
            <th>Status</th>
            <th>Aksi</th>
          </tr>
        </thead>
        <tbody>
          ${bidang
            .map(
              (item) => `<tr>
            <td><span class="kode-slug">${esc(item.kode)}</span></td>
            <td><strong>${esc(item.nama)}</strong></td>
            <td>${esc(item.description || '-')}</td>
            <td>${esc(item.jumlah_user ?? 0)}</td>
            <td>${esc(item.jumlah_role ?? 0)}</td>
            <td>${
              Number(item.aktif) === 1
                ? '<span class="badge aktif">Aktif</span>'
                : '<span class="badge nonaktif">Nonaktif</span>'
            }</td>
            <td><a class="tautan" href="${esc(urlSso(`/admin/bidang/${item.id}`))}">Detail</a></td>
          </tr>`
            )
            .join('')}
        </tbody>
      </table>`
          : '<div class="tidak-ada">Belum ada bidang. Tambahkan master bidang terlebih dahulu.</div>'
      }
    </div>
    `
  });
};

export const halamanAdminBidangBaru = ({
  nilai = {},
  izin = [],
  admin = false,
  csrf,
  galat = ''
} = {}) => {
  const aktifDefault = !(nilai.aktif === '0' || nilai.aktif === 0 || nilai.aktif === false);
  return renderLayout({
    judul: 'Tambah bidang',
    ukuran: 'lebar-penuh',
    nav: navAdmin('bidang', izin, admin),
    isi: `
    <div class="judul-baris">
      <div>
        <h1>Tambah bidang</h1>
        <p class="sub">Buat master bidang baru untuk pembatasan akses berbasis bidang.</p>
      </div>
      ${tombolKembali(urlSso('/admin/bidang'), 'Kembali')}
    </div>
    ${pesanAlert(galat)}
    <form method="post" action="${esc(urlSso('/admin/bidang/new'))}" autocomplete="off">
      ${inputTersembunyi({ _csrf: csrf })}
      <div class="form-dua">
        <div>
          <label for="bidang-kode">Kode bidang</label>
          <input id="bidang-kode" name="kode" type="text" maxlength="40" required pattern="[A-Za-z0-9][A-Za-z0-9_-]{1,39}" value="${esc(nilai.kode || '')}" placeholder="MUTASI">
          <p class="sub" style="margin:6px 0 0">Disimpan dalam huruf kapital, 2-40 karakter. Contoh: MUTASI, KEUANGAN, SEK.</p>
        </div>
        <div>
          <label for="bidang-nama">Nama bidang</label>
          <input id="bidang-nama" name="nama" type="text" maxlength="150" required value="${esc(nilai.nama || '')}" placeholder="Bidang Mutasi">
        </div>
        <div class="penuh">
          <label for="bidang-desc">Deskripsi</label>
          <textarea id="bidang-desc" name="description" maxlength="255">${esc(nilai.description || '')}</textarea>
        </div>
      </div>
      <label class="centang" style="margin-top:14px">
        <input type="checkbox" name="aktif" value="1"${aktifDefault ? ' checked' : ''}>
        <span>Bidang aktif</span>
      </label>
      <p class="sub" style="margin-top:6px">Bidang nonaktif tidak ikut dihitung pada klaim OIDC pengguna.</p>
      <div class="aksi-baris">
        <button type="submit">Simpan bidang</button>
        <a class="btn sekunder" href="${esc(urlSso('/admin/bidang'))}">Batal</a>
      </div>
    </form>
    `
  });
};

export const halamanAdminBidangDetail = ({
  data,
  izin = [],
  admin = false,
  csrf,
  pesan = '',
  galat = ''
} = {}) => {
  const bidang = data?.bidang || {};
  const jumlahUser = Number(data?.jumlahUser || 0);
  const jumlahRole = Number(data?.jumlahRole || 0);
  const bolehKelola = bolehAksi(izin, admin, 'sso.bidang.manage');
  const aktif = Number(bidang.aktif) === 1;
  const terpakai = jumlahUser > 0 || jumlahRole > 0;
  return renderLayout({
    judul: `Bidang ${bidang.nama || ''}`,
    ukuran: 'lebar-penuh',
    nav: navAdmin('bidang', izin, admin),
    isi: `
    <div class="judul-baris">
      <div>
        <h1>${esc(bidang.nama || 'Bidang')}</h1>
        <p class="sub"><span class="kode-slug">${esc(bidang.kode || '')}</span> · ${
          aktif ? '<span class="badge aktif">Aktif</span>' : '<span class="badge nonaktif">Nonaktif</span>'
        }</p>
      </div>
      ${tombolKembali(urlSso('/admin/bidang'), 'Kembali ke daftar')}
    </div>
    ${pesanAlert(pesan, 'sukses')}
    ${pesanAlert(galat)}

    ${
      bolehKelola
        ? `
    <form method="post" action="${esc(urlSso(`/admin/bidang/${bidang.id}`))}" autocomplete="off">
      ${inputTersembunyi({ _csrf: csrf })}
      <div class="panel" style="margin-top:14px">
        <h2>Data bidang</h2>
        <div class="form-dua">
          <div>
            <label for="bidang-edit-kode">Kode bidang</label>
            <input id="bidang-edit-kode" name="kode" type="text" maxlength="40" required pattern="[A-Za-z0-9][A-Za-z0-9_-]{1,39}" value="${esc(bidang.kode || '')}">
          </div>
          <div>
            <label for="bidang-edit-nama">Nama bidang</label>
            <input id="bidang-edit-nama" name="nama" type="text" maxlength="150" required value="${esc(bidang.nama || '')}">
          </div>
          <div class="penuh">
            <label for="bidang-edit-desc">Deskripsi</label>
            <textarea id="bidang-edit-desc" name="description" maxlength="255">${esc(bidang.description || '')}</textarea>
          </div>
        </div>
        <label class="centang" style="margin-top:14px">
          <input type="checkbox" name="aktif" value="1"${aktif ? ' checked' : ''}>
          <span>Bidang aktif</span>
        </label>
        <div class="aksi-baris">
          <button type="submit">Simpan perubahan</button>
          <a class="btn sekunder" href="${esc(urlSso('/admin/bidang'))}">Batal</a>
        </div>
      </div>
    </form>

    <div class="panel">
      <h2>Penggunaan &amp; hapus bidang</h2>
      <div class="baris-info"><span>Pengguna terdaftar</span><strong>${esc(jumlahUser)}</strong></div>
      <div class="baris-info"><span>Penugasan peran khusus bidang</span><strong>${esc(jumlahRole)}</strong></div>
      <p class="sub" style="margin-top:12px">${
        terpakai
          ? 'Bidang masih dipakai pengguna atau peran khusus bidang. Lepaskan dari pengguna terlebih dahulu sebelum menghapus.'
          : 'Bidang tidak dipakai dan dapat dihapus permanen.'
      }</p>
      ${
        terpakai
          ? ''
          : `<form method="post" action="${esc(urlSso(`/admin/bidang/${bidang.id}/hapus`))}">
        ${inputTersembunyi({ _csrf: csrf })}
        <button type="submit" class="bahaya">Hapus bidang</button>
      </form>`
      }
    </div>`
        : `
    <div class="panel" style="margin-top:14px">
      <h2>Data bidang</h2>
      <div class="baris-info"><span>Kode</span><strong><span class="kode-slug">${esc(bidang.kode || '')}</span></strong></div>
      <div class="baris-info"><span>Nama</span><strong>${esc(bidang.nama || '-')}</strong></div>
      <div class="baris-info"><span>Deskripsi</span><strong>${esc(bidang.description || '-')}</strong></div>
      <div class="baris-info"><span>Status</span><strong>${aktif ? 'Aktif' : 'Nonaktif'}</strong></div>
      <div class="baris-info"><span>Pengguna terdaftar</span><strong>${esc(jumlahUser)}</strong></div>
      <div class="baris-info"><span>Penugasan peran khusus bidang</span><strong>${esc(jumlahRole)}</strong></div>
    </div>
    <div class="panel"><h2>Akses lihat saja</h2><p class="sub">Anda dapat melihat bidang, tetapi tidak memiliki izin untuk mengubahnya.</p></div>`
    }
    `
  });
};
