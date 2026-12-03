-- ============================================================
-- SiPrima - menu navigasi kunci API cron & backup SQL
-- ============================================================

-- +migrate Up

-- MySQL 8 menolak subquery ke tabel target pada INSERT ... VALUES, jadi
-- ambil parent_id lebih dulu lewat variabel (pola sama dengan 004_menu.sql).
SET @setting := (SELECT id FROM menus WHERE kunci = 'setting');
INSERT INTO menus (kunci, label, parent_id, href, izin, urutan) VALUES
  ('cron', 'Cron & Backup', @setting, 'admin.html#cron', 'cron.key', 70);

-- +migrate Down

DELETE FROM menus WHERE kunci = 'cron';
