DO $migration$
DECLARE
  v_definition text;
BEGIN
  SELECT pg_get_functiondef(p.oid)
  INTO v_definition
  FROM pg_proc p
  JOIN pg_namespace n ON n.oid = p.pronamespace
  WHERE n.nspname = 'public'
    AND p.proname = 'inbox_list_conversations'
    AND pg_get_function_identity_arguments(p.oid) = 'p_user_id uuid, p_tab text, p_product_ids uuid[], p_include_no_product boolean, p_sector_ids uuid[], p_include_no_sector boolean, p_assigned_user_ids uuid[], p_include_unassigned boolean, p_tag_ids uuid[], p_channel text, p_search text, p_cursor_last_message_at timestamp with time zone, p_limit integer, p_channels text[], p_evolution_ids uuid[], p_meta_ids uuid[], p_instagram_ids uuid[], p_agent_ids uuid[]';

  IF v_definition IS NULL THEN
    RAISE EXCEPTION 'inbox_list_conversations current signature not found';
  END IF;

  v_definition := replace(
    v_definition,
    'p_agent_ids uuid[] DEFAULT NULL::uuid[])',
    'p_agent_ids uuid[] DEFAULT NULL::uuid[], p_unread_only boolean DEFAULT false)'
  );
  v_definition := replace(
    v_definition,
    'AND (p_agent_ids IS NULL OR c.current_agent_id = ANY(p_agent_ids))',
    'AND (p_agent_ids IS NULL OR c.current_agent_id = ANY(p_agent_ids)) AND (NOT p_unread_only OR COALESCE(c.unread_count_agents, 0) > 0)'
  );

  DROP FUNCTION public.inbox_list_conversations(uuid,text,uuid[],boolean,uuid[],boolean,uuid[],boolean,uuid[],text,text,timestamp with time zone,integer,text[],uuid[],uuid[],uuid[],uuid[]);
  EXECUTE v_definition;
END;
$migration$;

GRANT EXECUTE ON FUNCTION public.inbox_list_conversations(uuid,text,uuid[],boolean,uuid[],boolean,uuid[],boolean,uuid[],text,text,timestamp with time zone,integer,text[],uuid[],uuid[],uuid[],uuid[],boolean) TO authenticated, service_role;

DO $migration$
DECLARE
  v_definition text;
BEGIN
  SELECT pg_get_functiondef(p.oid)
  INTO v_definition
  FROM pg_proc p
  JOIN pg_namespace n ON n.oid = p.pronamespace
  WHERE n.nspname = 'public'
    AND p.proname = 'inbox_count_conversations'
    AND pg_get_function_identity_arguments(p.oid) = 'p_user_id uuid, p_product_ids uuid[], p_include_no_product boolean, p_sector_ids uuid[], p_include_no_sector boolean, p_assigned_user_ids uuid[], p_include_unassigned boolean, p_tag_ids uuid[], p_channel text, p_search text, p_channels text[], p_evolution_ids uuid[], p_meta_ids uuid[], p_instagram_ids uuid[], p_agent_ids uuid[]';

  IF v_definition IS NULL THEN
    RAISE EXCEPTION 'inbox_count_conversations current signature not found';
  END IF;

  v_definition := replace(
    v_definition,
    'p_agent_ids uuid[] DEFAULT NULL::uuid[])',
    'p_agent_ids uuid[] DEFAULT NULL::uuid[], p_unread_only boolean DEFAULT false)'
  );
  v_definition := replace(
    v_definition,
    'AND (p_agent_ids IS NULL OR c.current_agent_id = ANY(p_agent_ids))',
    'AND (p_agent_ids IS NULL OR c.current_agent_id = ANY(p_agent_ids)) AND (NOT p_unread_only OR COALESCE(c.unread_count_agents, 0) > 0)'
  );

  DROP FUNCTION public.inbox_count_conversations(uuid,uuid[],boolean,uuid[],boolean,uuid[],boolean,uuid[],text,text,text[],uuid[],uuid[],uuid[],uuid[]);
  EXECUTE v_definition;
END;
$migration$;

GRANT EXECUTE ON FUNCTION public.inbox_count_conversations(uuid,uuid[],boolean,uuid[],boolean,uuid[],boolean,uuid[],text,text,text[],uuid[],uuid[],uuid[],uuid[],boolean) TO authenticated, service_role;