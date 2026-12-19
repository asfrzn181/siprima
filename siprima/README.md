# SiPrima — Agenda Surat Sekretariat Dinas

Aplikasi internal agenda surat masuk dan surat keluar. Frontend statis (HTML/CSS/ES Modules) disajikan oleh Express.js; seluruh akses data melewati API `/api` dengan **MySQL 8**. Browser tidak pernah memuat SDK, konfigurasi, atau kredensial database.

## Arsitektur

```
Browser (public/) → Express /api → route → controller → service → repository → MySQL 8
Google Apps Script → /api/cron → cron service → job registry → MySQL / storage
```

- Autentikasi: sesi opaque (cookie HttpOnly) dengan hash SHA-256 di tabel `sessions`; kata sandi bcrypt.
- Otorisasi: RBAC `admin`, `operator`, `pimpinan`, `bidang` + izin granular (`permissions`) per menu dan per tindakan (lihat, tambah, ubah, hapus, cetak/ekspor), ditegakkan di route dan service. Menu & tombol frontend mengikuti izin pengguna.
- Data: skema relasional MySQL (lihat `db/ERD.md` dan `docs/mapping-firestore-mysql.md`).
- Unggahan: multer menyimpan scan di folder privat di luar `public_html`; unduhan lewat endpoint ber-otorisasi.
- Keamanan: helmet + CSP, CORS opsional, rate limit (login & cron lebih ketat), validasi zod, CSRF double-submit, sanitasi output DOM, audit log.
- Cron: API `/api/cron` untuk Google Apps Script dengan kunci API ber-hash dan riwayat run.

## Struktur folder

```
.
├─ app.js                     # entry `node app.js`
├─ passenger.cjs              # startup file cPanel (Passenger)
├─ public/                    # hanya aset statis & halaman
│  ├─ index.html ... admin.html
│  └─ assets/{css,js,vendor}
├─ src/
│  ├─ app.js  server.js
│  ├─ config/                 # env, db (pool + transaksi), logger
│  ├─ constants/
│  ├─ routes/ controllers/ services/ repositories/
│  ├─ jobs/                   # registry job cron
│  ├─ middlewares/ validators/ utils/
├─ db/
│  ├─ migrations/             # 001_init.sql, 002_cron.sql, 003_fitur_surat.sql
│  └─ ERD.md
├─ docs/                      # audit Firebase & pemetaan ke MySQL
├─ scripts/                   # migrate, seed, audit-data
└─ tests/                     # unit, HTTP, statis, integrasi (opt-in)
```

## Prasyarat

- Node.js **20+** (cPanel: pilih versi Node 20/22).
- MySQL **8.0+** (InnoDB, `utf8mb4`).
- Tidak ada lagi dependency Firebase.

## Menjalankan lokal

```bash
cp .env.example .env      # Windows: copy .env.example .env
# isi kredensial MySQL pada .env
npm install
npm run migrate           # buat tabel
npm run seed              # peran, izin, admin, master, cron
npm run dev               # http://localhost:3000
```

Seeder membaca admin dari environment (tidak hardcoded):

```bash
ADMIN_EMAIL=admin@dinas.go.id ADMIN_PASSWORD='ubah-saya-min-8' ADMIN_NAMA='Admin SiPrima' npm run seed
```

Perintah lain:

| Perintah                        | Kegunaan                              |
| ------------------------------- | ------------------------------------- |
| `npm start`                     | jalankan server produksi              |
| `npm run dev`                   | server dengan watch                   |
| `npm run migrate`               | jalankan migrasi `up`                 |
| `npm run migrate:down`          | rollback migrasi terakhir             |
| `npm run seed`                  | seed idempoten                        |
| `npm run lint`                  | ESLint seluruh kode                   |
| `npm run format`                | Prettier                              |
| `npm test`                      | unit + HTTP + pemeriksaan statis      |
| `RUN_MYSQL_TESTS=1 npm test`    | tambah uji integrasi MySQL asli       |
| `node scripts/audit-data.js`    | laporan data read-only                |

## Konfigurasi environment

Semua konfigurasi runtime dibaca di `src/config/env.js`; koneksi database juga membaca `DB_*` di `src/config/db.js`. Variabel utama:

