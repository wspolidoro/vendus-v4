-- VEN-75 rollback operacional.
-- NÃO executar diretamente. Se o rollback for necessário, copie este conteúdo
-- para uma nova migration timestampada e aplique pelo executor autorizado.
-- A tabela aditiva organization_onboarding_links é preservada inerte para evitar
-- perda desnecessária de histórico; o fluxo anterior deixa de consultá-la.

BEGIN;

DROP FUNCTION IF EXISTS public.rotate_onboarding_link(uuid);

CREATE OR REPLACE FUNCTION public.create_onboarding_link(
  _organization_id uuid,
  _ttl_days integer DEFAULT 7,
  _force_reopen boolean DEFAULT false
) RETURNS TABLE(submission_id uuid, token text, expires_at timestamptz)
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = 'public', 'extensions'
AS $$
DECLARE
  _token text;
  _hash text;
  _exp timestamptz;
  _sid uuid;
  _org public.organizations%ROWTYPE;
BEGIN
  IF NOT public.has_role(auth.uid(), 'super_admin') THEN
    RAISE EXCEPTION 'forbidden';
  END IF;
  IF _ttl_days IS NULL OR _ttl_days < 1 OR _ttl_days > 30 THEN
    _ttl_days := 7;
  END IF;

  SELECT * INTO _org FROM public.organizations WHERE id = _organization_id;
  IF _org.id IS NULL THEN RAISE EXCEPTION 'org_not_found'; END IF;
  IF (_org.onboarding_completed_at IS NOT NULL OR _org.onboarding_locked) AND NOT _force_reopen THEN
    RAISE EXCEPTION 'org_already_onboarded';
  END IF;

  UPDATE public.onboarding_submissions
     SET revoked_at = now(), revoked_by = auth.uid()
   WHERE organization_id = _organization_id
     AND status IN ('draft', 'submitted')
     AND revoked_at IS NULL;

  IF _force_reopen THEN
    UPDATE public.organizations SET onboarding_locked = false WHERE id = _organization_id;
  END IF;

  _token := replace(replace(replace(
    encode(extensions.gen_random_bytes(32), 'base64'), '+', '-'), '/', '_'), '=', '');
  _hash := encode(extensions.digest(_token, 'sha256'), 'hex');
  _exp := now() + (_ttl_days || ' days')::interval;

  INSERT INTO public.onboarding_submissions(
    organization_id, token_hash, mode, status, expires_at, created_by
  ) VALUES (
    _organization_id, _hash, 'link', 'draft', _exp, auth.uid()
  ) RETURNING id INTO _sid;

  BEGIN
    INSERT INTO public.platform_audit_logs(action, actor_id, organization_id, metadata)
    VALUES (
      'onboarding_link_created', auth.uid(), _organization_id,
      jsonb_build_object('submission_id', _sid, 'ttl_days', _ttl_days, 'force_reopen', _force_reopen)
    );
  EXCEPTION WHEN OTHERS THEN NULL;
  END;

  RETURN QUERY SELECT _sid, _token, _exp;
END
$$;

REVOKE ALL ON FUNCTION public.create_onboarding_link(uuid, integer, boolean) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.create_onboarding_link(uuid, integer, boolean) TO authenticated;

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
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = 'public', 'extensions'
AS $$
DECLARE
  _hash text;
  _row public.onboarding_submissions%ROWTYPE;
  _org public.organizations%ROWTYPE;
  _new_session text;
BEGIN
  IF _token IS NULL OR length(_token) < 20 THEN RAISE EXCEPTION 'invalid_token'; END IF;

  _hash := encode(extensions.digest(_token, 'sha256'), 'hex');
  SELECT * INTO _row FROM public.onboarding_submissions WHERE token_hash = _hash;

  IF _row.id IS NULL THEN RAISE EXCEPTION 'invalid_token'; END IF;
  IF _row.revoked_at IS NOT NULL THEN RAISE EXCEPTION 'link_revoked'; END IF;
  IF _row.expires_at IS NOT NULL AND _row.expires_at < now() THEN RAISE EXCEPTION 'expired_token'; END IF;
  IF _row.status = 'applied' THEN RAISE EXCEPTION 'already_applied'; END IF;
  IF _row.status NOT IN ('draft', 'submitted') THEN RAISE EXCEPTION 'expired_token'; END IF;

  SELECT * INTO _org FROM public.organizations WHERE id = _row.organization_id;
  IF _org.id IS NULL THEN RAISE EXCEPTION 'org_not_found'; END IF;
  IF _org.onboarding_completed_at IS NOT NULL OR _org.onboarding_locked THEN
    RAISE EXCEPTION 'already_applied';
  END IF;

  IF _row.first_seen_at IS NULL THEN
    _new_session := encode(extensions.gen_random_bytes(24), 'hex');
    UPDATE public.onboarding_submissions
       SET first_seen_at = now(),
           first_seen_ip = _ip,
           first_seen_ua = _ua,
           session_token = _new_session,
           access_count = access_count + 1
     WHERE id = _row.id;
    _row.session_token := _new_session;
  ELSE
    IF _session_token IS NULL OR _session_token <> _row.session_token THEN
      RAISE EXCEPTION 'link_already_in_use';
    END IF;
    UPDATE public.onboarding_submissions
       SET access_count = access_count + 1
     WHERE id = _row.id;
  END IF;

  RETURN QUERY SELECT _row.id, _row.organization_id, _row.payload, _row.status, _row.session_token;
END
$$;

GRANT EXECUTE ON FUNCTION public.validate_onboarding_token(text, text, text, text) TO anon, authenticated;

UPDATE public.platform_email_templates
   SET description = CASE
         WHEN description = 'Link autenticado e estável para preenchimento da implantação de uma empresa.'
           THEN 'Link temporário para preenchimento da implantação de uma empresa.'
         ELSE description
       END,
       variables = CASE
         WHEN position(
           '<p style="font-size:12px;color:#94a3b8;margin-top:32px">Este link permanece válido até que o administrador o redefina.</p>'
           IN html_content
         ) > 0 AND NOT (variables ? 'expires_at')
           THEN variables || '["expires_at"]'::jsonb
         ELSE variables
       END,
       html_content = replace(
         html_content,
         '<p style="font-size:12px;color:#94a3b8;margin-top:32px">Este link permanece válido até que o administrador o redefina.</p>',
         '<p style="font-size:12px;color:#94a3b8;margin-top:32px">Este link é válido até {{expires_at}}.</p>'
       )
 WHERE slug = 'onboarding-implantacao-link';

COMMIT;
