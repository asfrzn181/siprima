# SiPrima — Monorepo

Repositori ini berisi dua aplikasi yang saling terhubung:

| Folder | Isi | Port lokal |
| --- | --- | --- |
| [`siprima/`](siprima/README.md) | Aplikasi utama SiPrima (agenda surat masuk/keluar, API, frontend statis, cron) | `3000` |
| [`sso/`](sso/README.md) | Layanan SSO OIDC terpusat (akun, RBAC, bidang, 2FA) | `3100` |

Database terpisah: SiPrima memakai `siprima`, SSO memakai `siprima_sso`.

## Menjalankan lokal

### Perintah cepat dari root

```powershell
npm start          # SiPrima (port 3000)
npm run start:sso  # SSO (port 3100)
```

Perintah lain dari root: `npm run dev`, `npm run dev:sso`, `npm test`, `npm run lint`, `npm run migrate`, `npm run seed`, `npm run sso:migrate`, `npm run sso:seed`.

### 1. SSO

```powershell
cd sso
npm install
Copy-Item .env.example .env   # isi DB_* dan kunci acak
npm run migrate
npm run seed
npm start
```

Detail konfigurasi dan klien OIDC ada di [`sso/README.md`](sso/README.md).

### 2. SiPrima

```powershell
cd siprima
npm install
Copy-Item .env.example .env   # isi DB_*, ADMIN_*, dan SSO_* bila memakai SSO
npm run migrate
npm run seed
npm start
```

Detail aplikasi, konfigurasi environment, dan integrasi SSO ada di [`siprima/README.md`](siprima/README.md).

## Alur singkat SSO + SiPrima

1. Jalankan SSO di `http://localhost:3100/sso`.
2. Daftarkan klien SiPrima dari folder `sso/`:

   ```powershell
   npm run client:create -- --id siprima --name "SiPrima" --redirect-uri http://localhost:3000/api/auth/sso/callback
   ```

3. Salin client secret ke `SSO_CLIENT_SECRET` di `siprima/.env`, set `SSO_ENABLED=true`, lalu jalankan ulang SiPrima.
4. Buka `http://localhost:3000`, gunakan tombol **Masuk dengan SSO** atau tetap login dengan akun lokal.

## Berkas bersama

- `.gitignore` — aturan abaikan untuk seluruh repo (`.env`, `node_modules/`, log, storage, data SSO).
- `LICENSE` — lisensi repositori.

> Jangan pernah meng-commit file `.env` atau rahasia lain. Setiap aplikasi memiliki `.env` sendiri dan sudah diabaikan git.