| Variabel                | Keterangan                                              |
| ----------------------- | ------------------------------------------------------- |
| `DB_HOST`, `DB_PORT`    | alamat MySQL (default `127.0.0.1:3306`)                 |
| `DB_USER`, `DB_PASSWORD`| kredensial MySQL                                        |
| `DB_NAME`               | nama database (default `siprima`)                       |
| `DB_SSL`                | `true` bila server MySQL mewajibkan TLS                 |
| `NODE_ENV`              | `production` di server                                  |
| `APP_BASE_URL`          | URL publik aplikasi                                     |
| `BASE_PATH`             | prefix subfolder, mis. `/siprima`; kosong = domain root |
| `SESSION_MAX_AGE_HOURS` | masa berlaku sesi (default 8 jam)                       |
| `BCRYPT_ROUNDS`         | biaya bcrypt (default 12)                               |
| `CORS_ORIGINS`          | origin dipisah koma; kosong = same-origin saja          |
| `CRON_API_KEY_HEADER`   | nama header kunci cron (default `x-cron-key`)           |
| `TOTP_ENABLED`          | kill switch autentikasi dua faktor TOTP (default `false`) |
| `TOTP_ENCRYPTION_KEY`   | kunci AES-256-GCM 32 byte (hex 64 karakter/base64); wajib saat TOTP aktif |
| `TOTP_ISSUER`           | nama penerbit di aplikasi autentikator (default `SiPrima`) |
| `TOTP_ENFORCE`          | `off`/`optional`/`admin`/`semua` (default `optional`)    |
| `SSO_ENABLED`           | aktifkan login SSO OIDC (default `false`; login lokal tetap ada) |
| `SSO_ISSUER`            | issuer SSO, mis. `http://localhost:3100/sso`            |
| `SSO_CLIENT_ID`         | client ID OIDC SiPrima                                  |
| `SSO_CLIENT_SECRET`     | client secret OIDC (dikirim via HTTP Basic saat menukar code) |
| `SSO_REDIRECT_URI`      | kosong = `APP_BASE_URL + /api/auth/sso/callback`        |
| `SSO_SCOPE`             | scope OIDC (default `openid profile email roles`)       |
| `SSO_COOKIE_SECRET`     | rahasia enkripsi cookie state/nonce/PKCE (min. 32 karakter, wajib saat SSO aktif) |
| `SSO_AUTO_PROVISION`    | buat akun lokal otomatis dari akun SSO (default `true`) |
| `SSO_TIMEOUT_MS`        | batas waktu request ke SSO (default 8000 ms)            |
| `UPLOAD_DIR`            | folder scan privat, **di luar public_html**             |
| `BACKUP_DIR`            | folder snapshot job `export_snapshot`                   |
| `LOG_DIR`               | folder log error                                        |

Lihat `.env.example` untuk daftar lengkap (rate limit, trust proxy, reset password, cron).

## Integrasi SSO OIDC (opsional)

SiPrima dapat memakai SSO terpusat di folder `../sso/` (OpenID Connect Authorization Code + PKCE S256). Integrasi **nonaktif secara default** (`SSO_ENABLED=false`); login lokal tetap tersedia dan tidak dihapus.

Cara kerja singkat:

1. Halaman login memanggil `GET /api/auth/sso/status`; tombol **Masuk dengan SSO** muncul bila `enabled: true`.
2. `GET /api/auth/sso/login` membuat `state`, `nonce`, dan PKCE verifier, menyimpannya di cookie terenkripsi AES-256-GCM (`siprima_sso_state`), lalu mengarahkan browser ke `${SSO_ISSUER}/auth`.
3. Callback `GET /api/auth/sso/callback` menukar `code` di `${SSO_ISSUER}/token`, memverifikasi ID token RS256 memakai JWKS `${SSO_ISSUER}/jwks` (`iss`, `aud`, `nonce`, `exp`, `iat`, `sub`), lalu:
   - mencari akun lokal lewat `users.sso_sub` (migrasi `016_sso.sql`), atau menautkan lewat email yang sama;
   - bila belum ada dan `SSO_AUTO_PROVISION=true`, membuat akun lokal dengan kata sandi acak (tidak diketahui pengguna; akun hanya masuk via SSO);
   - menyinkronkan nama, peran, dan bidang lokal dari klaim SSO;
   - membuat sesi SiPrima biasa (cookie `siprima_session`) lalu mengarahkan ke dashboard (atau halaman surat keluar untuk peran `bidang`).
