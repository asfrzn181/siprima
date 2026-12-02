-- ============================================================
-- SiPrima - menu navigasi kunci API cron & backup SQL
-- ============================================================

-- +migrate Up

INSERT INTO menus (kunci, label, parent_id, href, izin, urutan) VALUES
  ('cron', 'Cron & Backup', (SELECT id FROM menus WHERE kunci = 'setting'), 'admin.html#cron', 'cron.key', 70);

-- +migrate Down

DELETE FROM menus WHERE kunci = 'cron';
