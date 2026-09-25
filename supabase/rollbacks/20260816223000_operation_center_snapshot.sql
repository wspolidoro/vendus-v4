-- Contingencia exclusiva para 20260816223000_operation_center_snapshot.sql.
-- Nao executar diretamente. Se o rollback de seguranca for necessario,
-- copiar este conteudo para uma NOVA migration timestampada e aprovada.

BEGIN;

SET LOCAL lock_timeout = '5s';
SET LOCAL statement_timeout = '30s';

REVOKE ALL ON FUNCTION public.get_operation_center_snapshot(uuid) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.get_operation_center_snapshot(uuid) FROM anon;
REVOKE ALL ON FUNCTION public.get_operation_center_snapshot(uuid) FROM authenticated;
REVOKE ALL ON FUNCTION public.get_operation_center_snapshot(uuid) FROM service_role;
DROP FUNCTION IF EXISTS public.get_operation_center_snapshot(uuid);

COMMIT;