4. Galat diarahkan kembali ke `index.html?sso_error=<kode>` dengan pesan yang mudah dipahami.

Pemetaan peran SSO ke peran lokal SiPrima (prioritas `admin` > `operator` > `pimpinan` > `bidang`):

- Peran global SSO (`roles`) berlaku untuk seluruh aplikasi.
- Bila tidak ada peran global yang dikenali, peran khusus bidang (`roles_bidang`) dipakai untuk bidang yang ada di klaim `bidang`.
- Peran `bidang` memilih kode bidang dari klaim `bidang`/`roles_bidang` yang terdaftar dan aktif di `master_bidang` SiPrima. Bila tidak ada, login ditolak dengan kode `sso_bidang`.
- Akun SSO tanpa peran yang dikenali (mis. hanya `user`) ditolak dengan kode `sso_peran`; minta admin SSO menetapkan peran.

Konfigurasi `.env` SiPrima:

```dotenv
SSO_ENABLED=true
SSO_ISSUER=http://localhost:3100/sso
SSO_CLIENT_ID=siprima
SSO_CLIENT_SECRET=<secret dari perintah client:create di folder ../sso/>
SSO_REDIRECT_URI=http://localhost:3000/api/auth/sso/callback
SSO_SCOPE=openid profile email roles
SSO_COOKIE_SECRET=<acak minimal 32 karakter>
SSO_AUTO_PROVISION=true
SSO_TIMEOUT_MS=8000
```

Kode galat callback: `sso_peran`, `sso_bidang`, `sso_akun`, `sso_email`, `sso_dibatalkan`, `sso_nonaktif`, `sso_gagal`.

Langkah mencoba lokal:

1. Jalankan migrasi SiPrima: `npm run migrate` (menambahkan kolom `users.sso_sub`).
2. Jalankan server SSO dan daftarkan klien SiPrima (dari folder `../sso/`):
   ```bash
   npm run client:create -- --id siprima --name "SiPrima" --redirect-uri http://localhost:3000/api/auth/sso/callback
   ```
   Salin `client secret` yang ditampilkan ke `SSO_CLIENT_SECRET` di `.env` SiPrima.
3. Isi konfigurasi `SSO_*` di `.env` SiPrima, lalu jalankan ulang SiPrima (`npm run dev`).
4. Buka `http://localhost:3000`, klik **Masuk dengan SSO**, masuk dengan akun SSO yang memiliki peran `admin`/`operator`/`pimpinan`/`bidang`.
5. Untuk produksi, daftarkan ulang `--redirect-uri` sesuai `APP_BASE_URL` (mis. `https://domain-anda/siprima/api/auth/sso/callback`) dan sesuaikan `SSO_ISSUER`/`SSO_REDIRECT_URI`.

Endpoint tambahan:

| Metode | Endpoint                  | Keterangan                                      |
| ------ | ------------------------- | ----------------------------------------------- |
| GET    | `/api/auth/sso/status`    | publik; `{ enabled: boolean }`                  |
| GET    | `/api/auth/sso/login`     | memulai alur OIDC (+ PKCE)                      |
| GET    | `/api/auth/sso/callback`  | menerima `code`/`state` dari SSO, membuat sesi  |

## Migrasi & seed

```bash
npm run migrate            # menerapkan semua migrasi yang belum jalan
npm run migrate:down       # rollback migrasi terakhir
npm run seed               # idempoten; aman dijalankan berulang
```

Seeder membuat:

- peran `admin`, `operator`, `pimpinan`, `bidang` dan izin granular;
- admin awal dari `ADMIN_EMAIL` / `ADMIN_PASSWORD` (minimal 8 karakter);
- master bidang awal (`SEED_BIDANG_JSON` atau `SEK`);
- master nomor awal (SK, SE, LAINNYA) — tanpa kolom format;
- pengaturan default;
- job cron dan kunci API cron `cron_api_keys` dibuat oleh admin (`role id 1` atau `admin`) (`POST /api/cron/keys`), bukan diset di env.

## API cron (Google Apps Script)

