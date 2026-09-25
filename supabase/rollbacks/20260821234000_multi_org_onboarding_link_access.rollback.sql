-- Rollback compensatório da autorização multiempresa dos links de implantação.
-- ATENÇÃO: restaura a limitação anterior que exige a empresa do link como
-- contexto ativo em profiles.organization_id.

BEGIN;

CREATE OR REPLACE FUNCTION public.validate_onboarding_token(
  _token text,
  _session_token text DEFAULT NULL,
  _ip text DEFAULT NULL,
  _ua text DEFAULT NULL
) RETURNS TABLE(
  submission_id uuid,
  organization_id uuid,
  payload jsonb,
  status text,
  session_token text
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = 'public', 'extensions'
AS $function$
DECLARE
  _link public.organization_onboarding_links%ROWTYPE;
  _legacy public.onboarding_submissions%ROWTYPE;
  _org public.organizations%ROWTYPE;
  _user_org uuid;
  _hash text;
  _resolved_id uuid;
  _resolved_org uuid;
  _resolved_payload jsonb := '{}'::jsonb;
  _resolved_status text := 'draft';
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'auth_required';
  END IF;
  IF NOT (
    public.has_role(auth.uid(), 'manager')
    OR public.has_role(auth.uid(), 'admin')
    OR public.has_role(auth.uid(), 'super_admin')
  ) THEN
    RAISE EXCEPTION 'forbidden';
  END IF;
  IF _token IS NULL OR length(_token) < 20 THEN
    RAISE EXCEPTION 'invalid_token';
  END IF;

  SELECT link.* INTO _link
    FROM public.organization_onboarding_links link
   WHERE link.link_key = _token;

  IF _link.id IS NOT NULL THEN
    _resolved_id := _link.id;
    _resolved_org := _link.organization_id;
  ELSE
    _hash := encode(extensions.digest(_token, 'sha256'), 'hex');
    SELECT submission.* INTO _legacy
      FROM public.onboarding_submissions submission
     WHERE submission.token_hash = _hash;

    IF _legacy.id IS NULL THEN RAISE EXCEPTION 'invalid_token'; END IF;
    IF _legacy.revoked_at IS NOT NULL THEN RAISE EXCEPTION 'link_revoked'; END IF;
    IF _legacy.expires_at IS NOT NULL AND _legacy.expires_at < now() THEN
      RAISE EXCEPTION 'expired_token';
    END IF;
    IF _legacy.status NOT IN ('draft', 'submitted', 'applied') THEN
      RAISE EXCEPTION 'expired_token';
    END IF;

    _resolved_id := _legacy.id;
    _resolved_org := _legacy.organization_id;
    _resolved_payload := _legacy.payload;
    _resolved_status := _legacy.status;
  END IF;

  SELECT organization.* INTO _org
    FROM public.organizations organization
   WHERE organization.id = _resolved_org;
  IF _org.id IS NULL THEN RAISE EXCEPTION 'org_not_found'; END IF;
  IF _org.status IS DISTINCT FROM 'active' THEN RAISE EXCEPTION 'org_inactive'; END IF;

  SELECT profile.organization_id INTO _user_org
    FROM public.profiles profile
   WHERE profile.id = auth.uid();
  IF _user_org IS NULL OR _user_org <> _resolved_org THEN
    RAISE EXCEPTION 'wrong_organization';
  END IF;

  IF _org.onboarding_completed_at IS NOT NULL OR _org.onboarding_locked THEN
    _resolved_status := 'applied';
  END IF;

  RETURN QUERY SELECT
    _resolved_id,
    _resolved_org,
    _resolved_payload,
    _resolved_status,
    NULL::text;
END;
$function$;

REVOKE ALL ON FUNCTION public.validate_onboarding_token(text, text, text, text)
  FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.validate_onboarding_token(text, text, text, text)
  TO authenticated;

COMMIT;
