-- ============================================================
-- SiPrima - Bidang dapat mengekspor Excel surat masuk & keluar
-- ============================================================

-- +migrate Up

INSERT INTO permissions (name, label)
VALUES
  ('surat_masuk.cetak', 'Cetak/ekspor surat masuk'),
  ('surat_keluar.cetak', 'Cetak/ekspor surat keluar')
ON DUPLICATE KEY UPDATE label = VALUES(label);

INSERT IGNORE INTO role_permissions (role_id, permission_id)
SELECT r.id, p.id
FROM roles r
JOIN permissions p ON p.name IN ('surat_masuk.cetak', 'surat_keluar.cetak')
WHERE r.name = 'bidang';

-- +migrate Down

DELETE rp FROM role_permissions rp
JOIN roles r ON r.id = rp.role_id
JOIN permissions p ON p.id = rp.permission_id
WHERE r.name = 'bidang'
  AND p.name IN ('surat_masuk.cetak', 'surat_keluar.cetak');
