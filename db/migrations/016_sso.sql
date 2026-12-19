-- ============================================================
-- SiPrima - integrasi SSO OIDC (tautan akun lokal ke sub SSO)
-- ============================================================
-- Kolom sso_sub menyimpan klaim `sub` dari SSO. NULL berarti akun lokal
-- biasa yang belum ditautkan ke SSO (login lokal tetap berjalan).

-- +migrate Up

ALTER TABLE users
  ADD COLUMN sso_sub VARCHAR(64) NULL AFTER bidang_kode,
  ADD UNIQUE KEY uq_users_sso_sub (sso_sub);

-- +migrate Down

ALTER TABLE users
  DROP INDEX uq_users_sso_sub,
  DROP COLUMN sso_sub;
