-- Rollback compensatório para 20260817171000_filter_leads_by_tags.sql.
-- Use somente após reverter o frontend que chama esta função.

BEGIN;

DROP FUNCTION IF EXISTS public.filter_leads_by_tags(uuid[], text, uuid[]);

COMMIT;
