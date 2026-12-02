-- ============================================================
-- SiPrima - Sekretariat hanya melihat data bidangnya sendiri
-- ============================================================

-- +migrate Up

-- Bidang Sekretariat disamakan dengan bidang lain: pengguna berperan
-- "bidang" hanya melihat data (termasuk Surat Keluar) milik bidangnya.
-- Jika sebelumnya diatur "SEMUA", pengaturan dikembalikan ke "SENDIRI".
UPDATE master_bidang
SET akses_data = 'SENDIRI'
WHERE LOWER(TRIM(nama)) LIKE 'sekretariat%'
   OR kode = 'SEK';

-- +migrate Down

-- Tidak ada pembatalan: membuka kembali akses seluruh bidang bukan
-- perilaku yang diinginkan. Migrasi ini hanya menormalkan pengaturan.
SELECT 1;
