-- VEN-74 compensating rollback.
-- Copy this file into a new timestamped migration only if the authenticated
-- transfer RPC grant must be withdrawn. Never edit or remove the applied fix.

DO $precheck$
BEGIN
  IF to_regprocedure('public.transfer_conversation_to_user(uuid,uuid,text,uuid)') IS NULL
    OR to_regprocedure('private.remix_database_contract_20260814_legacy()') IS NULL
  THEN
    RAISE EXCEPTION 'VEN-74 rollback precheck: required functions are absent';
  END IF;
END
$precheck$;

REVOKE EXECUTE ON FUNCTION public.transfer_conversation_to_user(uuid, uuid, text, uuid)
  FROM authenticated;
GRANT EXECUTE ON FUNCTION public.transfer_conversation_to_user(uuid, uuid, text, uuid)
  TO service_role;

CREATE OR REPLACE FUNCTION public.remix_database_contract()
RETURNS jsonb
LANGUAGE sql
STABLE
SECURITY INVOKER
SET search_path = ''
AS $function$
  WITH legacy AS (
    SELECT private.remix_database_contract_20260814_legacy() AS value
  ), patched AS (
    SELECT jsonb_agg(
      acl.item || jsonb_build_object(
        'anon', false,
        'authenticated', (acl.item->>'signature') = ANY (ARRAY[
          'public.accept_invitation(text, uuid)',
          'public.apply_docs_proposal(uuid)',
          'public.claim_campaign_targets(integer, integer, integer)',
          'public.create_agent_booking_guarded(uuid, uuid, uuid, text, text, text, timestamp with time zone, timestamp with time zone, text, text, text, text, boolean, text, uuid, uuid, jsonb)',
          'public.deactivate_organization(uuid, text)',
          'public.exec_finalize_campaign_targets(uuid[], text[], text[], timestamp with time zone[], uuid[], uuid[])',
          'public.finalize_invitation_acceptance(text, uuid, uuid)',
          'public.get_auth_user_id_by_email(text)',
          'public.get_or_create_meta_master_key()',
          'public.next_mia_chat_schedule_run(text, time without time zone, text, smallint[], timestamp with time zone, timestamp with time zone)',
          'public.organization_has_mia(uuid)',
          'public.pick_platform_ai_key(text, text)',
          'public.platform_health_report()',
          'public.reactivate_organization(uuid)',
          'public.release_conversation_lock_token(uuid, uuid)',
          'public.sweep_stale_voice_calls()',
          'public.try_acquire_conversation_lock(uuid, integer)',
          'public.try_acquire_conversation_lock_token(uuid, integer)',
          'public.wc_ctx_is_admin()',
          'public.wc_ctx_is_super()',
          'public.wc_ctx_org()',
          'public.wc_ctx_perm(text)',
          'public.wc_ctx_sectors()'
        ]::text[])
      ) ORDER BY acl.ordinality
    ) AS value
    FROM legacy
    CROSS JOIN LATERAL jsonb_array_elements(legacy.value->'function_acls')
      WITH ORDINALITY AS acl(item, ordinality)
  )
  SELECT jsonb_set(
    jsonb_set(legacy.value, '{function_acls}', patched.value, true),
    '{security_overlay_version}',
    to_jsonb('20260819.1'::text),
    true
  )
  FROM legacy, patched;
$function$;

REVOKE ALL ON FUNCTION public.remix_database_contract()
  FROM PUBLIC, anon, authenticated, sandbox_exec;
GRANT EXECUTE ON FUNCTION public.remix_database_contract() TO service_role;

DO $postcheck$
DECLARE
  transfer_signature constant text :=
    'public.transfer_conversation_to_user(uuid,uuid,text,uuid)';
BEGIN
  IF has_function_privilege('authenticated', transfer_signature, 'EXECUTE') THEN
    RAISE EXCEPTION 'VEN-74 rollback postcheck: authenticated EXECUTE remains enabled';
  END IF;

  IF NOT has_function_privilege('service_role', transfer_signature, 'EXECUTE') THEN
    RAISE EXCEPTION 'VEN-74 rollback postcheck: service_role EXECUTE is missing';
  END IF;

  IF public.remix_database_contract()->>'security_overlay_version' <> '20260819.1' THEN
    RAISE EXCEPTION 'VEN-74 rollback postcheck: security overlay version was not restored';
  END IF;
END
$postcheck$;
