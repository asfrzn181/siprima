# SiPrima SSO

SSO OIDC sederhana berbasis **Node.js + Express + MySQL + `oidc-provider`**.
Aplikasi klien (SiPrima dan aplikasi internal lain) tidak menyimpan kata sandi pengguna;
mereka memverifikasi ID token/access token dari SSO lalu memetakan `sub` ke akun lokalnya.

- Issuer OIDC: `SSO_PUBLIC_URL` (lokal: `http://localhost:3100/sso`)
- Database terpisah: `siprima_sso`
- Login: email + kata sandi
- 2FA: TOTP + 10 kode pemulihan sekali pakai, didaftarkan lewat halaman akun (bukan di layar login)
- OAuth/OIDC: Authorization Code + PKCE **S256 wajib**, redirect query biasa
- Klaim: `sub`, `email`, `name`, `preferred_username`, `email_verified`, `roles`, `permissions`, `bidang`, `roles_bidang`, `permissions_bidang`
- RBAC terpusat: peran (`sso_roles`), izin granular (`sso_permissions`), keanggotaan pengguna-peran (`sso_user_roles`), master bidang (`sso_bidang`), keanggotaan bidang (`sso_user_bidang`), dan peran khusus bidang (`sso_user_role_bidang`)
- UI admin: kelola akun pengguna, bidang, peran, izin, reset sandi/2FA, dan cabut sesi
- Klien first-party: consent otomatis. Klien third-party (`--third-party`): layar consent

## Prasyarat

- Node.js 22 LTS atau lebih baru (diuji di Node 24)
- MySQL 8 (lokal: Laragon/XAMPP)
- Git

## Menjalankan lokal

Jalankan dari folder root repo, lalu masuk ke `sso/`.

```powershell
cd sso
npm install
```

### 1. Siapkan `.env`

Windows (PowerShell):

```powershell
Copy-Item .env.example .env
```

Linux/macOS:

```bash
cp .env.example .env
```

Buat dua kunci acak:

```bash
node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"
node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"
```

Isi `.env` minimal:

```dotenv
NODE_ENV=development
PORT=3100
SSO_PUBLIC_URL=http://localhost:3100/sso
SSO_TRUST_PROXY=0

SSO_COOKIE_SECRET=<hasil kunci acak pertama>
SSO_ENCRYPTION_KEY=<hasil kunci acak kedua, 64 karakter hex>

DB_HOST=127.0.0.1
DB_PORT=3306
DB_USER=root
DB_PASSWORD=
DB_NAME=siprima_sso
DB_TIMEZONE=local

SSO_ADMIN_EMAIL=admin@asfrzn.web.id
SSO_ADMIN_NAME=Admin SSO
SSO_ADMIN_PASSWORD=<sandi admin minimal 10 karakter>
```

Catatan:

- Pengguna MySQL Laragon umumnya `root` dengan password kosong.
- `DB_TIMEZONE=local` untuk MySQL Laragon; gunakan `Z` di server produksi yang memakai UTC.
- `SSO_ENCRYPTION_KEY` dipakai untuk mengenkripsi secret TOTP dan secret klien. **Jangan diganti** setelah ada data terenkripsi.
- `SSO_PUBLIC_URL` menentukan issuer, base path, dan path cookie sekaligus. Jangan menaruh slash di akhir.

### 2. Nyalakan MySQL dan siapkan database

Pastikan MySQL sudah berjalan, lalu:

```bash
npm run migrate
npm run seed
```

- `migrate` membuat database `siprima_sso` (jika user MySQL punya izin) dan 14 tabel, termasuk tabel RBAC, bidang, serta peran/izin awal.
- `seed` membuat akun admin dari `SSO_ADMIN_EMAIL` / `SSO_ADMIN_PASSWORD` dengan peran `admin`. Aman dijalankan berulang; admin yang sudah ada tidak diubah.

### 3. Jalankan server

```bash
npm run dev
```

Buka:

- Login/akun SSO: <http://localhost:3100/sso/login>
- Halaman akun & pendaftaran 2FA: <http://localhost:3100/sso/account>
- Halaman admin akun & RBAC: <http://localhost:3100/sso/admin>
- Discovery OIDC: <http://localhost:3100/sso/.well-known/openid-configuration>

Masuk dengan akun admin dari `.env`. Akun admin memiliki peran `admin` (superuser) sehingga dapat membuka halaman `/admin`. 2FA belum aktif; aktifkan dari halaman **Akun** bila diperlukan.

