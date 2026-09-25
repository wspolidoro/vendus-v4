BEGIN;

-- Orquestracao hibrida: propriedade de entrada dos canais e continuidade de follow-up.
--
-- PRE-CHECK SOMENTE LEITURA (opcional, antes da aplicacao):
-- SELECT organization_id, connection_type, connection_id, count(*) AS agents
--   FROM public.product_agent_connections
--  GROUP BY organization_id, connection_type, connection_id
-- HAVING count(*) > 1;
--
-- Conexoes legadas sem conflito sao promovidas automaticamente. Quando ja existe
-- conflito, nenhuma linha e escolhida silenciosamente: todas permanecem com
-- is_inbound_owner=false ate o administrador remover os vinculos excedentes e
-- salvar novamente o agente que sera o proprietario.

ALTER TABLE public.product_agent_connections
  ADD COLUMN IF NOT EXISTS is_inbound_owner boolean NOT NULL DEFAULT false;

COMMENT ON COLUMN public.product_agent_connections.is_inbound_owner IS
  'True somente para o agente que recebe novas conversas desta conexao. Especialistas roteados usam a conexao da conversa sem duplicar o vinculo.';

WITH unambiguous AS (
  SELECT organization_id, connection_type, connection_id
    FROM public.product_agent_connections
   GROUP BY organization_id, connection_type, connection_id
  HAVING count(*) = 1
)
UPDATE public.product_agent_connections pac
   SET is_inbound_owner = true
  FROM unambiguous u
 WHERE pac.organization_id = u.organization_id
   AND pac.connection_type = u.connection_type
   AND pac.connection_id = u.connection_id
   AND pac.is_inbound_owner = false;

CREATE UNIQUE INDEX IF NOT EXISTS uq_product_agent_connection_inbound_owner
  ON public.product_agent_connections (organization_id, connection_type, connection_id)
  WHERE is_inbound_owner = true;

