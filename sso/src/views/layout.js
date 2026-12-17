import { env } from '../config/env.js';

const GAYA = `
:root {
  --bg: #eef3f6;
  --bg2: #dfeaf0;
  --kartu: #ffffff;
  --teks: #14232e;
  --teduh: #5a6b78;
  --garis: #d5e0e7;
  --utama: #0b6e4f;
  --utama-gelap: #08553c;
  --bahaya: #b42318;
  --bahaya-gelap: #8f1b12;
  --info-bg: #e7f4ef;
  --galat-bg: #fdecea;
  --galat-garis: #f4b8b2;
  --sukses-bg: #e8f6ef;
  --sukses-garis: #9bd3b8;
  --radius: 14px;
  --bayang: 0 18px 45px rgba(20, 45, 60, .12);
}
* { box-sizing: border-box; }
html { -webkit-text-size-adjust: 100%; }
body {
  margin: 0;
  min-height: 100vh;
  font-family: "Segoe UI", system-ui, -apple-system, Roboto, Arial, sans-serif;
  color: var(--teks);
  background:
    radial-gradient(1100px 500px at 8% -10%, #cfe6df 0%, transparent 60%),
    radial-gradient(900px 500px at 110% 110%, #cbdbe8 0%, transparent 55%),
    var(--bg);
  display: flex;
  flex-direction: column;
  align-items: center;
  padding: 28px 16px 36px;
  line-height: 1.5;
}
.kepala {
  width: 100%;
  max-width: 520px;
  display: flex;
  align-items: center;
  justify-content: space-between;
  margin-bottom: 14px;
  padding: 0 4px;
}
.merek {
  display: flex;
  align-items: center;
  gap: 10px;
  font-weight: 700;
  font-size: 1.05rem;
  color: #0d3b32;
  text-decoration: none;
  letter-spacing: .01em;
}
.logo {
  width: 34px;
  height: 34px;
  border-radius: 10px;
  background: linear-gradient(145deg, #0b6e4f, #0f8a63);
  color: #fff;
  display: grid;
  place-items: center;
  font-weight: 800;
  font-size: .95rem;
  box-shadow: 0 6px 14px rgba(11, 110, 79, .28);
}
.kepala .kecil { font-size: .78rem; color: var(--teduh); }
main.kartu {
  width: 100%;
  max-width: 520px;
  background: var(--kartu);
  border: 1px solid rgba(213, 224, 231, .9);
  border-radius: var(--radius);
  box-shadow: var(--bayang);
  padding: 28px 28px 26px;
}
main.kartu.lebar { max-width: 620px; }
main.kartu.sempit { max-width: 440px; }
h1 {
  font-size: 1.45rem;
  line-height: 1.25;
  margin: 0 0 6px;
  letter-spacing: -.01em;
}
h1 + .sub { margin-top: 0; }
p { margin: 0 0 14px; }
p.sub, .sub { color: var(--teduh); font-size: .93rem; }
label {
  display: block;
  font-size: .86rem;
  font-weight: 600;
  color: #2c3e4a;
  margin: 14px 0 5px;
}
input[type="email"], input[type="password"], input[type="text"] {
  width: 100%;
  height: 44px;
  padding: 0 12px;
  border: 1px solid #c3d2db;
  border-radius: 9px;
  font: inherit;
  font-size: 1rem;
  background: #fff;
  color: var(--teks);
  transition: border-color .15s, box-shadow .15s;
}
input:focus {
  outline: none;
  border-color: var(--utama);
  box-shadow: 0 0 0 3px rgba(11, 110, 79, .15);
}
button, .btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 8px;
  min-height: 42px;
  padding: 0 18px;
  border-radius: 9px;
  border: 1px solid transparent;
  background: var(--utama);
  color: #fff;
  font: inherit;
  font-weight: 600;
  font-size: .95rem;
  text-decoration: none;
  cursor: pointer;
  transition: background .15s, border-color .15s, transform .05s;
}
button:hover, .btn:hover { background: var(--utama-gelap); }
button:active, .btn:active { transform: translateY(1px); }
button.penuh { width: 100%; margin-top: 18px; }
button.sekunder, .btn.sekunder {
  background: #f1f5f8;
  color: #263845;
  border-color: #c9d6de;
}
button.sekunder:hover, .btn.sekunder:hover { background: #e5edf2; }
button.bahaya { background: var(--bahaya); }
button.bahaya:hover { background: var(--bahaya-gelap); }
button.kecil { min-height: 36px; padding: 0 13px; font-size: .87rem; }
.aksi-baris { display: flex; flex-wrap: wrap; gap: 10px; align-items: center; margin-top: 16px; }
.alert {
  border-radius: 9px;
  border: 1px solid transparent;
  padding: 10px 12px;
  font-size: .9rem;
  margin: 0 0 14px;
}
.alert.galat { background: var(--galat-bg); border-color: var(--galat-garis); color: #7a1a12; }
.alert.sukses { background: var(--sukses-bg); border-color: var(--sukses-garis); color: #145c3e; }
.alert.info { background: #eaf2f9; border-color: #c3d7e9; color: #1f425e; }
.badge {
  display: inline-flex;
  align-items: center;
  border-radius: 999px;
  padding: 2px 10px;
  font-size: .78rem;
  font-weight: 700;
  background: #eef2f5;
  color: #41515d;
}
.badge.aktif { background: #e3f5ec; color: #0b6e4f; }
.badge.nonaktif { background: #fdecea; color: #9b2c22; }
.baris-info {
  display: flex;
  justify-content: space-between;
  gap: 14px;
  padding: 10px 0;
  border-bottom: 1px solid var(--garis);
  font-size: .93rem;
}
.baris-info:last-child { border-bottom: 0; }
.baris-info span:first-child { color: var(--teduh); }
.baris-info strong { text-align: right; word-break: break-word; }
.panel {
  border: 1px solid var(--garis);
  border-radius: 11px;
  padding: 16px;
  margin-top: 18px;
  background: #fbfdfe;
}
.panel h2 { font-size: 1rem; margin: 0 0 4px; }
.panel p:last-child { margin-bottom: 0; }
.qr {
  display: flex;
  justify-content: center;
  padding: 14px;
  margin: 14px 0;
  border: 1px dashed #bfd0da;
  border-radius: 12px;
  background: #fff;
}
.qr img { width: 220px; height: 220px; image-rendering: pixelated; }
.secret {
  font-family: ui-monospace, Consolas, "Courier New", monospace;
  font-size: 1rem;
  letter-spacing: .06em;
  background: #eef4f7;
  border: 1px solid var(--garis);
  border-radius: 8px;
  padding: 9px 10px;
  word-break: break-all;
  text-align: center;
  user-select: all;
}
.kode-pemulihan {
  list-style: none;
  padding: 0;
  margin: 14px 0 0;
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 8px;
}
.kode-pemulihan li {
  font-family: ui-monospace, Consolas, "Courier New", monospace;
  font-size: .98rem;
  letter-spacing: .05em;
  text-align: center;
  background: #f2f6f8;
  border: 1px solid var(--garis);
  border-radius: 8px;
  padding: 8px 6px;
  user-select: all;
}
details.recovery { margin-top: 16px; border-top: 1px solid var(--garis); padding-top: 12px; }
details.recovery summary {
  cursor: pointer;
  color: var(--utama-gelap);
  font-weight: 600;
  font-size: .9rem;
}
details.recovery form { margin-top: 4px; }
.daftar-izin { margin: 10px 0 0; padding-left: 1.2em; }
.daftar-izin li { margin: 4px 0; }
.klien {
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 12px;
  border-radius: 10px;
  background: #f2f7f9;
  border: 1px solid var(--garis);
  margin: 12px 0 16px;
}
.klien .logo { border-radius: 8px; width: 32px; height: 32px; font-size: .85rem; }
.klien strong { display: block; font-size: .95rem; }
.klien small { color: var(--teduh); }
footer.kaki {
  width: 100%;
  max-width: 520px;
  text-align: center;
  color: #6b7c88;
  font-size: .78rem;
  margin-top: 16px;
  padding: 0 4px;
}
a.tautan { color: var(--utama-gelap); font-weight: 600; text-decoration: none; }
a.tautan:hover { text-decoration: underline; }
@media (max-width: 480px) {
  body { padding: 18px 12px 26px; }
  main.kartu { padding: 22px 18px 20px; }
  h1 { font-size: 1.3rem; }
  .kode-pemulihan { grid-template-columns: 1fr; }
}
`;