## UI admin & RBAC terpusat

Semua pengelolaan akun dan hak akses dilakukan dari halaman web SSO (tanpa JavaScript):

- **Dasbor** `/admin` — ringkasan jumlah pengguna, status 2FA, peran, izin, dan bidang.
- **Pengguna** `/admin/users` — cari, tambah, ubah profil/email, aktif/nonaktifkan, tetapkan peran global dan peran khusus bidang, atur keanggotaan bidang, reset kata sandi, reset 2FA, dan cabut semua sesi.
- **Bidang** `/admin/bidang` — buat/ubah/nonaktifkan master bidang (`kode`, `nama`, `deskripsi`) dan hapus bidang yang tidak terpakai. Kode bidang disimpan kapital, misalnya `MUTASI`, `KEUANGAN`.
- **Peran** `/admin/roles` — buat/ubah peran dan centang izin yang dimilikinya. Peran sistem (`admin`, `user`) tidak dapat dihapus; peran yang masih dipakai pengguna (termasuk sebagai peran khusus bidang) juga tidak dapat dihapus.
- **Izin** `/admin/permissions` — daftar izin granular dengan format slug `aplikasi.modul.aksi`, misalnya `siprima.surat.baca`, `siprima.laporan.cetak`, `sso.users.manage`, atau `sso.bidang.manage`.

Aturan penting:

- **RBAC fleksibel**: pengguna dapat memiliki banyak peran sekaligus; gabungan izin semua peran globalnya menjadi izin efektif global (`permissions`).
- **RBAC berbasis bidang**:
  - Master bidang dikelola di `/admin/bidang`. Setiap pengguna dapat terdaftar di satu atau beberapa bidang (`sso_user_bidang`).
  - Peran dapat diberikan secara **global** (berlaku di semua bidang, disimpan di `sso_user_roles`) atau **khusus bidang** (hanya berlaku pada bidang tersebut, disimpan di `sso_user_role_bidang`).
  - Contoh: pengguna dengan peran `bidang` yang dibatasi ke bidang `MUTASI` hanya mendapat izin peran itu untuk kebutuhan bidang Mutasi; ia tidak otomatis memiliki izin tersebut di bidang lain atau secara global.
  - Menyimpan peran khusus bidang otomatis menambahkan bidang tersebut ke keanggotaan bidang pengguna. Jika peran yang sama sudah diberikan secara global, penugasan khusus bidangnya diabaikan.
  - Peran `admin` selalu global/superuser dan tidak dapat dibatasi ke bidang (penugasan admin ke bidang ditolak dengan galat `ADMIN_TIDAK_DIBATASI_BIDANG`).
  - Bidang yang masih dipakai pengguna atau penugasan peran khusus bidang tidak dapat dihapus, tetapi dapat dinonaktifkan. Bidang nonaktif tidak masuk klaim OIDC.
- Peran `admin` selalu memiliki seluruh izin, termasuk izin yang baru dibuat, dan tidak dapat dihapus.
- Admin tidak dapat menonaktifkan akunnya sendiri, dan administrator aktif terakhir tidak dapat dinonaktifkan atau dicabut peran `admin`-nya.
- Halaman admin dilindungi izin: `sso.users.read`, `sso.users.manage`, `sso.roles.read`, `sso.roles.manage`, `sso.bidang.read`, dan `sso.bidang.manage`. Pengguna dengan izin baca saja dapat melihat data tanpa formulir pengubahan.
- Semua form admin memakai CSRF token dan sesi login SSO.
- Pengguna sendiri dapat mengubah nama dan kata sandi lewat `/account`. Mengubah kata sandi mencabut sesi di perangkat lain. Halaman akun juga menampilkan bidang, peran khusus bidang, dan izin per bidang.
- Reset 2FA oleh admin mengosongkan secret/kode pemulihan, menandai perlunya pendaftaran ulang 2FA, dan mencabut seluruh sesi pengguna tersebut.

Klaim OIDC saat scope `roles` diminta:

```json
{
  "roles": ["operator", "pimpinan"],
  "permissions": ["siprima.surat.baca", "siprima.laporan.cetak"],
  "bidang": ["MUTASI", "KEUANGAN"],
  "roles_bidang": {
    "MUTASI": ["bidang"]
  },
  "permissions_bidang": {
    "MUTASI": ["siprima.mutasi.lihat"]
  }
}
```

