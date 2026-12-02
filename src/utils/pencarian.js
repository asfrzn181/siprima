// Pencarian teks longgar untuk daftar surat. Setiap kata pada kata kunci harus
// muncul di salah satu medan (bukan hanya di awal medan), sehingga "AISYAH"
// tetap menemukan perihal yang memuat nama tersebut di tengah kalimat.

export const normalisasiPencarian = (nilai) =>
  String(nilai ?? '')
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    // Apostrof dilebur (Fid'diyah -> fiddiyah), tanda baca lain menjadi spasi
    // sehingga "S.Mat" atau "I-Merit" tetap dapat dicari per kata.
    .replace(/['\u2019]/g, '')
    .replace(/[^a-z0-9]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

export const tokenPencarian = (kunci) =>
  [...new Set(normalisasiPencarian(kunci).split(' ').filter(Boolean))];

const ambilNilai = (item, jalur) =>
  String(jalur)
    .split('.')
    .reduce((nilai, kunci) => (nilai === null || nilai === undefined ? nilai : nilai[kunci]), item);

// `medan` dapat berupa nama properti atau jalur bertitik, mis. "dibuatOleh.nama".
export const cocokPencarian = (item, medan = [], kunci = '') => {
  const token = tokenPencarian(kunci);
  if (!token.length) return true;
  const teks = normalisasiPencarian(
    medan.map((jalur) => ambilNilai(item, jalur)).filter(Boolean).join(' ')
  );
  return token.every((kata) => teks.includes(kata));
};
