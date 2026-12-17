// Utilitas kecil untuk CLI SSO (tanpa dependensi tambahan).
const FLAG = new Set([
  'public',
  'confidential',
  'third-party',
  'rotate-secret',
  'help',
  'bantuan'
]);

export const parseArgs = (argv = process.argv.slice(2)) => {
  const hasil = { _: [] };
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (!arg.startsWith('--')) {
      hasil._.push(arg);
      continue;
    }
    const isi = arg.slice(2);
    const posisiSama = isi.indexOf('=');
    const kunci = posisiSama === -1 ? isi : isi.slice(0, posisiSama);
    let nilai;

    if (posisiSama !== -1) {
      nilai = isi.slice(posisiSama + 1);
    } else if (FLAG.has(kunci)) {
      nilai = 'true';
    } else {
      const berikut = argv[i + 1];
      if (berikut === undefined || berikut.startsWith('--')) {
        throw new Error(`Opsi --${kunci} membutuhkan nilai.`);
      }
      nilai = berikut;
      i += 1;
    }

    if (!hasil[kunci]) hasil[kunci] = [];
    hasil[kunci].push(nilai);
  }
  return hasil;
};

export const ambil = (opsi, kunci) => {
  const daftar = opsi[kunci];
  return Array.isArray(daftar) && daftar.length ? daftar[daftar.length - 1] : undefined;
};

export const ada = (opsi, kunci) => ambil(opsi, kunci) !== undefined;

export const semua = (opsi, kunci) => (Array.isArray(opsi[kunci]) ? [...opsi[kunci]] : []);

export const validasiEmail = (nilai) => {
  const email = String(nilai || '').trim().toLowerCase();
  if (!email || email.length > 255 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    throw new Error('Email tidak valid.');
  }
  return email;
};

export const validasiClientId = (nilai) => {
  const id = String(nilai || '').trim();
  if (!/^[a-z0-9][a-z0-9._-]{1,63}$/.test(id)) {
    throw new Error('--id wajib diisi: 2-64 karakter huruf kecil, angka, titik, garis bawah, atau tanda hubung.');
  }
  return id;
};

export const validasiRedirectUri = (nilai) => {
  const teks = String(nilai || '').trim();
  if (!teks) throw new Error('Redirect URI tidak boleh kosong.');
  if (teks.includes('*')) throw new Error('Redirect URI tidak boleh mengandung wildcard.');
  let url;
  try {
    url = new URL(teks);
  } catch {
    throw new Error(`Redirect URI tidak valid: ${teks}`);
  }
  if (!['http:', 'https:'].includes(url.protocol) || !url.hostname) {
    throw new Error(`Redirect URI harus http/https absolut: ${teks}`);
  }
  if (url.username || url.password) {
    throw new Error(`Redirect URI tidak boleh memuat kredensial: ${teks}`);
  }
  if (url.hash || teks.includes('#')) {
    throw new Error(`Redirect URI tidak boleh memiliki fragment: ${teks}`);
  }
  const hostLokal = ['localhost', '127.0.0.1', '[::1]', '::1'].includes(url.hostname);
  if (url.protocol === 'http:' && !hostLokal) {
    throw new Error(`Redirect URI produksi wajib https (http hanya untuk localhost): ${teks}`);
  }
  return teks;
};

export const validasiNama = (nilai, nama = 'Nama') => {
  const teks = String(nilai || '').trim();
  if (!teks || teks.length > 150) {
    throw new Error(`${nama} wajib diisi (maksimal 150 karakter).`);
  }
  return teks;
};

export const validasiSandi = (nilai) => {
  const sandi = String(nilai || '');
  if (sandi.length < 10 || sandi.length > 200) {
    throw new Error('Kata sandi harus 10-200 karakter.');
  }
  return sandi;
};

export const arrayJson = (nilai) => {
  if (Array.isArray(nilai)) return nilai;
  try {
    const hasil = JSON.parse(nilai);
    return Array.isArray(hasil) ? hasil : [];
  } catch {
    return [];
  }
};
