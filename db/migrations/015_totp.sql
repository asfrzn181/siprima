-- ============================================================
-- SiPrima - autentikasi dua faktor TOTP (Google Authenticator)
-- ============================================================
-- Kolom baru default 2FA nonaktif sehingga user lama tidak terputus.
-- Secret TOTP disimpan terenkripsi (AES-256-GCM) oleh aplikasi.

-- +migrate Up

ALTER TABLE users
  ADD COLUMN totp_secret_enc TEXT NULL,
  ADD COLUMN totp_enabled TINYINT(1) NOT NULL DEFAULT 0,
  ADD COLUMN totp_confirmed_at DATETIME(3) NULL,
  ADD COLUMN totp_last_step BIGINT NULL,
  ADD COLUMN totp_failed_attempts SMALLINT UNSIGNED NOT NULL DEFAULT 0,
  ADD COLUMN totp_locked_until DATETIME(3) NULL,
  ADD COLUMN totp_reset_required TINYINT(1) NOT NULL DEFAULT 0;

CREATE TABLE auth_challenges (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  user_id BIGINT UNSIGNED NOT NULL,
  token_hash CHAR(64) NOT NULL,
  purpose ENUM('login', 'enroll') NOT NULL,
  attempts TINYINT UNSIGNED NOT NULL DEFAULT 0,
  expires_at DATETIME(3) NOT NULL,
  used_at DATETIME(3) NULL,
  ip VARCHAR(45) NULL,
  user_agent VARCHAR(255) NULL,
  created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  PRIMARY KEY (id),
  UNIQUE KEY uq_auth_challenges_token (token_hash),
  KEY idx_auth_challenges_user (user_id),
  KEY idx_auth_challenges_expiry (expires_at),
  CONSTRAINT fk_auth_challenges_user FOREIGN KEY (user_id) REFERENCES users (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE totp_recovery_codes (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  user_id BIGINT UNSIGNED NOT NULL,
  code_hash CHAR(64) NOT NULL,
  used_at DATETIME(3) NULL,
  created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  PRIMARY KEY (id),
  KEY idx_totp_recovery_user (user_id),
  KEY idx_totp_recovery_code (code_hash),
  CONSTRAINT fk_totp_recovery_user FOREIGN KEY (user_id) REFERENCES users (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- +migrate Down

DROP TABLE IF EXISTS totp_recovery_codes;
DROP TABLE IF EXISTS auth_challenges;

ALTER TABLE users
  DROP COLUMN totp_reset_required,
  DROP COLUMN totp_locked_until,
  DROP COLUMN totp_failed_attempts,
  DROP COLUMN totp_last_step,
  DROP COLUMN totp_confirmed_at,
  DROP COLUMN totp_enabled,
  DROP COLUMN totp_secret_enc;
