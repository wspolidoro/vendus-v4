-- CONTINGENCY ONLY. Do not execute directly.
-- If rollback is required, copy this content into a new timestamped migration.
-- The safe rollback pauses the automatic sync; it does not expose or rotate secrets.

BEGIN;

SET LOCAL lock_timeout = '5s';
SET LOCAL statement_timeout = '30s';

DO $rollback$
BEGIN
  IF to_regclass('cron.job') IS NULL THEN
    RAISE EXCEPTION 'cron_job_catalog_missing';
  END IF;

  PERFORM cron.alter_job(jobid, active := false)
  FROM cron.job
  WHERE jobname = 'marketing-sync-every-10min';

  IF NOT EXISTS (
    SELECT 1
    FROM cron.job
    WHERE jobname = 'marketing-sync-every-10min'
      AND active = false
  ) THEN
    RAISE EXCEPTION 'marketing_sync_cron_rollback_failed';
  END IF;
END;
$rollback$;

COMMIT;