Semua endpoint di bawah `/api/cron`. Kunci dikirim lewat header `x-cron-key` (dapat diubah via `CRON_API_KEY_HEADER`). Kunci disimpan sebagai SHA-256 di `cron_api_keys`.

| Metode | Endpoint                  | Keterangan                                              |
| ------ | ------------------------- | ------------------------------------------------------- |
| GET    | `/api/cron/health`        | publik, cek status API                                  |
| GET    | `/api/cron/jobs`          | daftar job + status aktif                               |
| POST   | `/api/cron/run/:job_name` | mulai job secara async, balas `202 { run_id }`          |
| GET    | `/api/cron/runs/:run_id`  | status & hasil satu run                                 |
| GET    | `/api/cron/runs`          | riwayat; filter `?job_name=&limit=`                     |

Perilaku:

- Job berjalan di background; respons awal `202` berisi `run_id`.
- Job yang sama tidak dapat berjalan bersamaan (lock baris `cron_jobs` + status `queued/running`) → `409`.
- Job nonaktif atau kunci tidak berizin → `409` / `403`.
- Status run: `queued`, `running`, `success`, `failed`.
- Job bawaan: `cleanup_expired_reservations`, `cleanup_orphan_uploads`, `export_snapshot`, `backup_sql`, `audit_data`.

Contoh Apps Script:

```javascript
const respons = UrlFetchApp.fetch('https://domain-anda/api/cron/run/audit_data', {
  method: 'post',
  headers: { 'x-cron-key': 'KUNCI_RAHASIA' },
  muteHttpExceptions: true
});
Logger.log(respons.getContentText());
```

### Backup SQL harian -> Google Drive (job `backup_sql`)

Cron job `backup_sql` membuat dump SQL MySQL harian (`.sql`, seluruh tabel, `DROP TABLE` + `CREATE TABLE` + `INSERT`, `SET FOREIGN_KEY_CHECKS=0/1`, `SET NAMES utf8mb4`), menyimpannya lokal di `BACKUP_DIR` sebagai `siprima-backup-YYYY-MM-DD.sql`, lalu mengirimkan SQL ke **Google Apps Script web app** yang diisi di **Pengaturan -> URL Web App Apps Script**. Apps Script menyimpan file ke **Google Drive** folder `SiPrima SQL Backup`.

Kunci API cron harus mengizinkan `backup_sql` (`allowed_jobs` `cron_api_keys`, dibuat oleh admin `POST /api/cron/keys`).

Langkah:

1. `npm run migrate` untuk menambahkan `backup_sql` ke `cron_jobs` (migration `013_backup_sql.sql`).
2. Sebagai **admin** (`role id 1` atau `admin`), buat kunci API cron `cron_api_keys`: `POST /api/cron/keys` (`name`, `allowedJobs` incl. `backup_sql`, header `x-cron-key` tidak dipakai, `x-csrf-token` session). Salin `key` plaintext sekali; tidak diset di env. Kunci disimpan SHA-256.
3. Buat Apps Script dari `scripts/apps-script/SiPrimaSqlBackup.gs`, deploy sebagai **Web App**, salin **URL Web App** ke `appsScriptUrl`. Tidak ada base URL SiPrima di `.gs`.
4. Picu harian `POST /api/cron/run/backup_sql` dengan header `x-cron-key`; SiPrima membuat `.sql`, menyimpan lokal, lalu mengirim ke `doPost` yang menyimpan ke Drive.
5. Uji manual `POST /api/cron/run/backup_sql` + `x-cron-key`, lalu `GET /api/cron/runs/<run_id>`.

Catatan keamanan: backup SQL berisi data sensitif. Batasi akses Google Drive & web app, set `APPSCRIPT_SECRET` (Apps Script) dan `appsScriptSecret` di `cron_jobs.config` bila perlu, dan jangan membagikan URL.

## Deploy ke cPanel (Passenger)

1. **Upload aplikasi** ke folder di luar `public_html`, misalnya `/home/USER/siprima`.
2. **Buat aplikasi Node.js** di cPanel → _Setup Node.js App_:
   - Application root: `/home/USER/siprima`
   - Application URL: domain/subdomain aplikasi
   - Application startup file: `passenger.cjs`
   - Node version: 20 atau lebih baru
   - Jika **Application URL** memakai subfolder (mis. `domain/siprima`), set `BASE_PATH=/siprima` di Environment Variables. Tanpa ini halaman akan 404.
