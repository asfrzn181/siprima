-- ============================================================
-- SiPrima - tambah tingkat sifat surat
-- ============================================================

-- +migrate Up

ALTER TABLE surat_masuk
  MODIFY COLUMN sifat ENUM('biasa','terbatas','rahasia','sangat_rahasia') NOT NULL DEFAULT 'biasa';

ALTER TABLE surat_keluar
  MODIFY COLUMN sifat ENUM('biasa','terbatas','rahasia','sangat_rahasia') NOT NULL DEFAULT 'biasa';

-- +migrate Down

ALTER TABLE surat_masuk
  MODIFY COLUMN sifat ENUM('biasa','rahasia') NOT NULL DEFAULT 'biasa';

ALTER TABLE surat_keluar
  MODIFY COLUMN sifat ENUM('biasa','rahasia') NOT NULL DEFAULT 'biasa';
