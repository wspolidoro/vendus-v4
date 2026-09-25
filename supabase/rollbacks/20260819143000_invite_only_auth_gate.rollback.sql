-- ROLLBACK DE CONTINGÊNCIA — VEN-70
-- Não executar diretamente. Se o rollback for necessário, copie este conteúdo
-- para uma NOVA migration timestampada e aplique pelo fluxo autorizado.
--
-- A função do Auth Hook passa a aceitar todos os cadastros para que a
-- configuração externa possa permanecer ativa durante a recuperação.

BEGIN;

CREATE OR REPLACE FUNCTION public.before_user_created_vendus(event jsonb)
RETURNS jsonb
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $function$
  SELECT '{}'::jsonb;
$function$;

REVOKE ALL ON FUNCTION public.before_user_created_vendus(jsonb)
  FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.before_user_created_vendus(jsonb)
  TO supabase_auth_admin;

CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $function$
BEGIN
  INSERT INTO public.profiles (id, full_name, email)
  VALUES (
    NEW.id,
    COALESCE(NEW.raw_user_meta_data ->> 'full_name', NEW.email),
    NEW.email
  )
  ON CONFLICT (id) DO NOTHING;

  INSERT INTO public.user_roles (user_id, role)
  VALUES (NEW.id, 'seller'::public.app_role)
  ON CONFLICT DO NOTHING;

  RETURN NEW;
END;
$function$;

DROP FUNCTION IF EXISTS public.get_my_pending_invitation_path();
DROP INDEX IF EXISTS public.idx_team_invitations_pending_email_normalized;

COMMIT;
