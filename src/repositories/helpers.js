const OPERATOR = Object.freeze({
  '==': '=',
  '!=': '<>',
  '>=': '>=',
  '<=': '<=',
  '>': '>',
  '<': '<'
});

// Escape karakter khusus LIKE agar kata kunci pengguna dicari apa adanya.
// Memakai '!' sebagai karakter escape agar tidak bergantung pada mode SQL
// NO_BACKSLASH_ESCAPES.
const escapeLike = (nilai) => String(nilai).replace(/[!%_]/g, (karakter) => `!${karakter}`);

// Menerjemahkan filter gaya Firestore [field, operator, nilai] menjadi SQL.
// `peta` memetakan nama field domain ke nama kolom, atau ke objek relasi
// { tabel, fk, kolom, induk } untuk operator array-contains.
export const terjemahWhere = (daftar = [], peta = {}) => {
  const bagian = [];
  const params = [];

  for (const [field, operator, nilai] of daftar) {
    if (operator === 'contains-any') {
      // field berupa daftar nama medan; satu kata kunci harus muncul pada
      // salah satu kolom. Beberapa entri contains-any digabung dengan AND.
      const kolom = (Array.isArray(field) ? field : [field]).map((nama) => {
        const tujuan = peta[nama];
        if (!tujuan || typeof tujuan !== 'string') {
          throw new Error(`Field pencarian tidak dikenal: ${nama}`);
        }
        return tujuan;
      });
      const pola = `%${escapeLike(nilai)}%`;
      bagian.push(
        `(${kolom.map((nama) => `${nama} LIKE ? ESCAPE '!'`).join(' OR ')})`
      );
      params.push(...kolom.map(() => pola));
      continue;
    }

    const target = peta[field];
    if (!target) throw new Error(`Field filter tidak dikenal: ${field}`);

    if (operator === 'array-contains') {
      bagian.push(
        `EXISTS (SELECT 1 FROM ${target.tabel} rel WHERE rel.${target.fk} = ${target.induk} AND rel.${target.kolom} = ?)`
      );
      params.push(nilai);
      continue;
    }

    const simbol = OPERATOR[operator];
    if (!simbol) throw new Error(`Operator filter tidak dikenal: ${operator}`);
    bagian.push(`${target} ${simbol} ?`);
    params.push(nilai);
  }

  return {
    sql: bagian.length ? `WHERE ${bagian.join(' AND ')}` : '',
    params
  };
};

export const kolomUrut = (field, peta, bawaan) => {
  const kolom = peta[field] || peta[bawaan];
  if (!kolom) throw new Error(`Field urutan tidak dikenal: ${field}`);
  return kolom;
};

export const arahUrut = (arah) => (String(arah).toLowerCase() === 'asc' ? 'ASC' : 'DESC');

export const batasLimit = (limit, bawaan = 100) => {
  const angka = Number(limit);
  return Number.isFinite(angka) && angka > 0 ? Math.min(Math.floor(angka), 10000) : bawaan;
};

export const jsonAtauNull = (nilai) => (nilai === undefined ? null : JSON.stringify(nilai));

export const parseJson = (nilai, bawaan = null) => {
  if (nilai === null || nilai === undefined) return bawaan;
  if (typeof nilai === 'object') return nilai;
  try {
    return JSON.parse(nilai);
  } catch {
    return bawaan;
  }
};

export const daftarId = (rows) => rows.map((row) => row.id);