3. **Environment variables**: salin seluruh isi `.env` ke panel Environment Variables cPanel. Jangan mengunggah `.env` ke folder publik.
4. **Install dependency**:
   ```bash
   source /home/USER/nodevenv/siprima/20/bin/activate
   cd /home/USER/siprima
   npm ci --omit=dev
   ```
5. **Database**: buat database & user MySQL di cPanel, lalu jalankan:
   ```bash
   npm run migrate
   npm run seed
   ```
6. **Folder privat**:
   ```bash
   mkdir -p /home/USER/siprima-storage/scan /home/USER/siprima-storage/backup /home/USER/siprima-storage/logs
   chmod 750 /home/USER/siprima-storage /home/USER/siprima-storage/scan
   ```
   Pastikan `UPLOAD_DIR`, `BACKUP_DIR`, dan `LOG_DIR` menunjuk ke folder tersebut.
7. **Restart** aplikasi dari cPanel (_Restart_) atau:
   ```bash
   touch /home/USER/siprima/tmp/restart.txt
   ```
8. Buka URL aplikasi, login dengan akun admin hasil `npm run seed`.

Catatan:

- `public/` adalah satu-satunya folder yang boleh diakses langsung. Jangan menaruh `.env`, dump database, atau `storage/` di dalamnya.
- Set `TRUST_PROXY=1` agar cookie `Secure` dan rate limit bekerja di balik proxy cPanel.

## Ringkasan API

| Metode       | Endpoint                                                             | Akses                          |
| ------------ | -------------------------------------------------------------------- | ------------------------------ |
| GET          | `/api/auth/csrf`                                                     | publik (token CSRF)            |
| GET          | `/api/auth/sso/status`, `/sso/login`, `/sso/callback`                | publik (integrasi SSO OIDC)    |
| POST         | `/api/auth/login`, `/register`, `/refresh`, `/logout`                | publik/login + rate limit      |
| POST         | `/api/auth/password/forgot`, `/password/reset`                       | publik + rate limit            |
| PUT          | `/api/auth/password`                                                 | login, izin `sandi.ubah`       |
| GET          | `/api/auth/session`                                                  | login                          |
| GET/POST/PUT | `/api/surat-masuk`, `/:id`, `/:id/berkas`                            | izin `surat_masuk.*` per aksi  |
| POST         | `/api/surat-masuk/:id/disposisi`                                     | izin `surat_masuk.disposisi`   |
| POST         | `/api/surat-masuk/:id/tindak-lanjut`                                 | izin `surat_masuk.tindak_lanjut` |
| GET/POST/PUT | `/api/surat-keluar`                                                  | izin `surat_keluar.*` per aksi |
| POST         | `/api/surat-keluar/:id/{batal,koreksi,kirim,pakai-ulang-nomor,scan}` | izin `surat_keluar.*` per aksi |
| GET/POST/PUT | `/api/sk` (Surat Keputusan), `/api/se` (Surat Edaran)                | izin `sk.*` / `se.*` per aksi  |
| GET          | `/api/surat-{masuk,keluar}/export`                                   | izin `.cetak`                  |
| GET          | `/api/dashboard`, `/api/laporan/*`                                   | izin `dashboard.baca`/`laporan.baca` |
| GET/POST/PUT | `/api/users`                                                         | admin                          |
| GET          | `/api/roles`, `PUT /api/roles/:nama`                                 | admin                          |
| GET/POST/PUT | `/api/master/bidang`, `/api/master/nomor`                            | baca: login; tulis: admin      |
| GET/POST/PUT | `/api/master/asal-tujuan` (`/cari`, `/halaman`)                      | baca: login; tulis: admin      |
| GET/PUT      | `/api/pengaturan`                                                    | login; tulis: admin            |
| GET          | `/api/audit`                                                         | admin                          |
| GET          | `/api/menus`                                                         | login (dipisah per izin pengguna) |
| GET          | `/api/menus/semua`                                                   | admin + izin `menu.kelola`     |
| POST/PUT/DEL | `/api/menus`, `/api/menus/:id`                                       | admin + izin `menu.kelola`     |
| GET          | `/api/nomor/cari`, `/verifikasi`                                     | login / admin+pimpinan         |
| GET/POST     | `/api/cron/*`                                                        | kunci API cron                 |

