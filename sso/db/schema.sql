-- ============================================================================
-- SiPrima SSO - skema database MySQL 8 (database: siprima_sso)
-- Idempoten: aman dijalankan berulang dengan `npm run migrate`.
-- ============================================================================

CREATE TABLE IF NOT EXISTS sso_users (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  email VARCHAR(255) NOT NULL,
  name VARCHAR(150) NOT NULL,
  password_hash VARCHAR(255) NOT NULL,
  role VARCHAR(50) NOT NULL DEFAULT 'user',
  email_verified TINYINT(1) NOT NULL DEFAULT 1,
  aktif TINYINT(1) NOT NULL DEFAULT 1,
  totp_enabled TINYINT(1) NOT NULL DEFAULT 0,
  totp_secret_enc TEXT NULL,
  totp_pending_enc TEXT NULL,
  totp_last_step BIGINT NULL,
  totp_failed_attempts INT NOT NULL DEFAULT 0,
  totp_locked_until DATETIME(3) NULL,
  totp_reset_required TINYINT(1) NOT NULL DEFAULT 0,
  last_login_at DATETIME(3) NULL,
  created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  updated_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
  PRIMARY KEY (id),
  UNIQUE KEY uq_sso_users_email (email)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- RBAC terpusat. `sso_users.role` dipertahankan sebagai peran utama/legacy,
-- sedangkan keanggotaan peran yang sebenarnya ada di sso_user_roles.
CREATE TABLE IF NOT EXISTS sso_roles (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  slug VARCHAR(50) NOT NULL,
  name VARCHAR(100) NOT NULL,
  description VARCHAR(255) NULL,
  is_system TINYINT(1) NOT NULL DEFAULT 0,
  created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  updated_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
  PRIMARY KEY (id),
  UNIQUE KEY uq_sso_roles_slug (slug)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS sso_permissions (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  slug VARCHAR(100) NOT NULL,
  name VARCHAR(150) NOT NULL,
  app VARCHAR(50) NOT NULL DEFAULT 'sso',
  description VARCHAR(255) NULL,
  created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  updated_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
  PRIMARY KEY (id),
  UNIQUE KEY uq_sso_permissions_slug (slug),
  KEY idx_sso_permissions_app (app)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS sso_user_roles (
  user_id BIGINT UNSIGNED NOT NULL,
  role_id BIGINT UNSIGNED NOT NULL,
  created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  PRIMARY KEY (user_id, role_id),
  KEY idx_sso_user_roles_role (role_id),
  CONSTRAINT fk_sso_user_roles_user FOREIGN KEY (user_id) REFERENCES sso_users (id) ON DELETE CASCADE,
  CONSTRAINT fk_sso_user_roles_role FOREIGN KEY (role_id) REFERENCES sso_roles (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS sso_role_permissions (
  role_id BIGINT UNSIGNED NOT NULL,
  permission_id BIGINT UNSIGNED NOT NULL,
  created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  PRIMARY KEY (role_id, permission_id),
  KEY idx_sso_role_permissions_permission (permission_id),
  CONSTRAINT fk_sso_role_permissions_role FOREIGN KEY (role_id) REFERENCES sso_roles (id) ON DELETE CASCADE,
  CONSTRAINT fk_sso_role_permissions_permission FOREIGN KEY (permission_id) REFERENCES sso_permissions (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- RBAC berbasis bidang: master bidang, keanggotaan bidang pengguna, dan
-- penugasan peran yang dibatasi pada bidang tertentu.
CREATE TABLE IF NOT EXISTS sso_bidang (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  kode VARCHAR(40) NOT NULL,
  nama VARCHAR(150) NOT NULL,
  description VARCHAR(255) NULL,
  aktif TINYINT(1) NOT NULL DEFAULT 1,
  created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  updated_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
  PRIMARY KEY (id),
  UNIQUE KEY uq_sso_bidang_kode (kode),
  KEY idx_sso_bidang_aktif_nama (aktif, nama)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS sso_user_bidang (
  user_id BIGINT UNSIGNED NOT NULL,
  bidang_id BIGINT UNSIGNED NOT NULL,
  created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  PRIMARY KEY (user_id, bidang_id),
  KEY idx_sso_user_bidang_bidang (bidang_id),
  CONSTRAINT fk_sso_user_bidang_user FOREIGN KEY (user_id) REFERENCES sso_users (id) ON DELETE CASCADE,
  CONSTRAINT fk_sso_user_bidang_bidang FOREIGN KEY (bidang_id) REFERENCES sso_bidang (id) ON DELETE RESTRICT
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS sso_user_role_bidang (
  user_id BIGINT UNSIGNED NOT NULL,
  role_id BIGINT UNSIGNED NOT NULL,
  bidang_id BIGINT UNSIGNED NOT NULL,
  created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  PRIMARY KEY (user_id, role_id, bidang_id),
  KEY idx_sso_user_role_bidang_role (role_id),
  KEY idx_sso_user_role_bidang_bidang (bidang_id),
  CONSTRAINT fk_sso_user_role_bidang_user FOREIGN KEY (user_id) REFERENCES sso_users (id) ON DELETE CASCADE,
  CONSTRAINT fk_sso_user_role_bidang_role FOREIGN KEY (role_id) REFERENCES sso_roles (id) ON DELETE CASCADE,
  CONSTRAINT fk_sso_user_role_bidang_bidang FOREIGN KEY (bidang_id) REFERENCES sso_bidang (id) ON DELETE RESTRICT
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS sso_recovery_codes (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  user_id BIGINT UNSIGNED NOT NULL,
  code_hash CHAR(64) NOT NULL,
  used_at DATETIME(3) NULL,
  created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  PRIMARY KEY (id),
  UNIQUE KEY uq_sso_recovery_user_hash (user_id, code_hash),
  KEY idx_sso_recovery_user (user_id, used_at),
  CONSTRAINT fk_sso_recovery_user FOREIGN KEY (user_id) REFERENCES sso_users (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS sso_sessions (
  token_hash CHAR(64) NOT NULL,
  user_id BIGINT UNSIGNED NOT NULL,
  expires_at DATETIME(3) NOT NULL,
  revoked_at DATETIME(3) NULL,
  ip VARCHAR(45) NULL,
  user_agent VARCHAR(255) NULL,
  created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  last_seen_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  PRIMARY KEY (token_hash),
  KEY idx_sso_sessions_user (user_id, expires_at),
  CONSTRAINT fk_sso_sessions_user FOREIGN KEY (user_id) REFERENCES sso_users (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS sso_challenges (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  user_id BIGINT UNSIGNED NOT NULL,
  token_hash CHAR(64) NOT NULL,
  purpose VARCHAR(20) NOT NULL DEFAULT 'login',
  attempts INT NOT NULL DEFAULT 0,
  expires_at DATETIME(3) NOT NULL,
  used_at DATETIME(3) NULL,
  ip VARCHAR(45) NULL,
  user_agent VARCHAR(255) NULL,
  created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  PRIMARY KEY (id),
  UNIQUE KEY uq_sso_challenges_token (token_hash),
  KEY idx_sso_challenges_user (user_id, purpose, expires_at),
  CONSTRAINT fk_sso_challenges_user FOREIGN KEY (user_id) REFERENCES sso_users (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS sso_clients (
  client_id VARCHAR(100) NOT NULL,
  name VARCHAR(150) NOT NULL,
  client_secret_enc TEXT NULL,
  redirect_uris JSON NOT NULL,
  post_logout_redirect_uris JSON NULL,
  grant_types JSON NOT NULL,
  response_types JSON NOT NULL,
  token_endpoint_auth_method VARCHAR(40) NOT NULL DEFAULT 'client_secret_basic',
  first_party TINYINT(1) NOT NULL DEFAULT 1,
  aktif TINYINT(1) NOT NULL DEFAULT 1,
  created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  updated_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
  PRIMARY KEY (client_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Penyimpanan generik untuk model oidc-provider (Session, Grant, Interaction,
-- AuthorizationCode, AccessToken, RefreshToken, dsb). Kolom waktu berupa epoch
-- detik agar tidak terpengaruh zona waktu database.
CREATE TABLE IF NOT EXISTS oidc_payloads (
  model VARCHAR(64) NOT NULL,
  id VARCHAR(255) NOT NULL,
  payload LONGTEXT NOT NULL,
  grant_id VARCHAR(255) NULL,
  uid VARCHAR(255) NULL,
  user_code VARCHAR(255) NULL,
  expires_at BIGINT NULL,
  consumed_at BIGINT NULL,
  PRIMARY KEY (model, id),
  KEY idx_oidc_grant (model, grant_id),
  KEY idx_oidc_uid (model, uid),
  KEY idx_oidc_user_code (model, user_code),
  KEY idx_oidc_expires (expires_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS sso_audit_logs (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  user_id BIGINT UNSIGNED NULL,
  email VARCHAR(255) NULL,
  aksi VARCHAR(64) NOT NULL,
  detail VARCHAR(500) NULL,
  ip VARCHAR(45) NULL,
  user_agent VARCHAR(255) NULL,
  created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  PRIMARY KEY (id),
  KEY idx_sso_audit_user (user_id, created_at),
  KEY idx_sso_audit_aksi (aksi, created_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ---------------------------------------------------------------------------
-- Data awal RBAC. Idempoten; aman dijalankan berulang.
-- ---------------------------------------------------------------------------
INSERT IGNORE INTO sso_roles (slug, name, description, is_system) VALUES
  ('admin', 'Administrator', 'Akses penuh ke pengelolaan SSO.', 1),
  ('user', 'Pengguna', 'Akses dasar sebagai pengguna aplikasi.', 1),
  ('operator', 'Operator', 'Peran operasional untuk aplikasi klien.', 0),
  ('pimpinan', 'Pimpinan', 'Peran pimpinan untuk aplikasi klien.', 0),
  ('bidang', 'Bidang', 'Peran unit/bidang untuk aplikasi klien.', 0);

INSERT IGNORE INTO sso_permissions (slug, name, app, description) VALUES
  ('sso.users.read', 'Melihat pengguna', 'sso', 'Melihat daftar dan detail akun SSO.'),
  ('sso.users.manage', 'Mengelola pengguna', 'sso', 'Membuat, mengubah, menonaktifkan, dan mereset akun SSO.'),
  ('sso.roles.read', 'Melihat peran & izin', 'sso', 'Melihat daftar peran dan izin SSO.'),
  ('sso.roles.manage', 'Mengelola peran & izin', 'sso', 'Membuat dan mengubah peran serta izin SSO.'),
  ('sso.bidang.read', 'Melihat bidang', 'sso', 'Melihat daftar dan detail master bidang SSO.'),
  ('sso.bidang.manage', 'Mengelola bidang', 'sso', 'Membuat, mengubah, dan menghapus master bidang SSO.');

-- Peran admin selalu dianggap memiliki semua izin di kode. Baris ini menjaga
-- tampilan jumlah izin dan kompatibilitas query RBAC biasa.
INSERT IGNORE INTO sso_role_permissions (role_id, permission_id)
SELECT r.id, p.id
FROM sso_roles r
CROSS JOIN sso_permissions p
WHERE r.slug = 'admin';

-- Migrasikan nilai role lama ke tabel peran dan keanggotaan pengguna.
INSERT IGNORE INTO sso_roles (slug, name, description, is_system)
SELECT DISTINCT u.role, u.role, 'Dibuat otomatis dari data pengguna lama.', 0
FROM sso_users u
WHERE u.role IS NOT NULL AND u.role <> '';

INSERT IGNORE INTO sso_user_roles (user_id, role_id)
SELECT u.id, r.id
FROM sso_users u
JOIN sso_roles r ON r.slug = u.role;
