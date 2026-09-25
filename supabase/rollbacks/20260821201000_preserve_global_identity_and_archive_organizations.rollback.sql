BEGIN;

-- Rollback conservador da VEN-78.
-- As colunas de arquivamento e a trava contra hard delete são deliberadamente
-- preservadas: removê-las reabriria o incidente de exclusão de identidades.
-- Este rollback serve apenas para desligar as novas mutações caso o frontend e
-- as Edge Functions sejam revertidos. Aplicar somente como NOVA migration
-- compensatória e nunca executar como SQL avulso em produção.

REVOKE EXECUTE ON FUNCTION public.archive_organization(uuid, text) FROM authenticated;
REVOKE EXECUTE ON FUNCTION public.restore_archived_organization(uuid) FROM authenticated;
REVOKE EXECUTE ON FUNCTION public.remove_user_from_organization(uuid, uuid) FROM authenticated;
REVOKE EXECUTE ON FUNCTION public.update_organization_member_role(uuid, uuid, public.app_role) FROM authenticated;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_trigger
     WHERE tgname = 'trg_prevent_organization_hard_delete'
       AND NOT tgisinternal
  ) THEN
    RAISE EXCEPTION 'rollback safety check: hard-delete guard não pode ser removida';
  END IF;
END
$$;

COMMIT;