Arti tiap klaim:

- `roles` — slug peran **global** saja. Peran khusus bidang tidak dimasukkan ke sini agar klien lama tetap fail-closed (tidak salah menganggap akses berlaku global).
- `permissions` — izin dari peran global saja. Untuk `admin`, berisi seluruh izin yang ada.
- `bidang` — daftar kode bidang aktif tempat pengguna terdaftar.
- `roles_bidang` — peta `kode_bidang -> daftar slug peran` khusus bidang aktif pengguna (peran yang juga dimiliki secara global tidak diulang).
- `permissions_bidang` — peta `kode_bidang -> daftar izin` yang berlaku khusus pada bidang tersebut.

Aplikasi klien dapat memakai `roles`/`permissions` untuk otorisasi global, lalu memakai `bidang`, `roles_bidang`, dan `permissions_bidang` untuk otorisasi berbasis bidang (misalnya hanya menampilkan menu atau modul bidang Mutasi bila `permissions_bidang.MUTASI` memuat izin yang sesuai). Klien tetap wajib memverifikasi ID token/access token dari SSO.

## Menambah pengguna dan klien

### Pengguna

Pengelolaan pengguna normalnya dilakukan lewat halaman **Pengguna** di `/admin/users`. Untuk pembuatan cepat dari terminal:

```bash
npm run user:create -- --email staf@example.com --name "Nama Staf" --password "sandi-minimal-10" --role user
```

- Password minimal 10 karakter.
- `--role` harus **sudah ada** di tabel `sso_roles`. Peran bawaan setelah `npm run migrate`: `admin`, `user`, `operator`, `pimpinan`, `bidang`. Buat peran baru lewat `/admin/roles` sebelum memakainya di CLI.
- Untuk memberikan beberapa peran, mengatur bidang, atau memberi peran khusus bidang, gunakan UI admin di `/admin/users`.

### Klien OIDC

Contoh klien first-party SiPrima lokal:

```bash
npm run client:create -- --id siprima --name "SiPrima" \
  --redirect-uri http://localhost:3000/auth/sso/callback \
  --post-logout-uri http://localhost:3000/
```

- `--redirect-uri` boleh diulang; wajib `https`, kecuali `localhost`/`127.0.0.1` untuk pengembangan.
- `--post-logout-uri` boleh diulang.
- Secret klien hanya ditampilkan sekali saat dibuat/dirotasi. Simpan di `.env` aplikasi klien, jangan di frontend.
- Callback path di atas adalah contoh; sesuaikan dengan route callback yang dipasang di SiPrima.

Opsi lain:

| Opsi | Kegunaan |
| --- | --- |
| `--third-party` | Wajibkan layar consent buatan SSO untuk klien ini |
| `--public` | Klien publik tanpa secret (`token_endpoint_auth_method=none`) |
| `--confidential` | Ubah klien publik menjadi klien rahasia |
| `--rotate-secret` | Buat ulang client secret klien rahasia |
| `--secret <nilai>` | Tentukan client secret sendiri (minimal 16 karakter) |
| `--help` | Tampilkan bantuan |

Memperbarui klien yang sudah ada cukup sebut ID dan opsi yang berubah:

```bash
npm run client:create -- --id siprima \
  --redirect-uri https://www.asfrzn.web.id/siprima/auth/sso/callback
```

## Endpoint OIDC

| Endpoint | URL lokal |
| --- | --- |
| Issuer | `http://localhost:3100/sso` |
| Discovery | `http://localhost:3100/sso/.well-known/openid-configuration` |
| Authorization | `http://localhost:3100/sso/auth` |
| Token | `http://localhost:3100/sso/token` |
| UserInfo (`/me`) | `http://localhost:3100/sso/me` |
| JWKS | `http://localhost:3100/sso/jwks` |
| End session (logout) | `http://localhost:3100/sso/session/end` |

Scope yang didukung: `openid profile email roles offline_access`.

Catatan `offline_access` / refresh token:

- `oidc-provider` hanya mengeluarkan refresh token bila permintaan otorisasi menyertakan `offline_access` **dan** `prompt=consent`.
- Untuk kebutuhan login SiPrima, access token + ID token + sesi SSO sudah cukup; tidak wajib memakai refresh token.
- ID token sudah membawa klaim scope (`email`, `name`, `roles`, `permissions`, `bidang`, `roles_bidang`, `permissions_bidang`, `preferred_username`), sehingga klien bisa langsung membacanya setelah verifikasi tanda tangan dan `iss`/`aud`/`nonce`. `/me` tetap tersedia untuk mengambil klaim dengan access token.

