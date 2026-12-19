// ============================================================
// SiPrima - cron harian backup SQL ke Google Apps Script -> Google Drive
// ============================================================

-- +migrate Up

INSERT IGNORE INTO cron_jobs (job_name, enabled, schedule_note, config)
VALUES ('backup_sql', 1, 'Harian 02:00', '{}');

-- +migrate Down

DELETE FROM cron_jobs WHERE job_name = 'backup_sql';
