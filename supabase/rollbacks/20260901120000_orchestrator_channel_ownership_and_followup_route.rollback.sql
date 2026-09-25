BEGIN;

-- Rollback compensatorio da migration 20260901120000.
-- Este arquivo deve ser COPIADO para uma nova migration timestampada se o
-- rollback for necessario. Nao executar como SQL avulso e nao editar a migration original.
-- Agentes Orquestradores substituidos durante a vigencia da funcionalidade
-- permanecem inativos; reative manualmente pelo editor somente o agente desejado.

DROP FUNCTION IF EXISTS public.sync_agent_connection_ownership(uuid, jsonb);
DROP TRIGGER IF EXISTS trg_sync_active_orchestrator_config ON public.product_agents;
DROP FUNCTION IF EXISTS public.fn_sync_active_orchestrator_config();
DROP INDEX IF EXISTS public.uq_product_agent_connection_inbound_owner;

ALTER TABLE public.product_agent_connections
  DROP COLUMN IF EXISTS is_inbound_owner;

-- Restaura o comportamento anterior: a resposta do visitante apenas deslocava
-- a proxima tentativa da regua ainda aberta.
CREATE OR REPLACE FUNCTION public.fn_cancel_agent_followup_on_visitor_reply()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $function$
DECLARE
  v_lead_id uuid;
  v_row RECORD;
  v_intervals integer[];
  v_next_attempt int;
  v_delay_min int;
  v_next_at timestamptz;
BEGIN
  IF NEW.sender_type <> 'visitor' OR NEW.direction <> 'inbound' THEN
    RETURN NEW;
  END IF;

  SELECT lead_id INTO v_lead_id
    FROM public.webchat_conversations
   WHERE id = NEW.conversation_id;

  IF v_lead_id IS NULL THEN
    RETURN NEW;
  END IF;

  FOR v_row IN
    SELECT id, last_attempt_executed, max_followups,
           followup_intervals_minutes, ruler_closed
      FROM public.ai_outreach_queue
     WHERE lead_id = v_lead_id
       AND followup_kind = 'agent_silence'
       AND status IN ('pending', 'scheduled', 'sent', 'processing')
       AND ruler_closed = false
     FOR UPDATE
  LOOP
    v_intervals := COALESCE(NULLIF(v_row.followup_intervals_minutes, '{}'), ARRAY[15, 120, 1440]::integer[]);
    v_next_attempt := v_row.last_attempt_executed + 1;

    IF v_next_attempt > COALESCE(v_row.max_followups, array_length(v_intervals, 1)) THEN
      UPDATE public.ai_outreach_queue
         SET ruler_closed = true, status = 'completed', followup_enabled = false,
             next_followup_at = NULL, processing_started_at = NULL,
             last_interaction_at = now()
       WHERE id = v_row.id;
      CONTINUE;
    END IF;

    v_delay_min := v_intervals[v_next_attempt];
    v_next_at := now() + make_interval(mins => v_delay_min);

    UPDATE public.ai_outreach_queue
       SET status = 'sent', next_followup_at = v_next_at,
           processing_started_at = NULL, last_interaction_at = now()
     WHERE id = v_row.id;
  END LOOP;

  RETURN NEW;
EXCEPTION WHEN OTHERS THEN
  RAISE WARNING 'fn_cancel_agent_followup_on_visitor_reply error: %', SQLERRM;
  RETURN NEW;
END;
$function$;

COMMIT;