const NAMA_BRAND = 'SiPrima SSO';

// Escape semua nilai dinamis sebelum masuk ke HTML.
export const esc = (nilai) =>
  String(nilai ?? '').replace(/[&<>"']/g, (huruf) => {
    switch (huruf) {
      case '&':
        return '&amp;';
      case '<':
        return '&lt;';
      case '>':
        return '&gt;';
      case '"':
        return '&quot;';
      default:
        return '&#39;';
    }
  });

// URL internal SSO selalu menyertakan basePath (mis. /sso).
export const urlSso = (jalur = '/') => {
  const awalan = env.basePath || '';
  const teks = String(jalur || '/');
  if (!teks || teks === '/') return `${awalan}/`;
  return `${awalan}${teks.startsWith('/') ? teks : `/${teks}`}`;
};

export const renderLayout = ({ judul = NAMA_BRAND, isi = '', ukuran = '' } = {}) => `<!DOCTYPE html>
<html lang="id">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <meta name="robots" content="noindex, nofollow">
  <meta name="referrer" content="no-referrer">
  <title>${esc(judul)} · ${NAMA_BRAND}</title>
  <style>${GAYA}</style>
</head>
<body>
  <header class="kepala">
    <a class="merek" href="${esc(urlSso('/'))}">
      <span class="logo" aria-hidden="true">SSO</span>
      <span>${NAMA_BRAND}</span>
    </a>
    <span class="kecil">Akun terpadu</span>
  </header>
  <main class="kartu${ukuran ? ` ${esc(ukuran)}` : ''}">
    ${isi}
  </main>
  <footer class="kaki">Satu akun untuk SiPrima dan aplikasi internal lainnya.</footer>
</body>
</html>`;
