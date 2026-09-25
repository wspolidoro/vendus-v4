-- Emergency compensating migration template for 20260818170000.
-- Do not run as ad-hoc SQL. If rollback is approved, copy this content to a new
-- timestamped migration, review it, and let the authorized Lovable executor run it.
-- This rollback reduces security and is intended only to restore service while a
-- corrected forward migration is prepared.

DROP POLICY IF EXISTS "vendus_conversation_realtime_read" ON realtime.messages;
DROP POLICY IF EXISTS "vendus_conversation_realtime_write" ON realtime.messages;

REVOKE ALL ON FUNCTION private.realtime_topic_is_authorized(text)
  FROM PUBLIC, anon, authenticated, service_role;
DROP FUNCTION IF EXISTS private.realtime_topic_is_authorized(text);

ALTER VIEW public.platform_branding_public SET (security_invoker = false);
GRANT SELECT ON TABLE public.platform_branding_public TO anon, authenticated, service_role;

DROP FUNCTION IF EXISTS public.remix_database_contract();
ALTER FUNCTION private.remix_database_contract_20260814_legacy()
  RENAME TO remix_database_contract;
ALTER FUNCTION private.remix_database_contract() SET SCHEMA public;
GRANT EXECUTE ON FUNCTION public.remix_database_contract() TO PUBLIC;

-- The hardened membership trigger is intentionally retained: reverting it would
-- recreate a confirmed privilege-escalation path and is not required for runtime
-- compatibility.
