// Pembatas laju sederhana di memori (satu proses Node). Cukup untuk SSO internal
// satu instance; state hilang saat restart.
export const buatPembatas = ({ windowMs, max }) => {
  const catatan = new Map();

  const bersihkan = (sekarang) => {
    if (catatan.size < 1000) return;
    for (const [kunci, nilai] of catatan) {
      if (nilai.reset <= sekarang) catatan.delete(kunci);
    }
  };

  const cek = (kunci) => {
    const sekarang = Date.now();
    bersihkan(sekarang);
    const id = String(kunci);
    let nilai = catatan.get(id);
    if (!nilai || nilai.reset <= sekarang) {
      nilai = { jumlah: 0, reset: sekarang + windowMs };
      catatan.set(id, nilai);
    }
    if (nilai.jumlah >= max) {
      return { boleh: false, sisaDetik: Math.max(1, Math.ceil((nilai.reset - sekarang) / 1000)) };
    }
    return { boleh: true, sisaDetik: 0 };
  };

  const tambah = (kunci) => {
    const sekarang = Date.now();
    const id = String(kunci);
    let nilai = catatan.get(id);
    if (!nilai || nilai.reset <= sekarang) {
      nilai = { jumlah: 0, reset: sekarang + windowMs };
      catatan.set(id, nilai);
    }
    nilai.jumlah += 1;
    return nilai.jumlah;
  };

  const hapus = (kunci) => {
    catatan.delete(String(kunci));
  };

  return { cek, tambah, hapus };
};