-- Sincroniza todos os canais diretos de um agente em uma unica transacao. O
-- advisory lock serializa edicoes concorrentes da mesma organizacao e o indice
-- parcial funciona como a ultima linha de defesa.
CREATE OR REPLACE FUNCTION public.sync_agent_connection_ownership(
  p_agent_id uuid,
  p_connections jsonb
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $function$
DECLARE
  v_org_id uuid;
  v_conflict text;
BEGIN
  IF p_connections IS NULL OR jsonb_typeof(p_connections) <> 'array' THEN
    RAISE EXCEPTION 'connections_must_be_array' USING ERRCODE = '22023';
  END IF;

  SELECT organization_id
    INTO v_org_id
    FROM public.product_agents
   WHERE id = p_agent_id;

  IF v_org_id IS NULL THEN
    RAISE EXCEPTION 'agent_not_found' USING ERRCODE = 'P0002';
  END IF;

  IF auth.role() IS DISTINCT FROM 'service_role'
     AND NOT (
       public.user_belongs_to_organization(auth.uid(), v_org_id)
       AND (public.has_role(auth.uid(), 'admin'::app_role) OR public.is_super_admin(auth.uid()))
     ) THEN
    RAISE EXCEPTION 'forbidden' USING ERRCODE = '42501';
  END IF;

  PERFORM pg_advisory_xact_lock(hashtextextended(v_org_id::text || ':agent-connections', 0));

  IF EXISTS (
    SELECT 1
      FROM jsonb_to_recordset(p_connections) AS c(type text, id uuid)
     WHERE c.type NOT IN ('evolution', 'meta_whatsapp', 'instagram')
        OR c.id IS NULL
  ) THEN
    RAISE EXCEPTION 'invalid_connection' USING ERRCODE = '22023';
  END IF;

  IF EXISTS (
    SELECT 1
      FROM jsonb_to_recordset(p_connections) AS c(type text, id uuid)
     WHERE NOT (
       (c.type = 'evolution' AND EXISTS (
         SELECT 1 FROM public.evolution_instances connection
          WHERE connection.id = c.id AND connection.organization_id = v_org_id
       ))
       OR (c.type = 'meta_whatsapp' AND EXISTS (
         SELECT 1 FROM public.whatsapp_meta_connections connection
          WHERE connection.id = c.id AND connection.organization_id = v_org_id
       ))
       OR (c.type = 'instagram' AND EXISTS (
         SELECT 1 FROM public.instagram_connections connection
          WHERE connection.id = c.id AND connection.organization_id = v_org_id
       ))
     )
  ) THEN
    RAISE EXCEPTION 'connection_outside_organization' USING ERRCODE = '23503';
  END IF;

  SELECT format('%s:%s', c.type, c.id)
    INTO v_conflict
    FROM jsonb_to_recordset(p_connections) AS c(type text, id uuid)
   WHERE EXISTS (
     SELECT 1
       FROM public.product_agent_connections other
      WHERE other.organization_id = v_org_id
        AND other.connection_type = c.type
        AND other.connection_id = c.id
        AND other.agent_id <> p_agent_id
   )
   LIMIT 1;

  IF v_conflict IS NOT NULL THEN
    RAISE EXCEPTION 'connection_already_assigned:%', v_conflict USING ERRCODE = '23505';
  END IF;

  DELETE FROM public.product_agent_connections pac
   WHERE pac.agent_id = p_agent_id
     AND NOT EXISTS (
       SELECT 1
         FROM jsonb_to_recordset(p_connections) AS c(type text, id uuid)
        WHERE c.type = pac.connection_type
          AND c.id = pac.connection_id
     );

  INSERT INTO public.product_agent_connections (
    agent_id,
    connection_type,
    connection_id,
    organization_id,
    is_inbound_owner
  )
  SELECT DISTINCT p_agent_id, c.type, c.id, v_org_id, true
    FROM jsonb_to_recordset(p_connections) AS c(type text, id uuid)
  ON CONFLICT (agent_id, connection_type, connection_id)
  DO UPDATE SET is_inbound_owner = true;
END;
$function$;

REVOKE ALL ON FUNCTION public.sync_agent_connection_ownership(uuid, jsonb) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.sync_agent_connection_ownership(uuid, jsonb) TO authenticated;
GRANT EXECUTE ON FUNCTION public.sync_agent_connection_ownership(uuid, jsonb) TO service_role;

-- Mantém a configuração organizacional sincronizada mesmo quando o status do
-- agente é alterado por importação ou outro fluxo existente fora do editor.
CREATE OR REPLACE FUNCTION public.fn_sync_active_orchestrator_config()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $function$
BEGIN
  PERFORM pg_advisory_xact_lock(hashtextextended(
    COALESCE(NEW.organization_id, OLD.organization_id)::text || ':active-orchestrator',
    0
  ));

  IF TG_OP = 'DELETE' THEN
    UPDATE public.organization_orchestrator_config
       SET is_enabled = false, orchestrator_agent_id = NULL
     WHERE organization_id = OLD.organization_id
       AND orchestrator_agent_id = OLD.id;
    RETURN OLD;
  END IF;

  IF NEW.agent_type = 'orchestrator' AND NEW.is_active = true THEN
    -- A configuração sempre apontou para um único agente. Agora o estado dos
    -- cards acompanha essa verdade: quem é substituído deixa de aparecer ativo.
    UPDATE public.product_agents
       SET is_active = false
     WHERE organization_id = NEW.organization_id
       AND agent_type = 'orchestrator'
       AND id <> NEW.id
       AND is_active = true;

    INSERT INTO public.organization_orchestrator_config (
      organization_id, is_enabled, orchestrator_agent_id
    ) VALUES (
      NEW.organization_id, true, NEW.id
    )
    ON CONFLICT (organization_id)
    DO UPDATE SET is_enabled = true, orchestrator_agent_id = EXCLUDED.orchestrator_agent_id;
  ELSE
    UPDATE public.organization_orchestrator_config
       SET is_enabled = false
     WHERE organization_id = NEW.organization_id
       AND orchestrator_agent_id = NEW.id;
  END IF;

  RETURN NEW;
END;
$function$;

DROP TRIGGER IF EXISTS trg_sync_active_orchestrator_config ON public.product_agents;
CREATE TRIGGER trg_sync_active_orchestrator_config
AFTER INSERT OR UPDATE OR DELETE
ON public.product_agents
FOR EACH ROW
EXECUTE FUNCTION public.fn_sync_active_orchestrator_config();

-- A resposta do visitante encerra a regua de silencio. Ela nao deve adiar a
-- proxima tentativa; uma nova regua so pode nascer depois de uma nova mensagem
-- normal do agente e de um novo periodo de silencio.
CREATE OR REPLACE FUNCTION public.fn_cancel_agent_followup_on_visitor_reply()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $function$
DECLARE
  v_lead_id uuid;
BEGIN
  IF NEW.sender_type <> 'visitor' OR NEW.direction <> 'inbound' THEN
    RETURN NEW;
  END IF;

  SELECT lead_id
    INTO v_lead_id
    FROM public.webchat_conversations
   WHERE id = NEW.conversation_id;

  IF v_lead_id IS NULL THEN
    RETURN NEW;
  END IF;

  UPDATE public.ai_outreach_queue
     SET status = 'replied',
         ruler_closed = true,
         followup_enabled = false,
         next_followup_at = NULL,
         processing_started_at = NULL,
         last_interaction_at = now(),
         error_message = NULL
   WHERE lead_id = v_lead_id
     AND followup_kind = 'agent_silence'
     AND status IN ('pending', 'scheduled', 'sent', 'processing')
     AND ruler_closed = false;

  RETURN NEW;
EXCEPTION WHEN OTHERS THEN
  RAISE WARNING 'fn_cancel_agent_followup_on_visitor_reply error: %', SQLERRM;
  RETURN NEW;
END;
$function$;

DO $postcheck$
BEGIN
  IF EXISTS (
    SELECT 1
      FROM public.product_agent_connections
     WHERE is_inbound_owner = true
     GROUP BY organization_id, connection_type, connection_id
    HAVING count(*) > 1
  ) THEN
    RAISE EXCEPTION 'post-check: multiple inbound owners for one connection';
  END IF;

  IF NOT EXISTS (
    SELECT 1
      FROM pg_proc
     WHERE proname = 'sync_agent_connection_ownership'
       AND pg_function_is_visible(oid)
  ) THEN
    RAISE EXCEPTION 'post-check: sync_agent_connection_ownership was not created';
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_trigger
     WHERE tgname = 'trg_sync_active_orchestrator_config'
       AND NOT tgisinternal
  ) THEN
    RAISE EXCEPTION 'post-check: orchestrator config trigger was not created';
  END IF;
END;
$postcheck$;

-- ROLLBACK: copiar o arquivo versionado
-- supabase/rollbacks/20260901120000_orchestrator_channel_ownership_and_followup_route.rollback.sql
-- para uma NOVA migration timestampada. Nunca editar esta migration apos aplicada.

COMMIT;