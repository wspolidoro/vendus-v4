BEGIN;

-- Rollback operacional da VEN-78.
-- Não executar diretamente. Se necessário, copiar este conteúdo para uma NOVA
-- migration timestampada, preservando o histórico já aplicado.
UPDATE public.platform_email_templates
SET is_active = false,
    updated_at = now()
WHERE id = 'b8e8000d-7e8a-4b91-9a08-00000000000d'::uuid
  AND slug = 'organization_access_granted';

DO $$
BEGIN
  IF EXISTS (
    SELECT 1
    FROM public.platform_email_templates
    WHERE id = 'b8e8000d-7e8a-4b91-9a08-00000000000d'::uuid
      AND slug = 'organization_access_granted'
      AND is_active
  ) THEN
    RAISE EXCEPTION 'rollback VEN-78 incompleto: template permanece ativo';
  END IF;
END
$$;

COMMIT;

-- Para reativar após o rollback, criar uma nova migration compensatória que
-- valide o mesmo pareamento UUID/slug e defina is_active = true.