Semua respons berbentuk:

```json
{ "status": "success|error", "message": "...", "data": null, "errors": null }
```

## Pengujian

```bash
npm run lint
npm test
```

Cakupan default:

- kontrak HTTP: 401 tanpa sesi, 403 tanpa CSRF, 400 validasi, 404, header keamanan;
- aturan akses & IDOR: matriks peran dan `bolehBacaSurat`/`bolehUbahSuratKeluar`;
- rendering nomor, pagination, serialisasi;
- registry & validator cron;
- `public/` bebas SDK/konfigurasi/rahasia Firebase dan bebas CDN;
- berkas konfigurasi Firebase lama sudah tidak ada di repo.

Uji integrasi penuh (login, CRUD surat masuk, ID palsu, 403 bidang, cron) bersifat opt-in karena menulis ke MySQL asli:

```bash
RUN_MYSQL_TESTS=1 TEST_ADMIN_EMAIL=... TEST_ADMIN_PASSWORD=... \
TEST_BIDANG_EMAIL=... TEST_BIDANG_PASSWORD=... npm test
```

## Troubleshooting

| Gejala                                                               | Penyebab & solusi                                                                                                     |
| -------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------- |
| Aplikasi 500 saat start, pesan "Konfigurasi environment tidak valid" | Variabel wajib belum diisi. Periksa panel Environment Variables cPanel lalu restart.                                  |
| `ECONNREFUSED` / `ER_ACCESS_DENIED_ERROR`                            | `DB_HOST`/`DB_USER`/`DB_PASSWORD` salah, MySQL belum jalan, atau user belum diberi akses ke `DB_NAME`.                |
| `ER_NO_SUCH_TABLE`                                                   | Migrasi belum dijalankan. Jalankan `npm run migrate`.                                                                 |
| Login selalu "Email atau kata sandi salah"                           | Admin belum di-seed, `aktif = 0`, atau kata sandi salah. Jalankan `npm run seed` dengan `ADMIN_*` yang benar.         |
| Login sukses tetapi langsung logout                                  | Cookie `Secure` tanpa HTTPS, atau `TRUST_PROXY` salah. Set `TRUST_PROXY=1` di balik proxy cPanel.                     |
| 403 "Token keamanan tidak valid"                                     | Cookie CSRF hilang/berbeda. Muat ulang halaman; pastikan domain tidak berganti antara www dan non-www.                |
| Cron 401                                                             | Header `x-cron-key` tidak dikirim atau kunci sudah dicabut. Buat kunci baru lewat seeder/DB.                          |
| Cron 409 "Job yang sama masih berjalan"                              | Tunggu run sebelumnya selesai; cek `GET /api/cron/runs?job_name=...`.                                                 |
| Unggahan gagal 413                                                   | Ukuran melebihi `MAX_UPLOAD_MB`, atau limit `post_max_size`/`upload_max_filesize` PHP/cPanel.                         |
| Scan tidak bisa diunduh                                              | `UPLOAD_DIR` berbeda setelah restart, atau `fileId` tidak ada dan `fileUrl` kosong.                                   |
| `ERR_MODULE_NOT_FOUND: Cannot find package 'express'` saat `npm run dev`/start | `node_modules` belum terpasang atau tidak lengkap. Aktifkan dulu virtualenv dari halaman **Setup Node.js App** (baris `source /home/USER/nodevenv/.../bin/activate`), lalu `cd` ke Application Root dan jalankan `npm ci`. Cek dengan `ls node_modules/express/package.json`. Jangan menjalankan `npm run dev` di server produksi. |
| URL `/siprima/` menampilkan "Halaman tidak ditemukan." | Aplikasi dipasang di subfolder tetapi `BASE_PATH` belum diisi. Set `BASE_PATH=/siprima` di Environment Variables lalu **Restart**. |
| Cookie sesi tidak tersimpan / login balik ke halaman login | Akses lewat HTTP padahal `NODE_ENV=production` (cookie `Secure` hanya dikirim via HTTPS). Aktifkan **Force HTTPS Redirect** di cPanel dan buka `https://...`. |
| "Can't acquire lock for app: public_html/siprima"                    | Ada proses lain yang masih memegang lock: `npm install`/restart sebelumnya belum selesai, atau `node src/server.js` / `npm run dev` dijalankan di Terminal dan dibiarkan hidup. Hentikan proses itu, rename file `.lock`, lalu **Restart**. Jangan pakai **Run NPM Script → start** untuk aplikasi web. |
| Setelah **Run NPM Install** muncul "check availability … content type before operation text/html … after text/html; charset=utf-8" | Ini **peringatan, bukan kegagalan**. cPanel membandingkan respons sebelum aplikasi hidup (halaman default LiteSpeed `text/html`) dengan sesudahnya (Express `text/html; charset=utf-8`). Modul sudah terpasang; klik **Restart** lalu buka URL aplikasi. |
| Passenger restart loop                                               | Cek `stderr.log` cPanel, jalankan `node src/server.js` manual untuk melihat error env.                                |
| Rate limit terlalu ketat                                             | Sesuaikan `RATE_LIMIT_MAX` / `LOGIN_RATE_LIMIT_MAX` / `CRON_RATE_LIMIT_MAX`, lalu restart.                            |

