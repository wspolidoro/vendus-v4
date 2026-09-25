CREATE OR REPLACE FUNCTION public.notify_lead_assignment()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $function$
DECLARE
  v_actor uuid := auth.uid();
  v_url text;
  v_key text;
  v_action_url text;
BEGIN
  IF NEW.assigned_to IS NULL THEN RETURN NEW; END IF;
  IF TG_OP = 'UPDATE' AND NEW.assigned_to IS NOT DISTINCT FROM OLD.assigned_to THEN RETURN NEW; END IF;
  IF v_actor IS NOT NULL AND v_actor = NEW.assigned_to THEN RETURN NEW; END IF;

  v_action_url := '/?tab=leads&lead=' || NEW.id::text;

  INSERT INTO public.notifications (user_id, organization_id, type, title, message, action_url, metadata)
  VALUES (
    NEW.assigned_to,
    NEW.organization_id,
    'opportunity',
    'Novo lead atribuído a você',
    COALESCE(NEW.name, 'Novo lead') || ' está na sua carteira.',
    v_action_url,
    jsonb_build_object('lead_id', NEW.id, 'source', 'lead_assignment')
  );

  SELECT rtrim(project_url, '/'), anon_key INTO v_url, v_key
  FROM public.platform_worker_runtime_config WHERE singleton LIMIT 1;

  IF v_url IS NOT NULL AND v_key IS NOT NULL THEN
    PERFORM net.http_post(
      url := v_url || '/functions/v1/push-dispatch',
      headers := jsonb_build_object('Content-Type','application/json','apikey',v_key,'Authorization','Bearer ' || v_key),
      body := jsonb_build_object(
        'user_ids', jsonb_build_array(NEW.assigned_to),
        'preference_key', 'push_assigned_lead',
        'title', 'Novo lead atribuído a você',
        'body', COALESCE(NEW.name, 'Novo lead') || ' está na sua carteira.',
        'url', v_action_url,
        'tag', 'lead-' || NEW.id::text,
        'organization_id', NEW.organization_id
      )
    );
  END IF;

  RETURN NEW;
EXCEPTION WHEN OTHERS THEN
  RAISE WARNING '[notify_lead_assignment] %', SQLERRM;
  RETURN NEW;
END;
$function$;

DROP TRIGGER IF EXISTS trg_notify_lead_assignment ON public.leads;
CREATE TRIGGER trg_notify_lead_assignment
AFTER INSERT OR UPDATE OF assigned_to ON public.leads
FOR EACH ROW EXECUTE FUNCTION public.notify_lead_assignment();

UPDATE public.user_permissions
SET view_all_kanban_cards = false
WHERE user_id = '80707ca2-c23d-4dea-a015-a3b3f0b456a2';