## Alur lokal singkat

1. Aplikasi klien mengarahkan browser ke `${issuer}/auth` dengan `response_type=code`, `client_id`, `redirect_uri`, `scope`, `state`, `nonce`, dan `code_challenge` + `code_challenge_method=S256`.
2. Pengguna login di halaman SSO. Jika 2FA aktif, muncul langkah verifikasi OTP/kode pemulihan setelah password benar.
3. Klien first-party langsung mendapat authorization code; klien third-party melihat halaman consent lebih dulu.
4. Klien menukar code + `code_verifier` di `/token` memakai `client_secret_basic` (atau auth lain yang didukung) atau tanpa secret untuk klien publik.
5. Klien memverifikasi ID token dengan JWKS issuer, lalu mencocokkan `sub` dengan kolom `sso_sub` pada tabel pengguna lokalnya.

## Perintah CLI

| Perintah | Kegunaan |
| --- | --- |
| `npm run migrate` | Buat database/tabel skema SSO + tabel RBAC & bidang |
| `npm run seed` | Buat admin awal dari `.env` (dengan peran `admin`) |
| `npm run user:create -- ...` | Tambah pengguna (peran harus sudah ada) |
| `npm run client:create -- ...` | Tambah/perbarui klien OIDC |
| `npm run totp:reset -- --email <email>` | Reset paksa 2FA pengguna; seluruh sesi dicabut |
| `npm run dev` | Jalankan server dengan watch |
| `npm start` | Jalankan server produksi |

Contoh reset 2FA pengguna yang kehilangan perangkat:

```bash
npm run totp:reset -- --email staf@example.com
# atau berdasarkan id:
npm run totp:reset -- --id 3
```

Setelah reset, pengguna bisa login dengan password lalu mendaftarkan ulang autentikator di `/account`.

## Deploy produksi (ringkas)

- Deploy folder `sso/` sebagai aplikasi Node terpisah di cPanel, startup file `passenger.cjs`, Node 22 LTS+.
- Di root aplikasi `sso/`, jalankan `npm ci --omit=dev`, lalu `npm run migrate` dan `npm run seed` sesuai kebutuhan.
- Isi `.env` produksi:
  - `NODE_ENV=production`
  - `PORT` sesuai aplikasi Passenger (Passenger biasanya mengatur port sendiri)
  - `SSO_PUBLIC_URL=https://asfrzn.web.id/sso`
  - `SSO_TRUST_PROXY=1`
  - `DB_*` sesuai database cPanel dan `DB_TIMEZONE=Z`
  - `SSO_COOKIE_SECRET` dan `SSO_ENCRYPTION_KEY` acak, stabil, dan berbeda dari lokal
- Daftarkan redirect URI produksi di klien, misalnya:
  `https://www.asfrzn.web.id/siprima/auth/sso/callback`
- Jangan hapus atau menimpa `sso/data/jwks.json` saat deploy; file ini berisi kunci penandatangan ID token. Folder `data/` harus dapat ditulis proses Node.
- Jangan mengganti `SSO_ENCRYPTION_KEY` setelah ada secret TOTP/klien terenkripsi di database.

## Keamanan yang sudah diterapkan

- Cookie SSO host-only (`Path=/sso`, tanpa `Domain`), `HttpOnly`, `SameSite=Lax`, `Secure` saat HTTPS.
- CSRF double-submit untuk form web, form admin, dan interaksi OIDC.
- RBAC terpusat fleksibel + berbasis bidang: peran global dan peran khusus bidang, bidang nonaktif tidak masuk klaim, peran sistem `admin` selalu global dan terlindungi; admin aktif terakhir tidak dapat dinonaktifkan atau dicabut peran admin-nya.
- Sesi disimpan sebagai hash SHA-256 di database; cookie berisi token acak.
- Secret TOTP dan secret klien dienkripsi AES-256-GCM.
- Kode pemulihan disimpan sebagai hash dan sekali pakai; TOTP dilindungi anti-replay per time-step.
- Rate limit login (per IP + email) dan verifikasi OTP.
- PKCE S256 diwajibkan untuk semua klien; redirect URI hanya dari registry database.
- Halaman HTML memakai escaping dan CSP tanpa script inline.
