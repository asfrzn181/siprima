// Tabel responsif tanpa pustaka eksternal.
// Menambahkan label kolom ke setiap sel, lalu menyembunyikan kolom prioritas
// rendah pada layar menengah dan mengubah baris menjadi kartu pada layar kecil.

const PRIORITAS_KOLOM = Object.freeze({
  'email': 3,
  'peran': 2,
  'bidang': 3,
  'akses data': 3,
  'koleksi': 3,
  'doc id': 3,
  'waktu': 2,
  'keterangan': 3,
  'sifat': 3,
  'tujuan': 3,
  'asal': 3,
  'pembuat': 3,
  'bidang pembuat': 3,
  'induk': 3,
  'tautan': 3,
  'urutan': 3,
  'diperbarui': 3,
  'tanggal': 2,
  'tanggal surat': 2,
  'tanggal sk': 2,
  'tanggal se': 2,
  'tgl terima': 2,
  'tgl surat': 2,
  'no. agenda': 2,
  'agenda': 2,
  'no. urut': 2,
  'jenis': 2,
  'status': 2,
  'izin': 2,
  'kunci': 1,
  'kode': 1,
  'label': 1,
  'nama': 1,
  'nama tujuan': 1,
  'nama counter': 1,
  'nama klasifikasi': 1,
  'jenis masalah': 1,
  'detail': 1,
  'tahun': 1,
  'nomor terakhir': 1,
  'nilai': 1,
  'hal': 1,
  'perihal': 1,
  'tentang': 1,
  'nomor': 1,
  'nomor surat': 1,
  'no. surat': 1,
  'nomor sk': 1,
  'nomor se': 1,
  'aksi': 1
});

const normalisasi = (teks) => String(teks || '').replace(/\s+/g, ' ').trim().toLowerCase();

const prioritasKolom = (th, label) => {
  const manual = Number.parseInt(th?.dataset?.priority || '', 10);
  if (Number.isInteger(manual) && manual >= 1 && manual <= 3) return manual;
  return PRIORITAS_KOLOM[normalisasi(label)] || 1;
};

const terapkanTabel = (table) => {
  const thead = table.tHead;
  if (!thead || !thead.rows.length) return;
  const headerRow = thead.rows[thead.rows.length - 1];
  const headers = [...headerRow.cells];
  if (!headers.length) return;

  table.classList.add('tabel-responsif');
  table.closest('.table-wrap')?.classList.add('table-wrap-responsif');

  headers.forEach((th, index) => {
    const teks = String(th.textContent || '').replace(/\s+/g, ' ').trim();
    const label = teks || (index === headers.length - 1 ? 'Aksi' : `Kolom ${index + 1}`);
    const prioritas = prioritasKolom(th, label);

    th.dataset.priority = String(prioritas);
    if (!th.dataset.label) th.dataset.label = label;

    for (const tbody of table.tBodies) {
      for (const baris of tbody.rows) {
        const sel = baris.cells[index];
        if (!sel) continue;
        // Baris pesan kosong memakai colspan; jangan diberi label kolom.
        if (baris.cells.length === 1 && sel.colSpan > 1) continue;
        if (!sel.dataset.label) sel.dataset.label = label;
        if (!sel.dataset.priority) sel.dataset.priority = String(prioritas);
      }
    }
  });
};

const terapkanSemua = (root = document) => {
  root.querySelectorAll('.table-wrap table').forEach(terapkanTabel);
};

let pengamat = null;
let dijadwalkan = false;

const jadwalkan = () => {
  if (dijadwalkan) return;
  dijadwalkan = true;
  const jalan = () => {
    dijadwalkan = false;
    terapkanSemua();
  };
  if (typeof requestAnimationFrame === 'function') requestAnimationFrame(jalan);
  else setTimeout(jalan, 0);
};

export const pasangTabelResponsif = (root = document) => {
  terapkanSemua(root);
  if (pengamat) return;
  // Baris tabel dibuat dinamis oleh halaman; pantau dan beri label ulang.
  pengamat = new MutationObserver(jadwalkan);
  pengamat.observe(document.body, { childList: true, subtree: true });
};