Log error ditulis ke `LOG_DIR/LOG_FILE` dan juga stderr Passenger.

## Asumsi & hal yang perlu dikonfirmasi

**Asumsi**

- Migrasi bersifat fresh: tidak ada data atau pengguna Firebase yang dipindahkan (FASE 5 dilewati).
- ID internal memakai `BIGINT UNSIGNED AUTO_INCREMENT`; `cron_runs.run_id` memakai UUID publik.
- Peran: `admin` (akses penuh), `operator`/staf (tambah & ubah menu yang diizinkan), `pimpinan`/viewer (lihat & cetak saja), `bidang` (scoping per bidang). Izin per menu dan per tindakan disimpan di tabel `permissions`/`role_permissions` dan dapat diatur di halaman **Peran & Hak Akses**.
- Navigasi bersifat dinamis: pohon menu (induk/anak) disimpan di tabel `menus`, tiap menu dipetakan ke satu izin (`menus.izin`), dan hanya menu yang izinnya dimiliki pengguna yang tampil. Menu dapat diatur di **Menu Navigasi** (izin `menu.kelola`). Setiap pengguna dapat mengganti kata sandinya sendiri di **Setting → Ganti Password** (izin `sandi.ubah`).
- Tanggal memakai datepicker Indonesia buatan sendiri (tanpa CDN); nilai ditampilkan sebagai `1 Maret 2026` dan dikirim ke API sebagai ISO.
- Unggahan scan bersifat opsional dengan dua pilihan: unggah berkas atau tempel tautan Google Drive.
- Scan baru disimpan lokal privat; field `fileUrl` tetap dipakai untuk tautan Drive lama.
- Surat Keputusan (SK) dan Surat Edaran (SE) dikelola sebagai menu & tabel tersendiri (satu tabel `surat_khusus` dengan kolom `jenis`).
- Master asal & tujuan hanya menyimpan `kode` + `nama`, dipakai sebagai saran autocomplete pada form surat masuk.
- Nomor surat dibuat lewat transaksi `letter_numbers`; reservasi kedaluwarsa otomatis. Format nomor diturunkan dari golongan (`defaultFormatGolongan`), bukan disimpan di master.
- Pimpinan bersifat baca + disposisi + ubah surat masuk, tidak membuat surat keluar.
- Tidak ada realtime (`onSnapshot`); frontend memakai refetch manual.
- Reset password tidak mengirim email; token hanya dikembalikan bila `AUTH_EXPOSE_RESET_TOKEN=true`.

**Perlu konfirmasi**

- Apakah `pimpinan` boleh mengubah/mengoreksi surat keluar (saat ini hanya batal & koreksi nomor).
- Batas ukuran scan final (default 5 MB) dan kebutuhan antivirus/scan malware.
- Retensi audit log dan kebutuhan ekspor audit.
- Apakah `appsScriptUrl` masih diperlukan setelah upload lokal (dipakai untuk tautan legacy).
- Kebijakan rotasi kunci cron dan apakah perlu endpoint admin untuk mengelola kunci.
