-- ============================================================
-- 01_extensions_and_types.sql
-- Auto-generated from production database (pg_catalog)
-- ============================================================

-- Extensions
CREATE EXTENSION IF NOT EXISTS pg_cron WITH SCHEMA pg_catalog;
CREATE EXTENSION IF NOT EXISTS pg_net WITH SCHEMA extensions;
CREATE EXTENSION IF NOT EXISTS pg_stat_statements WITH SCHEMA extensions;
CREATE EXTENSION IF NOT EXISTS pg_trgm WITH SCHEMA public;
CREATE EXTENSION IF NOT EXISTS pgcrypto WITH SCHEMA extensions;
CREATE EXTENSION IF NOT EXISTS pgmq WITH SCHEMA pgmq;
CREATE EXTENSION IF NOT EXISTS supabase_vault WITH SCHEMA vault;
CREATE EXTENSION IF NOT EXISTS "uuid-ossp" WITH SCHEMA extensions;
CREATE EXTENSION IF NOT EXISTS vector WITH SCHEMA public;

-- Enum types (wrapped safely to avoid duplicate_object errors on re-run)
DO $$ BEGIN
  CREATE TYPE public.app_role AS ENUM (
    'admin',
    'manager',
    'seller',
    'super_admin'
  );
EXCEPTION WHEN duplicate_object THEN null;
END $$;

DO $$ BEGIN
  CREATE TYPE public.interaction_channel AS ENUM (
    'whatsapp',
    'email',
    'phone',
    'instagram',
    'telegram',
    'other'
  );
EXCEPTION WHEN duplicate_object THEN null;
END $$;

DO $$ BEGIN
  CREATE TYPE public.lead_temperature AS ENUM (
    'hot',
    'warm',
    'cold'
  );
EXCEPTION WHEN duplicate_object THEN null;
END $$;

DO $$ BEGIN
  CREATE TYPE public.notification_type AS ENUM (
    'cadence',
    'urgency',
    'opportunity',
    'audit',
    'system'
  );
EXCEPTION WHEN duplicate_object THEN null;
END $$;

DO $$ BEGIN
  CREATE TYPE public.product_status AS ENUM (
    'draft',
    'review',
    'published',
    'archived'
  );
EXCEPTION WHEN duplicate_object THEN null;
END $$;

DO $$ BEGIN
  CREATE TYPE public.sector_rotation_strategy AS ENUM (
    'round_robin',
    'least_busy',
    'random'
  );
EXCEPTION WHEN duplicate_object THEN null;
END $$;

DO $$ BEGIN
  CREATE TYPE public.support_ticket_priority AS ENUM (
    'low',
    'normal',
    'high',
    'urgent'
  );
EXCEPTION WHEN duplicate_object THEN null;
END $$;

DO $$ BEGIN
  CREATE TYPE public.support_ticket_status AS ENUM (
    'open',
    'in_progress',
    'resolved',
    'closed'
  );
EXCEPTION WHEN duplicate_object THEN null;
END $$;

DO $$ BEGIN
  CREATE TYPE public.task_priority AS ENUM (
    'low',
    'medium',
    'high',
    'urgent'
  );
EXCEPTION WHEN duplicate_object THEN null;
END $$;

DO $$ BEGIN
  CREATE TYPE public.task_status AS ENUM (
    'pending',
    'in_progress',
    'completed',
    'overdue'
  );
EXCEPTION WHEN duplicate_object THEN null;
END $$;

DO $$ BEGIN
  CREATE TYPE public.webchat_conversation_status AS ENUM (
    'bot_active',
    'waiting_human',
    'human_active',
    'closed'
  );
EXCEPTION WHEN duplicate_object THEN null;
END $$;
-- ============================================================
-- 02_tables.sql
-- All public tables with PK + column defaults (no FKs/UQ/CHECK yet)
-- ============================================================

CREATE TABLE public.admin_agent_messages (
  id uuid DEFAULT gen_random_uuid() NOT NULL,
  organization_id uuid NOT NULL,
  direction text NOT NULL,
  message_type text NOT NULL,
  alert_kind text,
  reference_id uuid,
  content text NOT NULL,
  whatsapp_message_id text,
  created_at timestamp with time zone DEFAULT now() NOT NULL,
  PRIMARY KEY (id)
);
CREATE TABLE public.admin_notifications (
  id uuid DEFAULT gen_random_uuid() NOT NULL,
  organization_id uuid NOT NULL,
  created_by uuid,
  type notification_type DEFAULT 'system'::notification_type,
  title text NOT NULL,
  message text,
  action_url text,
  scope text DEFAULT 'all'::text NOT NULL,
  scope_filters jsonb DEFAULT '{}'::jsonb,
  send_app boolean DEFAULT true,
  send_email boolean DEFAULT false,
  recipients_count integer DEFAULT 0,
  emails_sent integer DEFAULT 0,
  emails_failed integer DEFAULT 0,
  created_at timestamp with time zone DEFAULT now(),
  sent_at timestamp with time zone,
  PRIMARY KEY (id)
);
CREATE TABLE public.agent_action_logs (
  id uuid DEFAULT gen_random_uuid() NOT NULL,
  organization_id uuid NOT NULL,
  conversation_id uuid,
  product_id uuid,
  agent_id uuid,
  lead_id uuid,
  action_type character varying(100) NOT NULL,
  action_data jsonb DEFAULT '{}'::jsonb,
  result jsonb DEFAULT '{}'::jsonb,
  success boolean DEFAULT true NOT NULL,
  error_message text,
  created_at timestamp with time zone DEFAULT now() NOT NULL,
  PRIMARY KEY (id)
);
CREATE TABLE public.agent_activation_logs (
  id uuid DEFAULT gen_random_uuid() NOT NULL,
  organization_id uuid NOT NULL,
  product_id uuid,
  conversation_id uuid,
  lead_id uuid,
  from_agent_id uuid,
  to_agent_id uuid,
  matched_term text,
  match_type text,
  channel text,
  created_at timestamp with time zone DEFAULT now() NOT NULL,
  PRIMARY KEY (id)
);
CREATE TABLE public.agent_handoff_history (
  id uuid DEFAULT gen_random_uuid() NOT NULL,
  organization_id uuid NOT NULL,
  conversation_id uuid,
  lead_id uuid,
  from_agent_id uuid,
  to_agent_id uuid,
  to_specialist_id uuid,
  reason text,
  rule_id uuid,
  context jsonb DEFAULT '{}'::jsonb,
  created_at timestamp with time zone DEFAULT now() NOT NULL,
  PRIMARY KEY (id)
);
CREATE TABLE public.agent_post_sale_scenarios (
  id uuid DEFAULT gen_random_uuid() NOT NULL,
  organization_id uuid NOT NULL,
  name text NOT NULL,
  description text,
  trigger_event text NOT NULL,
  priority integer DEFAULT 0 NOT NULL,
  is_active boolean DEFAULT true NOT NULL,
  instruction text NOT NULL,
  links jsonb DEFAULT '[]'::jsonb NOT NULL,
  tags_to_apply text[] DEFAULT '{}'::text[] NOT NULL,
  filters jsonb DEFAULT '{}'::jsonb NOT NULL,
  created_at timestamp with time zone DEFAULT now() NOT NULL,
  updated_at timestamp with time zone DEFAULT now() NOT NULL,
  created_by uuid,
  PRIMARY KEY (id)
);
CREATE TABLE public.agent_routing_rules (
  id uuid DEFAULT gen_random_uuid() NOT NULL,
  organization_id uuid NOT NULL,
  name text NOT NULL,
  description text,
  is_active boolean DEFAULT true NOT NULL,
  priority integer DEFAULT 100 NOT NULL,
  match_stage_ids uuid[],
  match_tag_ids uuid[],
  match_product_ids uuid[],
  match_channels text[],
  match_events text[],
  deal_value_min numeric,
  deal_value_max numeric,
  target_specialist_id uuid NOT NULL,
  created_at timestamp with time zone DEFAULT now() NOT NULL,
  updated_at timestamp with time zone DEFAULT now() NOT NULL,
  match_count integer DEFAULT 0 NOT NULL,
  last_matched_at timestamp with time zone,
  PRIMARY KEY (id)
);
CREATE TABLE public.agent_safety_limits (
  organization_id uuid NOT NULL,
  max_tools_per_turn integer DEFAULT 5 NOT NULL,
  max_tool_executions_per_day integer DEFAULT 5000 NOT NULL,
  max_cost_cents_per_day integer DEFAULT 50000 NOT NULL,
  cooldown_seconds_between_same_tool integer DEFAULT 2 NOT NULL,
  created_at timestamp with time zone DEFAULT now() NOT NULL,
  updated_at timestamp with time zone DEFAULT now() NOT NULL,
  PRIMARY KEY (organization_id)
);
CREATE TABLE public.agent_specialists (
  id uuid DEFAULT gen_random_uuid() NOT NULL,
  organization_id uuid NOT NULL,
  agent_id uuid NOT NULL,
  role text NOT NULL,
  display_name text NOT NULL,
  description text,
  is_active boolean DEFAULT true NOT NULL,
  priority integer DEFAULT 100 NOT NULL,
  created_at timestamp with time zone DEFAULT now() NOT NULL,
  updated_at timestamp with time zone DEFAULT now() NOT NULL,
  PRIMARY KEY (id)
);
CREATE TABLE public.agent_tool_executions (
  id uuid DEFAULT gen_random_uuid() NOT NULL,
  organization_id uuid NOT NULL,
  agent_id uuid,
  agent_name text,
  lead_id uuid,
  conversation_id uuid,
  channel text,
  tool_name text NOT NULL,
  input jsonb DEFAULT '{}'::jsonb NOT NULL,
  output jsonb,
  success boolean DEFAULT true NOT NULL,
  error_message text,
  duration_ms integer,
  estimated_cost_cents integer DEFAULT 0,
  created_at timestamp with time zone DEFAULT now() NOT NULL,
  PRIMARY KEY (id)
);
CREATE TABLE public.agent_training_materials (
  id uuid DEFAULT gen_random_uuid() NOT NULL,
  organization_id uuid NOT NULL,
  title text NOT NULL,
  material_type text NOT NULL,
  category text DEFAULT 'general'::text NOT NULL,
  description text,
  file_url text,
  extracted_content text,
  is_active boolean DEFAULT true,
  processing_status text DEFAULT 'pending'::text,
  processing_error text,
  created_by uuid,
  created_at timestamp with time zone DEFAULT now(),
  updated_at timestamp with time zone DEFAULT now(),
  product_id uuid,
  agent_id uuid,
  PRIMARY KEY (id)
);
CREATE TABLE public.ai_audits (
  id uuid DEFAULT gen_random_uuid() NOT NULL,
  interaction_id uuid NOT NULL,
  quality_score integer,
  issues text[] DEFAULT '{}'::text[],
  suggestions text[] DEFAULT '{}'::text[],
  tone_analysis jsonb DEFAULT '{}'::jsonb,
  analyzed_at timestamp with time zone DEFAULT now() NOT NULL,
  PRIMARY KEY (id)
);
CREATE TABLE public.ai_insights (
  id uuid DEFAULT gen_random_uuid() NOT NULL,
  user_id uuid,
  product_id uuid,
  organization_id uuid,
  type text NOT NULL,
  title text NOT NULL,
  insight text NOT NULL,
  priority task_priority DEFAULT 'medium'::task_priority,
  is_dismissed boolean DEFAULT false,
  created_at timestamp with time zone DEFAULT now() NOT NULL,
  PRIMARY KEY (id)
);
CREATE TABLE public.ai_knowledge_base (
  id uuid DEFAULT gen_random_uuid() NOT NULL,
  product_id uuid NOT NULL,
  organization_id uuid NOT NULL,
  title text NOT NULL,
  content text NOT NULL,
  category text DEFAULT 'general'::text NOT NULL,
  tags text[] DEFAULT '{}'::text[],
  is_active boolean DEFAULT true,
  created_at timestamp with time zone DEFAULT now() NOT NULL,
  updated_at timestamp with time zone DEFAULT now() NOT NULL,
  PRIMARY KEY (id)
);
CREATE TABLE public.ai_outreach_queue (
  id uuid DEFAULT gen_random_uuid() NOT NULL,
  organization_id uuid NOT NULL,
  lead_id uuid NOT NULL,
  conversation_id uuid,
  product_id uuid,
  agent_id uuid,
  webhook_id uuid,
  objective text,
  extra_context text,
  lead_data jsonb DEFAULT '{}'::jsonb,
  status text DEFAULT 'pending'::text NOT NULL,
  followup_enabled boolean DEFAULT false NOT NULL,
  followup_interval_hours integer DEFAULT 24,
  max_followups integer DEFAULT 3,
  followups_sent integer DEFAULT 0 NOT NULL,
  last_outreach_at timestamp with time zone,
  next_followup_at timestamp with time zone,
  error_message text,
  created_at timestamp with time zone DEFAULT now() NOT NULL,
  followup_steps jsonb DEFAULT '[]'::jsonb,
  business_hours_start text DEFAULT '09:00'::text,
  business_hours_end text DEFAULT '18:00'::text,
  business_days integer[] DEFAULT '{1,2,3,4,5}'::integer[],
  PRIMARY KEY (id)
);
CREATE TABLE public.ai_prompt_experiments (
  id uuid DEFAULT gen_random_uuid() NOT NULL,
  organization_id uuid NOT NULL,
  name text NOT NULL,
  description text,
  agent_id uuid,
  status text DEFAULT 'draft'::text NOT NULL,
  primary_metric text DEFAULT 'score_overall'::text,
  starts_at timestamp with time zone,
  ends_at timestamp with time zone,
  created_by uuid,
  created_at timestamp with time zone DEFAULT now() NOT NULL,
  updated_at timestamp with time zone DEFAULT now() NOT NULL,
  PRIMARY KEY (id)
);
CREATE TABLE public.ai_prompt_variants (
  id uuid DEFAULT gen_random_uuid() NOT NULL,
  experiment_id uuid NOT NULL,
  organization_id uuid NOT NULL,
  label text NOT NULL,
  prompt_override text,
  prompt_mode text DEFAULT 'append'::text NOT NULL,
  weight integer DEFAULT 50 NOT NULL,
  impressions integer DEFAULT 0 NOT NULL,
  conversions integer DEFAULT 0 NOT NULL,
  total_score numeric DEFAULT 0 NOT NULL,
  evaluations_count integer DEFAULT 0 NOT NULL,
  created_at timestamp with time zone DEFAULT now() NOT NULL,
  updated_at timestamp with time zone DEFAULT now() NOT NULL,
  PRIMARY KEY (id)
);
CREATE TABLE public.ai_quality_evaluations (
  id uuid DEFAULT gen_random_uuid() NOT NULL,
  organization_id uuid NOT NULL,
  conversation_id uuid,
  agent_id uuid,
  lead_id uuid,
  evaluated_messages_count integer DEFAULT 0,
  score_overall numeric,
  score_clarity numeric,
  score_tone numeric,
  score_objectivity numeric,
  score_accuracy numeric,
  score_conversion_potential numeric,
  detected_objections jsonb DEFAULT '[]'::jsonb,
  detected_intents jsonb DEFAULT '[]'::jsonb,
  detected_issues jsonb DEFAULT '[]'::jsonb,
  summary text,
  improvement_suggestions text,
  judge_model text,
  cost_usd numeric DEFAULT 0,
  created_at timestamp with time zone DEFAULT now() NOT NULL,
  PRIMARY KEY (id)
);
CREATE TABLE public.ai_response_feedback (
  id uuid DEFAULT gen_random_uuid() NOT NULL,
  message_id uuid,
  conversation_id uuid,
  original_response text NOT NULL,
  suggested_response text NOT NULL,
  feedback_type text DEFAULT 'correction'::text,
  created_by uuid,
  organization_id uuid NOT NULL,
  created_at timestamp with time zone DEFAULT now(),
  applied_to_training boolean DEFAULT false,
  applied_at timestamp with time zone,
  PRIMARY KEY (id)
);
CREATE TABLE public.ai_router_failures (
  id uuid DEFAULT gen_random_uuid() NOT NULL,
  organization_id uuid NOT NULL,
  capability text NOT NULL,
  provider text NOT NULL,
  status_code integer,
  error_message text,
  fell_back_to text,
  created_at timestamp with time zone DEFAULT now() NOT NULL,
  PRIMARY KEY (id)
);
CREATE TABLE public.auto_notification_settings (
  id uuid DEFAULT gen_random_uuid() NOT NULL,
  organization_id uuid NOT NULL,
  stalled_lead_enabled boolean DEFAULT true,
  stalled_lead_days integer DEFAULT 3,
  goal_achieved_enabled boolean DEFAULT true,
  commission_approved_enabled boolean DEFAULT true,
  daily_report_enabled boolean DEFAULT true,
  daily_report_hour integer DEFAULT 7,
  daily_report_send_email boolean DEFAULT true,
  created_at timestamp with time zone DEFAULT now(),
  updated_at timestamp with time zone DEFAULT now(),
  admin_agent_enabled boolean DEFAULT false,
  admin_whatsapp_number text,
  admin_user_id uuid,
  daily_summary_enabled boolean DEFAULT true,
  daily_summary_hour integer DEFAULT 8,
  weekly_report_enabled boolean DEFAULT true,
  weekly_report_dow integer DEFAULT 1,
  weekly_report_hour integer DEFAULT 8,
  realtime_alerts_enabled boolean DEFAULT true,
  alert_high_value_threshold numeric DEFAULT 10000,
  alert_unattended_minutes integer DEFAULT 15,
  alert_offline_minutes integer DEFAULT 30,
  alert_agent_error_threshold integer DEFAULT 3,
  alert_meeting_changes boolean DEFAULT true,
  alert_goal_achieved boolean DEFAULT true,
  monitored_product_ids uuid[],
  summary_kpis text[] DEFAULT ARRAY['leads_created'::text, 'conversions'::text, 'pipeline_total'::text, 'meetings'::text, 'overdue_tasks'::text, 'top_sellers'::text],
  weekly_include_comparison boolean DEFAULT true,
  alert_product_volume_spike boolean DEFAULT false,
  alert_product_volume_spike_pct integer DEFAULT 50,
  alert_critical_product_idle_hours integer DEFAULT 24,
  PRIMARY KEY (id)
);
CREATE TABLE public.availability_overrides (
  id uuid DEFAULT gen_random_uuid() NOT NULL,
  user_id uuid NOT NULL,
  organization_id uuid NOT NULL,
  date date NOT NULL,
  is_available boolean DEFAULT false,
  start_time time without time zone,
  end_time time without time zone,
  reason text,
  created_at timestamp with time zone DEFAULT now(),
  PRIMARY KEY (id)
);
CREATE TABLE public.billing_history (
  id uuid DEFAULT gen_random_uuid() NOT NULL,
  organization_id uuid,
  subscription_id uuid,
  amount numeric(10,2) NOT NULL,
  status text DEFAULT 'pending'::text,
  invoice_url text,
  payment_date timestamp with time zone,
  due_date timestamp with time zone,
  description text,
  stripe_invoice_id text,
  created_at timestamp with time zone DEFAULT now(),
  PRIMARY KEY (id)
);
CREATE TABLE public.booking_event_types (
  id uuid DEFAULT gen_random_uuid() NOT NULL,
  organization_id uuid NOT NULL,
  user_id uuid NOT NULL,
  name text NOT NULL,
  slug text NOT NULL,
  description text,
  duration_minutes integer DEFAULT 30 NOT NULL,
  location_type text DEFAULT 'google_meet'::text NOT NULL,
  location_details text,
  color text DEFAULT '#3b82f6'::text,
  is_active boolean DEFAULT false,
  buffer_before integer DEFAULT 0,
  buffer_after integer DEFAULT 0,
  min_notice_hours integer DEFAULT 24,
  max_days_ahead integer DEFAULT 60,
  questions jsonb DEFAULT '[]'::jsonb,
  confirmation_message text,
  create_meet boolean DEFAULT true,
  created_at timestamp with time zone DEFAULT now(),
  updated_at timestamp with time zone DEFAULT now(),
  thank_you_title text,
  thank_you_message text,
  what_happens jsonb DEFAULT '[]'::jsonb,
  next_steps jsonb DEFAULT '[]'::jsonb,
  booking_experience text DEFAULT 'standard'::text,
  PRIMARY KEY (id)
);
CREATE TABLE public.booking_requests (
  id uuid DEFAULT gen_random_uuid() NOT NULL,
  organization_id uuid NOT NULL,
  event_type_id uuid NOT NULL,
  host_user_id uuid NOT NULL,
  calendar_event_id uuid,
  guest_name text NOT NULL,
  guest_email text NOT NULL,
  guest_phone text,
  start_time timestamp with time zone NOT NULL,
  end_time timestamp with time zone NOT NULL,
  timezone text DEFAULT 'America/Sao_Paulo'::text,
  status text DEFAULT 'confirmed'::text,
  additional_info jsonb DEFAULT '{}'::jsonb,
  cancellation_reason text,
  confirmation_token text DEFAULT encode(extensions.gen_random_bytes(16), 'hex'::text),
  lead_id uuid,
  tracking jsonb DEFAULT '{}'::jsonb,
  created_at timestamp with time zone DEFAULT now(),
  PRIMARY KEY (id)
);
CREATE TABLE public.business_holidays (
  id uuid DEFAULT gen_random_uuid() NOT NULL,
  organization_id uuid NOT NULL,
  date date NOT NULL,
  description text,
  created_at timestamp with time zone DEFAULT now() NOT NULL,
  PRIMARY KEY (id)
);
CREATE TABLE public.business_hours (
  id uuid DEFAULT gen_random_uuid() NOT NULL,
  organization_id uuid NOT NULL,
  timezone text DEFAULT 'America/Sao_Paulo'::text NOT NULL,
  schedule jsonb DEFAULT jsonb_build_object('mon', jsonb_build_array(jsonb_build_object('start', '09:00', 'end', '18:00')), 'tue', jsonb_build_array(jsonb_build_object('start', '09:00', 'end', '18:00')), 'wed', jsonb_build_array(jsonb_build_object('start', '09:00', 'end', '18:00')), 'thu', jsonb_build_array(jsonb_build_object('start', '09:00', 'end', '18:00')), 'fri', jsonb_build_array(jsonb_build_object('start', '09:00', 'end', '18:00')), 'sat', jsonb_build_array(), 'sun', jsonb_build_array()) NOT NULL,
  out_of_hours_message text DEFAULT 'Olá! No momento estamos fora do horário de atendimento. Retornaremos em breve.'::text NOT NULL,
  out_of_hours_enabled boolean DEFAULT false NOT NULL,
  created_at timestamp with time zone DEFAULT now() NOT NULL,
  updated_at timestamp with time zone DEFAULT now() NOT NULL,
  PRIMARY KEY (id)
);
CREATE TABLE public.cadence_templates (
  id uuid DEFAULT gen_random_uuid() NOT NULL,
  product_id uuid NOT NULL,
  day_number integer NOT NULL,
  title text NOT NULL,
  trigger text,
  blocks jsonb DEFAULT '[]'::jsonb,
  created_at timestamp with time zone DEFAULT now() NOT NULL,
  updated_at timestamp with time zone DEFAULT now() NOT NULL,
  PRIMARY KEY (id)
);
CREATE TABLE public.cakto_credentials (
  id uuid DEFAULT gen_random_uuid() NOT NULL,
  scope text NOT NULL,
  organization_id uuid,
  client_id text NOT NULL,
  client_secret text NOT NULL,
  scopes text[] DEFAULT ARRAY['read'::text, 'orders'::text, 'products'::text] NOT NULL,
  webhook_secret text,
  last_token text,
  token_expires_at timestamp with time zone,
  connection_status text DEFAULT 'disconnected'::text NOT NULL,
  last_sync_at timestamp with time zone,
  last_error text,
  created_at timestamp with time zone DEFAULT now() NOT NULL,
  updated_at timestamp with time zone DEFAULT now() NOT NULL,
  PRIMARY KEY (id)
);
CREATE TABLE public.cakto_orders (
  id uuid DEFAULT gen_random_uuid() NOT NULL,
  scope text NOT NULL,
  organization_id uuid,
  cakto_id text NOT NULL,
  cakto_ref_id text,
  status text NOT NULL,
  type text,
  offer_type text,
  payment_method text,
  base_amount numeric(12,2),
  discount numeric(12,2),
  amount numeric(12,2),
  coupon_code text,
  customer_name text,
  customer_email text,
  customer_phone text,
  customer_document text,
  product_cakto_id text,
  product_name text,
  product_image text,
  paid_at timestamp with time zone,
  created_at_cakto timestamp with time zone,
  raw_payload jsonb,
  synced_at timestamp with time zone DEFAULT now() NOT NULL,
  created_at timestamp with time zone DEFAULT now() NOT NULL,
  updated_at timestamp with time zone DEFAULT now() NOT NULL,
  product_id uuid,
  offer_id uuid,
  items jsonb DEFAULT '[]'::jsonb,
  provider text DEFAULT 'cakto'::text NOT NULL,
  assigned_to uuid,
  lead_id uuid,
  PRIMARY KEY (id)
);
CREATE TABLE public.cakto_recovery_config (
  id uuid DEFAULT gen_random_uuid() NOT NULL,
  organization_id uuid NOT NULL,
  is_enabled boolean DEFAULT false NOT NULL,
  recovery_agent_id uuid,
  trigger_on_abandoned boolean DEFAULT true NOT NULL,
  trigger_on_paid boolean DEFAULT true NOT NULL,
  trigger_on_refunded boolean DEFAULT false NOT NULL,
  delay_seconds integer DEFAULT 0 NOT NULL,
  cooldown_minutes integer DEFAULT 60 NOT NULL,
  created_at timestamp with time zone DEFAULT now() NOT NULL,
  updated_at timestamp with time zone DEFAULT now() NOT NULL,
  PRIMARY KEY (id)
);
CREATE TABLE public.cakto_recovery_dispatches (
  id uuid DEFAULT gen_random_uuid() NOT NULL,
  organization_id uuid NOT NULL,
  cakto_order_id uuid,
  cakto_event text NOT NULL,
  cakto_status text,
  lead_id uuid,
  agent_id uuid,
  conversation_id uuid,
  customer_phone text,
  customer_email text,
  message_sent text,
  success boolean DEFAULT false NOT NULL,
  error_message text,
  skipped_reason text,
  created_at timestamp with time zone DEFAULT now() NOT NULL,
  PRIMARY KEY (id)
);
CREATE TABLE public.calendar_events (
  id uuid DEFAULT gen_random_uuid() NOT NULL,
  organization_id uuid NOT NULL,
  user_id uuid NOT NULL,
  title text NOT NULL,
  description text,
  location text,
  event_type text DEFAULT 'meeting'::text,
  start_time timestamp with time zone NOT NULL,
  end_time timestamp with time zone NOT NULL,
  all_day boolean DEFAULT false,
  timezone text DEFAULT 'America/Sao_Paulo'::text,
  is_recurring boolean DEFAULT false,
  recurrence_rule text,
  recurrence_end_date date,
  parent_event_id uuid,
  lead_id uuid,
  product_id uuid,
  deal_id uuid,
  attendees jsonb DEFAULT '[]'::jsonb,
  status text DEFAULT 'confirmed'::text,
  reminder_minutes integer[] DEFAULT ARRAY[15, 60],
  google_event_id text,
  google_calendar_id text,
  last_synced_at timestamp with time zone,
  sync_status text DEFAULT 'local_only'::text,
  color text,
  notes text,
  metadata jsonb DEFAULT '{}'::jsonb,
  created_at timestamp with time zone DEFAULT now(),
  updated_at timestamp with time zone DEFAULT now(),
  created_by uuid,
  synced_from_google boolean DEFAULT false,
  meet_link text,
  create_meet boolean DEFAULT false,
  PRIMARY KEY (id)
);
CREATE TABLE public.capture_funnels (
  id uuid DEFAULT gen_random_uuid() NOT NULL,
  organization_id uuid NOT NULL,
  product_id uuid NOT NULL,
  name text NOT NULL,
  description text,
  slug text NOT NULL,
  status text DEFAULT 'draft'::text NOT NULL,
  flow_blocks jsonb DEFAULT '[]'::jsonb NOT NULL,
  start_block_id text,
  channels jsonb DEFAULT '{"chat": {"enabled": false, "slug_override": null}, "form": {"enabled": false, "slug_override": null}, "widget": {"enabled": false}}'::jsonb NOT NULL,
  widget_config jsonb DEFAULT '{"greeting": "Ola! Como posso ajudar?", "position": "bottom-right", "avatar_url": null, "primary_color": "#3B82F6", "allowed_domains": []}'::jsonb,
  distribution_rule text DEFAULT 'manual'::text NOT NULL,
  assigned_squad_id uuid,
  assigned_user_id uuid,
  round_robin_config jsonb DEFAULT '{"users": [], "current_index": 0}'::jsonb,
  default_temperature text DEFAULT 'warm'::text,
  default_tags text[] DEFAULT '{}'::text[],
  facebook_pixel_id text,
  google_tag_id text,
  custom_scripts jsonb DEFAULT '{"footer": "", "header": ""}'::jsonb,
  utm_capture boolean DEFAULT true,
  theme jsonb DEFAULT '{"logo_url": null, "text_color": "#FFFFFF", "font_family": "Inter", "primary_color": "#3B82F6", "show_progress": true, "background_color": "#0F172A"}'::jsonb,
  ai_enabled boolean DEFAULT true,
  ai_context text,
  total_views integer DEFAULT 0,
  total_leads integer DEFAULT 0,
  created_by uuid,
  created_at timestamp with time zone DEFAULT now(),
  updated_at timestamp with time zone DEFAULT now(),
  PRIMARY KEY (id)
);
CREATE TABLE public.catalog_sync_logs (
  id uuid DEFAULT gen_random_uuid() NOT NULL,
  organization_id uuid NOT NULL,
  product_id uuid,
  source_type text DEFAULT 'firecrawl'::text NOT NULL,
  base_url text,
  catalog_type text,
  status text DEFAULT 'running'::text NOT NULL,
  items_found integer DEFAULT 0,
  items_created integer DEFAULT 0,
  items_updated integer DEFAULT 0,
  items_failed integer DEFAULT 0,
  error_message text,
  started_at timestamp with time zone DEFAULT now() NOT NULL,
  finished_at timestamp with time zone,
  created_by uuid,
  PRIMARY KEY (id)
);
CREATE TABLE public.chat_flows (
  id uuid DEFAULT gen_random_uuid() NOT NULL,
  product_id uuid,
  organization_id uuid NOT NULL,
  name text DEFAULT 'Fluxo de Qualificação'::text NOT NULL,
  description text,
  blocks jsonb DEFAULT '[]'::jsonb NOT NULL,
  start_block_id text,
  is_active boolean DEFAULT true,
  trigger_type text DEFAULT 'always'::text,
  trigger_conditions jsonb DEFAULT '{}'::jsonb,
  collected_variables jsonb DEFAULT '[]'::jsonb,
  created_at timestamp with time zone DEFAULT now(),
  updated_at timestamp with time zone DEFAULT now(),
  created_by uuid,
  PRIMARY KEY (id)
);
CREATE TABLE public.commission_rules (
  id uuid DEFAULT gen_random_uuid() NOT NULL,
  product_id uuid NOT NULL,
  user_id uuid,
  organization_id uuid NOT NULL,
  rule_type text DEFAULT 'percentage'::text NOT NULL,
  base_value numeric DEFAULT 10 NOT NULL,
  min_value numeric DEFAULT 0,
  max_value numeric,
  applies_to text DEFAULT 'deal'::text,
  stage_id uuid,
  is_default boolean DEFAULT true,
  is_active boolean DEFAULT true,
  created_at timestamp with time zone DEFAULT now(),
  updated_at timestamp with time zone DEFAULT now(),
  PRIMARY KEY (id)
);
CREATE TABLE public.commissions (
  id uuid DEFAULT gen_random_uuid() NOT NULL,
  deal_id uuid NOT NULL,
  user_id uuid NOT NULL,
  product_id uuid NOT NULL,
  organization_id uuid NOT NULL,
  amount numeric NOT NULL,
  percentage_applied numeric,
  rule_id uuid,
  status text DEFAULT 'pending'::text,
  earned_at timestamp with time zone DEFAULT now(),
  approved_at timestamp with time zone,
  approved_by uuid,
  paid_at timestamp with time zone,
  paid_by uuid,
  notes text,
  created_at timestamp with time zone DEFAULT now(),
  PRIMARY KEY (id)
);
CREATE TABLE public.conversation_notes (
  id uuid DEFAULT gen_random_uuid() NOT NULL,
  conversation_id uuid NOT NULL,
  user_id uuid NOT NULL,
  content text NOT NULL,
  created_at timestamp with time zone DEFAULT now(),
  PRIMARY KEY (id)
);
CREATE TABLE public.conversation_transfers (
  id uuid DEFAULT gen_random_uuid() NOT NULL,
  conversation_id uuid NOT NULL,
  from_user_id uuid,
  to_user_id uuid,
  to_queue_id uuid,
  internal_note text,
  created_by uuid NOT NULL,
  created_at timestamp with time zone DEFAULT now(),
  PRIMARY KEY (id)
);
CREATE TABLE public.custom_fields (
  id uuid DEFAULT gen_random_uuid() NOT NULL,
  organization_id uuid NOT NULL,
  name text NOT NULL,
  field_key text NOT NULL,
  field_type text DEFAULT 'text'::text NOT NULL,
  description text,
  options jsonb DEFAULT '[]'::jsonb NOT NULL,
  is_active boolean DEFAULT true NOT NULL,
  created_at timestamp with time zone DEFAULT now() NOT NULL,
  updated_at timestamp with time zone DEFAULT now() NOT NULL,
  PRIMARY KEY (id)
);
CREATE TABLE public.deals (
  id uuid DEFAULT gen_random_uuid() NOT NULL,
  lead_id uuid NOT NULL,
  product_id uuid NOT NULL,
  seller_id uuid NOT NULL,
  organization_id uuid NOT NULL,
  deal_value numeric NOT NULL,
  status text DEFAULT 'won'::text,
  notes text,
  closed_at timestamp with time zone DEFAULT now(),
  created_at timestamp with time zone DEFAULT now(),
  updated_at timestamp with time zone DEFAULT now(),
  plan_name text,
  PRIMARY KEY (id)
);
CREATE TABLE public.distribution_config (
  id uuid DEFAULT gen_random_uuid() NOT NULL,
  organization_id uuid NOT NULL,
  squad_id uuid,
  method text DEFAULT 'round_robin'::text NOT NULL,
  round_robin_index integer DEFAULT 0 NOT NULL,
  auto_reassign boolean DEFAULT true NOT NULL,
  max_accept_time_minutes integer DEFAULT 5,
  created_at timestamp with time zone DEFAULT now() NOT NULL,
  updated_at timestamp with time zone DEFAULT now() NOT NULL,
  PRIMARY KEY (id)
);
CREATE TABLE public.email_send_log (
  id uuid DEFAULT gen_random_uuid() NOT NULL,
  message_id text,
  template_name text NOT NULL,
  recipient_email text NOT NULL,
  status text NOT NULL,
  error_message text,
  metadata jsonb,
  created_at timestamp with time zone DEFAULT now() NOT NULL,
  PRIMARY KEY (id)
);
CREATE TABLE public.email_send_state (
  id integer DEFAULT 1 NOT NULL,
  retry_after_until timestamp with time zone,
  batch_size integer DEFAULT 10 NOT NULL,
  send_delay_ms integer DEFAULT 200 NOT NULL,
  auth_email_ttl_minutes integer DEFAULT 15 NOT NULL,
  transactional_email_ttl_minutes integer DEFAULT 60 NOT NULL,
  updated_at timestamp with time zone DEFAULT now() NOT NULL,
  PRIMARY KEY (id)
);
CREATE TABLE public.email_templates (
  id uuid DEFAULT gen_random_uuid() NOT NULL,
  organization_id uuid NOT NULL,
  name text NOT NULL,
  slug text NOT NULL,
  subject text NOT NULL,
  html_content text NOT NULL,
  variables jsonb DEFAULT '[]'::jsonb,
  is_system boolean DEFAULT false,
  is_active boolean DEFAULT true,
  created_at timestamp with time zone DEFAULT now(),
  updated_at timestamp with time zone DEFAULT now(),
  PRIMARY KEY (id)
);
CREATE TABLE public.email_unsubscribe_tokens (
  id uuid DEFAULT gen_random_uuid() NOT NULL,
  token text NOT NULL,
  email text NOT NULL,
  created_at timestamp with time zone DEFAULT now() NOT NULL,
  used_at timestamp with time zone,
  PRIMARY KEY (id)
);
CREATE TABLE public.evolution_instances (
  id uuid DEFAULT gen_random_uuid() NOT NULL,
  organization_id uuid,
  name text NOT NULL,
  instance_id text,
  instance_token text,
  phone_number text,
  status text DEFAULT 'disconnected'::text NOT NULL,
  qr_code text,
  qr_code_updated_at timestamp with time zone,
  webhook_subscribed boolean DEFAULT false NOT NULL,
  is_default boolean DEFAULT false NOT NULL,
  last_connected_at timestamp with time zone,
  metadata jsonb DEFAULT '{}'::jsonb,
  created_at timestamp with time zone DEFAULT now() NOT NULL,
  updated_at timestamp with time zone DEFAULT now() NOT NULL,
  created_by_super_admin boolean DEFAULT false NOT NULL,
  PRIMARY KEY (id)
);
CREATE TABLE public.facebook_lead_integrations (
  id uuid DEFAULT gen_random_uuid() NOT NULL,
  organization_id uuid NOT NULL,
  product_id uuid NOT NULL,
  page_id text NOT NULL,
  page_name text,
  page_access_token text NOT NULL,
  app_secret text,
  verify_token text NOT NULL,
  field_mapping jsonb DEFAULT '{"email": "email", "full_name": "name", "phone_number": "phone"}'::jsonb,
  distribution_rule text DEFAULT 'manual'::text,
  assigned_user_id uuid,
  assigned_squad_id uuid,
  default_temperature text DEFAULT 'hot'::text,
  default_tags text[] DEFAULT '{}'::text[],
  is_active boolean DEFAULT true,
  last_lead_received_at timestamp with time zone,
  leads_count integer DEFAULT 0,
  created_at timestamp with time zone DEFAULT now(),
  updated_at timestamp with time zone DEFAULT now(),
  PRIMARY KEY (id)
);
CREATE TABLE public.facebook_lead_logs (
  id uuid DEFAULT gen_random_uuid() NOT NULL,
  integration_id uuid,
  leadgen_id text NOT NULL,
  form_id text,
  ad_id text,
  campaign_id text,
  raw_payload jsonb,
  lead_data jsonb,
  lead_id uuid,
  status text DEFAULT 'pending'::text,
  error_message text,
  processed_at timestamp with time zone,
  created_at timestamp with time zone DEFAULT now(),
  PRIMARY KEY (id)
);
CREATE TABLE public.form_blocks (
  id uuid DEFAULT gen_random_uuid() NOT NULL,
  form_id uuid NOT NULL,
  order_index integer DEFAULT 0 NOT NULL,
  block_type text NOT NULL,
  label text NOT NULL,
  description text,
  placeholder text,
  required boolean DEFAULT false,
  options jsonb DEFAULT '[]'::jsonb,
  logic_rules jsonb DEFAULT '[]'::jsonb,
  maps_to text,
  score_value integer DEFAULT 0,
  score_rules jsonb DEFAULT '[]'::jsonb,
  apply_tags text[] DEFAULT '{}'::text[],
  validation jsonb DEFAULT '{}'::jsonb,
  block_settings jsonb DEFAULT '{}'::jsonb,
  created_at timestamp with time zone DEFAULT now(),
  PRIMARY KEY (id)
);
CREATE TABLE public.form_submissions (
  id uuid DEFAULT gen_random_uuid() NOT NULL,
  form_id uuid NOT NULL,
  lead_id uuid,
  responses jsonb DEFAULT '{}'::jsonb NOT NULL,
  total_score integer DEFAULT 0,
  tags text[] DEFAULT '{}'::text[],
  utm_source text,
  utm_medium text,
  utm_campaign text,
  utm_term text,
  utm_content text,
  referrer_url text,
  landing_page text,
  user_agent text,
  ip_address inet,
  geo_country text,
  geo_city text,
  status text DEFAULT 'completed'::text,
  started_at timestamp with time zone DEFAULT now(),
  completed_at timestamp with time zone,
  step_analytics jsonb DEFAULT '[]'::jsonb,
  time_spent_seconds integer DEFAULT 0,
  created_at timestamp with time zone DEFAULT now(),
  PRIMARY KEY (id)
);
CREATE TABLE public.form_templates (
  id uuid DEFAULT gen_random_uuid() NOT NULL,
  organization_id uuid,
  name text NOT NULL,
  description text,
  category text DEFAULT 'general'::text,
  thumbnail_url text,
  blocks jsonb DEFAULT '[]'::jsonb NOT NULL,
  theme jsonb DEFAULT '{}'::jsonb,
  settings jsonb DEFAULT '{}'::jsonb,
  is_public boolean DEFAULT false,
  is_system boolean DEFAULT false,
  usage_count integer DEFAULT 0,
  created_by uuid,
  created_at timestamp with time zone DEFAULT now(),
  updated_at timestamp with time zone DEFAULT now(),
  PRIMARY KEY (id)
);
CREATE TABLE public.forms (
  id uuid DEFAULT gen_random_uuid() NOT NULL,
  organization_id uuid NOT NULL,
  product_id uuid NOT NULL,
  name text NOT NULL,
  description text,
  slug text NOT NULL,
  status text DEFAULT 'draft'::text,
  distribution_rule text DEFAULT 'queue'::text,
  assigned_squad_id uuid,
  assigned_user_id uuid,
  default_temperature text DEFAULT 'warm'::text,
  round_robin_config jsonb DEFAULT '{"users": [], "current_index": 0}'::jsonb,
  theme jsonb DEFAULT '{"logo_url": null, "text_color": "#1f2937", "font_family": "Inter", "button_style": "filled", "redirect_url": null, "border_radius": "8px", "primary_color": "#8B5CF6", "show_progress": true, "secondary_color": "#6366F1", "background_color": "#ffffff"}'::jsonb,
  facebook_pixel_id text,
  google_tag_id text,
  custom_scripts jsonb DEFAULT '{"footer": "", "header": ""}'::jsonb,
  utm_capture boolean DEFAULT true,
  settings jsonb DEFAULT '{"show_branding": true, "auto_create_lead": true, "notify_on_submission": true, "allow_multiple_submissions": false}'::jsonb,
  created_by uuid,
  created_at timestamp with time zone DEFAULT now(),
  updated_at timestamp with time zone DEFAULT now(),
  views_count integer DEFAULT 0,
  submissions_count integer DEFAULT 0,
  PRIMARY KEY (id)
);
CREATE TABLE public.funnel_analytics (
  id uuid DEFAULT gen_random_uuid() NOT NULL,
  funnel_id uuid NOT NULL,
  channel text NOT NULL,
  date date DEFAULT CURRENT_DATE NOT NULL,
  views integer DEFAULT 0,
  starts integer DEFAULT 0,
  completions integer DEFAULT 0,
  leads_created integer DEFAULT 0,
  PRIMARY KEY (id)
);
CREATE TABLE public.funnel_webhook_logs (
  id uuid DEFAULT gen_random_uuid() NOT NULL,
  funnel_id uuid NOT NULL,
  block_id text NOT NULL,
  lead_id uuid,
  organization_id uuid NOT NULL,
  request_url text NOT NULL,
  request_method text DEFAULT 'POST'::text NOT NULL,
  request_headers jsonb DEFAULT '{}'::jsonb,
  request_body jsonb,
  response_status integer,
  response_body text,
  success boolean DEFAULT false NOT NULL,
  error_message text,
  duration_ms integer,
  trigger_source text DEFAULT 'on_block'::text NOT NULL,
  created_at timestamp with time zone DEFAULT now() NOT NULL,
  PRIMARY KEY (id)
);
CREATE TABLE public.google_calendar_connections (
  id uuid DEFAULT gen_random_uuid() NOT NULL,
  user_id uuid NOT NULL,
  organization_id uuid NOT NULL,
  access_token text,
  refresh_token text,
  token_expires_at timestamp with time zone,
  calendar_id text DEFAULT 'primary'::text,
  sync_enabled boolean DEFAULT true,
  sync_direction text DEFAULT 'both'::text,
  last_sync_at timestamp with time zone,
  sync_error text,
  connected_at timestamp with time zone DEFAULT now(),
  updated_at timestamp with time zone DEFAULT now(),
  google_email text,
  is_active boolean DEFAULT true,
  selected_calendar_id text,
  google_event_id text,
  PRIMARY KEY (id)
);
CREATE TABLE public.help_article_feedback (
  id uuid DEFAULT gen_random_uuid() NOT NULL,
  article_id uuid NOT NULL,
  user_id uuid NOT NULL,
  is_helpful boolean NOT NULL,
  comment text,
  created_at timestamp with time zone DEFAULT now() NOT NULL,
  PRIMARY KEY (id)
);
CREATE TABLE public.help_articles (
  id uuid DEFAULT gen_random_uuid() NOT NULL,
  category_id uuid,
  slug text NOT NULL,
  title text NOT NULL,
  summary text,
  content_json jsonb,
  content_html text,
  cover_image_url text,
  tags text[] DEFAULT '{}'::text[],
  is_published boolean DEFAULT false NOT NULL,
  display_order integer DEFAULT 0 NOT NULL,
  view_count integer DEFAULT 0 NOT NULL,
  helpful_count integer DEFAULT 0 NOT NULL,
  not_helpful_count integer DEFAULT 0 NOT NULL,
  related_release_id uuid,
  created_by uuid,
  created_at timestamp with time zone DEFAULT now() NOT NULL,
  updated_at timestamp with time zone DEFAULT now() NOT NULL,
  published_at timestamp with time zone,
  PRIMARY KEY (id)
);
CREATE TABLE public.help_categories (
  id uuid DEFAULT gen_random_uuid() NOT NULL,
  slug text NOT NULL,
  name text NOT NULL,
  description text,
  icon text DEFAULT 'BookOpen'::text,
  color text DEFAULT 'primary'::text,
  display_order integer DEFAULT 0 NOT NULL,
  is_active boolean DEFAULT true NOT NULL,
  created_at timestamp with time zone DEFAULT now() NOT NULL,
  updated_at timestamp with time zone DEFAULT now() NOT NULL,
  visibility text DEFAULT 'all'::text NOT NULL,
  PRIMARY KEY (id)
);
CREATE TABLE public.hotmart_credentials (
  id uuid DEFAULT gen_random_uuid() NOT NULL,
  organization_id uuid NOT NULL,
  client_id text,
  client_secret text,
  basic_token text,
  hottok text,
  is_active boolean DEFAULT false NOT NULL,
  last_verified_at timestamp with time zone,
  created_at timestamp with time zone DEFAULT now() NOT NULL,
  updated_at timestamp with time zone DEFAULT now() NOT NULL,
  PRIMARY KEY (id)
);
CREATE TABLE public.hotmart_orders (
  id uuid DEFAULT gen_random_uuid() NOT NULL,
  organization_id uuid NOT NULL,
  transaction_id text NOT NULL,
  product_id uuid,
  hotmart_product_id text,
  hotmart_product_name text,
  hotmart_offer_code text,
  buyer_email text,
  buyer_name text,
  buyer_phone text,
  buyer_doc text,
  amount numeric(12,2),
  currency text DEFAULT 'BRL'::text,
  status text NOT NULL,
  event_type text,
  payment_method text,
  installments integer,
  affiliate_email text,
  commission_amount numeric(12,2),
  subscription_code text,
  raw_payload jsonb,
  created_at_hotmart timestamp with time zone,
  synced_at timestamp with time zone DEFAULT now() NOT NULL,
  created_at timestamp with time zone DEFAULT now() NOT NULL,
  updated_at timestamp with time zone DEFAULT now() NOT NULL,
  PRIMARY KEY (id)
);
CREATE TABLE public.hotmart_product_mapping (
  id uuid DEFAULT gen_random_uuid() NOT NULL,
  organization_id uuid NOT NULL,
  hotmart_product_id text NOT NULL,
  hotmart_product_name text,
  product_id uuid,
  created_at timestamp with time zone DEFAULT now() NOT NULL,
  updated_at timestamp with time zone DEFAULT now() NOT NULL,
  PRIMARY KEY (id)
);
CREATE TABLE public.integration_settings (
  id uuid DEFAULT gen_random_uuid() NOT NULL,
  organization_id uuid NOT NULL,
  integration_type text NOT NULL,
  api_key_masked text,
  is_configured boolean DEFAULT false,
  settings jsonb DEFAULT '{}'::jsonb,
  last_verified_at timestamp with time zone,
  created_at timestamp with time zone DEFAULT now(),
  updated_at timestamp with time zone DEFAULT now(),
  PRIMARY KEY (id)
);
CREATE TABLE public.interactions (
  id uuid DEFAULT gen_random_uuid() NOT NULL,
  lead_id uuid NOT NULL,
  user_id uuid,
  channel interaction_channel DEFAULT 'whatsapp'::interaction_channel NOT NULL,
  direction text DEFAULT 'outbound'::text,
  content text NOT NULL,
  cadence_day integer,
  template_used text,
  metadata jsonb DEFAULT '{}'::jsonb,
  created_at timestamp with time zone DEFAULT now() NOT NULL,
  PRIMARY KEY (id)
);
CREATE TABLE public.lead_notes (
  id uuid DEFAULT gen_random_uuid() NOT NULL,
  lead_id uuid NOT NULL,
  author_id uuid NOT NULL,
  content text NOT NULL,
  role_label text,
  created_at timestamp with time zone DEFAULT now() NOT NULL,
  PRIMARY KEY (id)
);
CREATE TABLE public.lead_queue (
  id uuid DEFAULT gen_random_uuid() NOT NULL,
  lead_id uuid NOT NULL,
  organization_id uuid NOT NULL,
  squad_id uuid,
  product_id uuid,
  priority integer DEFAULT 0 NOT NULL,
  status text DEFAULT 'pending'::text NOT NULL,
  queued_at timestamp with time zone DEFAULT now() NOT NULL,
  assigned_at timestamp with time zone,
  assigned_to uuid,
  PRIMARY KEY (id)
);
CREATE TABLE public.lead_semantic_memory (
  id uuid DEFAULT gen_random_uuid() NOT NULL,
  lead_id uuid NOT NULL,
  organization_id uuid NOT NULL,
  conversation_id uuid,
  message_id uuid,
  source text DEFAULT 'message'::text NOT NULL,
  role text,
  content text NOT NULL,
  embedding vector(1536),
  importance_score numeric DEFAULT 0.5,
  metadata jsonb DEFAULT '{}'::jsonb,
  created_at timestamp with time zone DEFAULT now() NOT NULL,
  PRIMARY KEY (id)
);
CREATE TABLE public.lead_stage_history (
  id uuid DEFAULT gen_random_uuid() NOT NULL,
  lead_id uuid NOT NULL,
  stage_id uuid,
  entered_at timestamp with time zone DEFAULT now() NOT NULL,
  exited_at timestamp with time zone,
  days_in_stage integer,
  PRIMARY KEY (id)
);
CREATE TABLE public.lead_tag_assignments (
  lead_id uuid NOT NULL,
  tag_id uuid NOT NULL,
  applied_by uuid,
  source text DEFAULT 'manual'::text NOT NULL,
  applied_at timestamp with time zone DEFAULT now() NOT NULL,
  PRIMARY KEY (lead_id, tag_id)
);
CREATE TABLE public.lead_tags (
  id uuid DEFAULT gen_random_uuid() NOT NULL,
  organization_id uuid NOT NULL,
  name text NOT NULL,
  color text DEFAULT '#6366f1'::text NOT NULL,
  description text,
  is_automatic boolean DEFAULT false NOT NULL,
  created_by uuid,
  created_at timestamp with time zone DEFAULT now() NOT NULL,
  updated_at timestamp with time zone DEFAULT now() NOT NULL,
  is_lifecycle_status boolean DEFAULT false NOT NULL,
  PRIMARY KEY (id)
);
CREATE TABLE public.lead_transfer_history (
  id uuid DEFAULT gen_random_uuid() NOT NULL,
  lead_id uuid NOT NULL,
  from_user_id uuid,
  to_user_id uuid,
  from_squad_id uuid,
  to_squad_id uuid,
  reason text,
  transferred_by uuid,
  created_at timestamp with time zone DEFAULT now(),
  PRIMARY KEY (id)
);
CREATE TABLE public.leads (
  id uuid DEFAULT gen_random_uuid() NOT NULL,
  organization_id uuid NOT NULL,
  product_id uuid,
  assigned_to uuid,
  current_stage_id uuid,
  name text NOT NULL,
  email text,
  phone text,
  company text,
  "position" text,
  source text,
  temperature lead_temperature DEFAULT 'warm'::lead_temperature,
  cadence_day integer DEFAULT 1,
  last_contact_at timestamp with time zone,
  next_action text,
  notes text,
  metadata jsonb DEFAULT '{}'::jsonb,
  created_at timestamp with time zone DEFAULT now() NOT NULL,
  updated_at timestamp with time zone DEFAULT now() NOT NULL,
  utm_source text,
  utm_medium text,
  utm_campaign text,
  utm_term text,
  utm_content text,
  lead_origin text,
  lead_channel text,
  referrer_url text,
  landing_page text,
  squad_id uuid,
  previous_assigned_to uuid,
  transferred_at timestamp with time zone,
  transferred_by uuid,
  transfer_reason text,
  expected_close_date date,
  deal_value numeric DEFAULT 0,
  bant_budget text,
  bant_authority text,
  bant_need text,
  bant_timing text,
  sdr_id uuid,
  closer_id uuid,
  sector_id uuid,
  phone_normalized text,
  PRIMARY KEY (id)
);
CREATE TABLE public.mass_email_campaigns (
  id uuid DEFAULT gen_random_uuid() NOT NULL,
  organization_id uuid NOT NULL,
  template_id uuid,
  subject text NOT NULL,
  html_content text NOT NULL,
  target_type text DEFAULT 'all'::text NOT NULL,
  target_filters jsonb DEFAULT '{}'::jsonb,
  scheduled_at timestamp with time zone,
  sent_at timestamp with time zone,
  status text DEFAULT 'draft'::text,
  stats jsonb DEFAULT '{"sent": 0, "total": 0, "failed": 0}'::jsonb,
  created_by uuid,
  created_at timestamp with time zone DEFAULT now(),
  PRIMARY KEY (id)
);
CREATE TABLE public.mass_email_recipients (
  id uuid DEFAULT gen_random_uuid() NOT NULL,
  campaign_id uuid NOT NULL,
  user_id uuid,
  email text NOT NULL,
  status text DEFAULT 'pending'::text,
  sent_at timestamp with time zone,
  error_message text,
  created_at timestamp with time zone DEFAULT now(),
  PRIMARY KEY (id)
);
CREATE TABLE public.materials (
  id uuid DEFAULT gen_random_uuid() NOT NULL,
  product_id uuid,
  organization_id uuid,
  name text NOT NULL,
  type text NOT NULL,
  url text NOT NULL,
  tags text[] DEFAULT '{}'::text[],
  objective text,
  status text DEFAULT 'active'::text,
  created_at timestamp with time zone DEFAULT now() NOT NULL,
  updated_at timestamp with time zone DEFAULT now() NOT NULL,
  PRIMARY KEY (id)
);
CREATE TABLE public.message_reactions (
  id uuid DEFAULT gen_random_uuid() NOT NULL,
  message_id uuid NOT NULL,
  conversation_id uuid NOT NULL,
  emoji text NOT NULL,
  user_id uuid,
  visitor_id text,
  reactor_type text NOT NULL,
  created_at timestamp with time zone DEFAULT now() NOT NULL,
  PRIMARY KEY (id)
);
CREATE TABLE public.notification_logs (
  id uuid DEFAULT gen_random_uuid() NOT NULL,
  user_id uuid NOT NULL,
  organization_id uuid NOT NULL,
  notification_type text NOT NULL,
  reference_id uuid,
  reference_date date DEFAULT CURRENT_DATE,
  sent_at timestamp with time zone DEFAULT now(),
  PRIMARY KEY (id)
);
CREATE TABLE public.notifications (
  id uuid DEFAULT gen_random_uuid() NOT NULL,
  user_id uuid NOT NULL,
  type notification_type DEFAULT 'system'::notification_type NOT NULL,
  title text NOT NULL,
  message text,
  action_url text,
  is_read boolean DEFAULT false,
  metadata jsonb DEFAULT '{}'::jsonb,
  created_at timestamp with time zone DEFAULT now() NOT NULL,
  product_id uuid,
  admin_notification_id uuid,
  PRIMARY KEY (id)
);
CREATE TABLE public.objections (
  id uuid DEFAULT gen_random_uuid() NOT NULL,
  product_id uuid,
  organization_id uuid,
  category text NOT NULL,
  what_they_say text NOT NULL,
  what_they_mean text,
  suggested_response text NOT NULL,
  follow_up_question text,
  proof_material_id uuid,
  created_at timestamp with time zone DEFAULT now() NOT NULL,
  updated_at timestamp with time zone DEFAULT now() NOT NULL,
  PRIMARY KEY (id)
);
CREATE TABLE public.orchestration_logs (
  id uuid DEFAULT gen_random_uuid() NOT NULL,
  organization_id uuid NOT NULL,
  conversation_id uuid,
  lead_id uuid,
  channel text,
  message_in text,
  produto_id uuid,
  produto_nome text,
  intencao text,
  confianca numeric,
  contexto_extraido text,
  agent_routed_to uuid,
  action text NOT NULL,
  raw_response jsonb,
  created_at timestamp with time zone DEFAULT now() NOT NULL,
  PRIMARY KEY (id)
);
CREATE TABLE public.org_ai_credentials (
  id uuid DEFAULT gen_random_uuid() NOT NULL,
  organization_id uuid NOT NULL,
  provider text NOT NULL,
  api_key_encrypted text NOT NULL,
  api_key_masked text,
  model_default text,
  last_verified_at timestamp with time zone,
  last_error text,
  created_at timestamp with time zone DEFAULT now() NOT NULL,
  updated_at timestamp with time zone DEFAULT now() NOT NULL,
  PRIMARY KEY (id)
);
CREATE TABLE public.org_ai_routing (
  id uuid DEFAULT gen_random_uuid() NOT NULL,
  organization_id uuid NOT NULL,
  capability text NOT NULL,
  provider text NOT NULL,
  model text,
  fallback_to_lovable boolean DEFAULT true NOT NULL,
  created_at timestamp with time zone DEFAULT now() NOT NULL,
  updated_at timestamp with time zone DEFAULT now() NOT NULL,
  PRIMARY KEY (id)
);
CREATE TABLE public.organization_orchestrator_config (
  id uuid DEFAULT gen_random_uuid() NOT NULL,
  organization_id uuid NOT NULL,
  is_enabled boolean DEFAULT false NOT NULL,
  orchestrator_agent_id uuid,
  max_triage_questions integer DEFAULT 2 NOT NULL,
  min_confidence numeric DEFAULT 0.6 NOT NULL,
  fallback_to_human_after integer DEFAULT 2 NOT NULL,
  created_at timestamp with time zone DEFAULT now() NOT NULL,
  updated_at timestamp with time zone DEFAULT now() NOT NULL,
  PRIMARY KEY (id)
);
CREATE TABLE public.organizations (
  id uuid DEFAULT gen_random_uuid() NOT NULL,
  name text NOT NULL,
  logo_url text,
  settings jsonb DEFAULT '{}'::jsonb,
  created_at timestamp with time zone DEFAULT now() NOT NULL,
  updated_at timestamp with time zone DEFAULT now() NOT NULL,
  email text,
  cnpj text,
  phone text,
  address jsonb,
  owner_id uuid,
  status text DEFAULT 'active'::text,
  max_users integer DEFAULT 10,
  max_products integer DEFAULT 5,
  features jsonb DEFAULT '{}'::jsonb,
  refund_policy text,
  payment_policy text,
  plan_id uuid,
  max_connections integer,
  cakto_subscription_id text,
  cakto_customer_email text,
  ai_debounce_ms integer DEFAULT 5000 NOT NULL,
  PRIMARY KEY (id)
);
CREATE TABLE public.payment_links (
  id uuid DEFAULT gen_random_uuid() NOT NULL,
  organization_id uuid NOT NULL,
  created_by uuid,
  conversation_id uuid,
  lead_id uuid,
  title text NOT NULL,
  description text,
  amount numeric(12,2) NOT NULL,
  currency text DEFAULT 'BRL'::text NOT NULL,
  url text NOT NULL,
  status text DEFAULT 'sent'::text NOT NULL,
  opened_at timestamp with time zone,
  paid_at timestamp with time zone,
  metadata jsonb DEFAULT '{}'::jsonb NOT NULL,
  created_at timestamp with time zone DEFAULT now() NOT NULL,
  updated_at timestamp with time zone DEFAULT now() NOT NULL,
  PRIMARY KEY (id)
);
CREATE TABLE public.pipeline_stages (
  id uuid DEFAULT gen_random_uuid() NOT NULL,
  product_id uuid NOT NULL,
  name text NOT NULL,
  color text DEFAULT '#6B7280'::text,
  order_index integer DEFAULT 0 NOT NULL,
  is_won boolean DEFAULT false,
  is_lost boolean DEFAULT false,
  created_at timestamp with time zone DEFAULT now() NOT NULL,
  description text,
  PRIMARY KEY (id)
);
CREATE TABLE public.platform_audit_logs (
  id uuid DEFAULT gen_random_uuid() NOT NULL,
  actor_id uuid,
  action text NOT NULL,
  entity_type text,
  entity_id uuid,
  metadata jsonb DEFAULT '{}'::jsonb,
  ip_address text,
  created_at timestamp with time zone DEFAULT now(),
  PRIMARY KEY (id)
);
CREATE TABLE public.platform_email_settings (
  id uuid DEFAULT gen_random_uuid() NOT NULL,
  provider text DEFAULT 'lovable_emails'::text,
  api_key_encrypted text,
  sender_email text DEFAULT 'noreply@bizonsales.com'::text,
  sender_name text DEFAULT 'Bizon Sales'::text,
  smtp_host text,
  smtp_port integer,
  smtp_user text,
  smtp_pass_encrypted text,
  reminder_days_before integer DEFAULT 3,
  reminder_on_due_date boolean DEFAULT true,
  alert_days_after integer DEFAULT 3,
  suspend_days_after integer DEFAULT 15,
  created_at timestamp with time zone DEFAULT now(),
  updated_at timestamp with time zone DEFAULT now(),
  PRIMARY KEY (id)
);
CREATE TABLE public.platform_email_templates (
  id uuid DEFAULT gen_random_uuid() NOT NULL,
  slug text NOT NULL,
  name text NOT NULL,
  description text,
  category text NOT NULL,
  subject text NOT NULL,
  html_content text NOT NULL,
  variables jsonb DEFAULT '[]'::jsonb NOT NULL,
  is_active boolean DEFAULT true NOT NULL,
  is_system boolean DEFAULT true NOT NULL,
  created_at timestamp with time zone DEFAULT now() NOT NULL,
  updated_at timestamp with time zone DEFAULT now() NOT NULL,
  PRIMARY KEY (id)
);
CREATE TABLE public.platform_plans (
  id uuid DEFAULT gen_random_uuid() NOT NULL,
  name text NOT NULL,
  slug text NOT NULL,
  description text,
  is_public boolean DEFAULT true NOT NULL,
  is_active boolean DEFAULT true NOT NULL,
  is_default boolean DEFAULT false NOT NULL,
  display_order integer DEFAULT 0 NOT NULL,
  price_monthly numeric(10,2) DEFAULT 0 NOT NULL,
  price_yearly numeric(10,2) DEFAULT 0 NOT NULL,
  trial_days integer DEFAULT 7 NOT NULL,
  grace_period_days integer DEFAULT 3 NOT NULL,
  max_users integer DEFAULT 5 NOT NULL,
  max_connections integer DEFAULT 1 NOT NULL,
  max_sectors integer DEFAULT 3 NOT NULL,
  max_products integer DEFAULT 5 NOT NULL,
  max_contacts integer DEFAULT 1000 NOT NULL,
  max_messages_month integer DEFAULT 5000 NOT NULL,
  max_ai_tokens_month integer DEFAULT 100000 NOT NULL,
  feature_whatsapp boolean DEFAULT true NOT NULL,
  feature_facebook boolean DEFAULT false NOT NULL,
  feature_instagram boolean DEFAULT false NOT NULL,
  feature_campaigns boolean DEFAULT false NOT NULL,
  feature_scheduling boolean DEFAULT true NOT NULL,
  feature_internal_chat boolean DEFAULT true NOT NULL,
  feature_external_api boolean DEFAULT false NOT NULL,
  feature_kanban boolean DEFAULT true NOT NULL,
  feature_pipeline boolean DEFAULT true NOT NULL,
  feature_integrations boolean DEFAULT false NOT NULL,
  feature_audio_transcription_ai boolean DEFAULT false NOT NULL,
  feature_text_correction_ai boolean DEFAULT false NOT NULL,
  feature_ai_agents boolean DEFAULT false NOT NULL,
  feature_voice_agents boolean DEFAULT false NOT NULL,
  feature_outreach boolean DEFAULT false NOT NULL,
  feature_capture_funnels boolean DEFAULT false NOT NULL,
  feature_forms boolean DEFAULT true NOT NULL,
  feature_webhooks boolean DEFAULT false NOT NULL,
  extra_features jsonb DEFAULT '{}'::jsonb NOT NULL,
  created_at timestamp with time zone DEFAULT now() NOT NULL,
  updated_at timestamp with time zone DEFAULT now() NOT NULL,
  checkout_url text,
  highlight_label text,
  cakto_product_id text,
  checkout_url_cakto text,
  PRIMARY KEY (id)
);
CREATE TABLE public.platform_release_reads (
  user_id uuid NOT NULL,
  release_id uuid NOT NULL,
  read_at timestamp with time zone DEFAULT now() NOT NULL,
  PRIMARY KEY (user_id, release_id)
);
CREATE TABLE public.platform_releases (
  id uuid DEFAULT gen_random_uuid() NOT NULL,
  version text,
  title text NOT NULL,
  summary text,
  release_types text[] DEFAULT '{}'::text[] NOT NULL,
  content_json jsonb,
  content_html text,
  cover_image_url text,
  is_published boolean DEFAULT false NOT NULL,
  published_at timestamp with time zone,
  created_by uuid,
  created_at timestamp with time zone DEFAULT now() NOT NULL,
  updated_at timestamp with time zone DEFAULT now() NOT NULL,
  PRIMARY KEY (id)
);
CREATE TABLE public.platform_settings (
  id uuid DEFAULT gen_random_uuid() NOT NULL,
  logo_url text,
  logo_dark_url text,
  favicon_url text,
  platform_name text DEFAULT 'Bizon Sales'::text,
  support_email text,
  primary_color text DEFAULT '#10b981'::text,
  footer_text text DEFAULT '© 2026 Bizon Sales. Todos os direitos reservados.'::text,
  terms_url text,
  privacy_url text,
  created_at timestamp with time zone DEFAULT now(),
  updated_at timestamp with time zone DEFAULT now(),
  login_headline text,
  login_subheadline text,
  login_stats_enabled boolean DEFAULT true,
  powered_by_text text DEFAULT 'Powered by'::text,
  evolution_go_url text,
  evolution_go_global_api_key text,
  accent_color text DEFAULT '#84CC16'::text,
  gradient_style text DEFAULT 'vendus'::text,
  gradient_custom jsonb,
  border_radius integer DEFAULT 12,
  default_theme text DEFAULT 'dark'::text,
  font_family text DEFAULT 'Inter'::text,
  font_url text,
  base_font_size integer DEFAULT 16,
  login_bg_image_url text,
  login_logo_position text DEFAULT 'left'::text,
  hide_widget_branding boolean DEFAULT false,
  widget_accent_color text,
  browser_title text,
  meta_description text,
  og_image_url text,
  twitter_handle text,
  default_language text DEFAULT 'pt-BR'::text,
  login_bg_layout text DEFAULT 'split-left'::text NOT NULL,
  default_password_changed boolean DEFAULT false NOT NULL,
  google_oauth_configured boolean DEFAULT false NOT NULL,
  remix_setup_completed boolean DEFAULT false NOT NULL,
  PRIMARY KEY (id)
);
CREATE TABLE public.post_sale_event_actions (
  id uuid DEFAULT gen_random_uuid() NOT NULL,
  organization_id uuid NOT NULL,
  product_id uuid NOT NULL,
  event_type text NOT NULL,
  target_stage_id uuid,
  email_template_id uuid,
  agent_id uuid,
  agent_objective text,
  agent_extra_context text,
  notify_user_id uuid,
  is_active boolean DEFAULT true NOT NULL,
  created_by uuid,
  created_at timestamp with time zone DEFAULT now() NOT NULL,
  updated_at timestamp with time zone DEFAULT now() NOT NULL,
  add_tag_ids uuid[] DEFAULT '{}'::uuid[] NOT NULL,
  remove_tag_ids uuid[] DEFAULT '{}'::uuid[] NOT NULL,
  send_mode text DEFAULT 'none'::text NOT NULL,
  flow_id uuid,
  inline_message text,
  message_channel text DEFAULT 'whatsapp'::text NOT NULL,
  deal_outcome text DEFAULT 'none'::text NOT NULL,
  deal_value_source text DEFAULT 'none'::text NOT NULL,
  deal_value_manual numeric,
  assign_sector_id uuid,
  assign_user_id uuid,
  PRIMARY KEY (id)
);
CREATE TABLE public.post_sale_event_logs (
  id uuid DEFAULT gen_random_uuid() NOT NULL,
  organization_id uuid NOT NULL,
  product_id uuid,
  event_type text NOT NULL,
  lead_id uuid,
  source text NOT NULL,
  action_id uuid,
  executed_actions jsonb DEFAULT '[]'::jsonb NOT NULL,
  event_data jsonb DEFAULT '{}'::jsonb NOT NULL,
  created_at timestamp with time zone DEFAULT now() NOT NULL,
  PRIMARY KEY (id)
);
CREATE TABLE public.product_agents (
  id uuid DEFAULT gen_random_uuid() NOT NULL,
  organization_id uuid NOT NULL,
  product_id uuid,
  name character varying(100) NOT NULL,
  description text,
  avatar_url text,
  agent_type character varying(50) DEFAULT 'custom'::character varying NOT NULL,
  primary_objective text NOT NULL,
  can_do text[] DEFAULT '{}'::text[],
  cannot_do text[] DEFAULT '{}'::text[],
  handoff_triggers text[] DEFAULT '{}'::text[],
  end_conversation_triggers text[] DEFAULT '{}'::text[],
  tone_style character varying(30) DEFAULT 'friendly'::character varying,
  message_style character varying(20) DEFAULT 'balanced'::character varying,
  always_end_with_question boolean DEFAULT true,
  additional_prompt text,
  required_phrases text[] DEFAULT '{}'::text[],
  prohibited_phrases text[] DEFAULT '{}'::text[],
  auto_tag_leads boolean DEFAULT true,
  default_tags text[] DEFAULT '{}'::text[],
  can_update_pipeline boolean DEFAULT true,
  can_create_tasks boolean DEFAULT true,
  can_schedule_meetings boolean DEFAULT true,
  active_in_funnels boolean DEFAULT true,
  active_in_chat boolean DEFAULT true,
  active_in_widget boolean DEFAULT true,
  active_in_inbox boolean DEFAULT true,
  active_in_copilot boolean DEFAULT false,
  is_active boolean DEFAULT true,
  is_default boolean DEFAULT false,
  created_by uuid,
  created_at timestamp with time zone DEFAULT now(),
  updated_at timestamp with time zone DEFAULT now(),
  can_apply_tags boolean DEFAULT false NOT NULL,
  can_update_lead boolean DEFAULT false NOT NULL,
  can_send_emails boolean DEFAULT false NOT NULL,
  can_send_materials boolean DEFAULT false NOT NULL,
  can_trigger_flows boolean DEFAULT false NOT NULL,
  can_transfer boolean DEFAULT false NOT NULL,
  can_notify boolean DEFAULT false NOT NULL,
  can_add_notes boolean DEFAULT false NOT NULL,
  can_start_cadence boolean DEFAULT false NOT NULL,
  can_qualify boolean DEFAULT false NOT NULL,
  tool_configs jsonb DEFAULT '{}'::jsonb NOT NULL,
  active_in_whatsapp boolean DEFAULT true,
  active_in_instagram boolean DEFAULT true,
  active_in_facebook boolean DEFAULT true,
  activation_keywords text[] DEFAULT '{}'::text[] NOT NULL,
  activation_phrases text[] DEFAULT '{}'::text[] NOT NULL,
  activation_priority integer DEFAULT 0 NOT NULL,
  activation_scope text DEFAULT 'all'::text NOT NULL,
  takeover_on_match boolean DEFAULT true NOT NULL,
  evolution_instance_id uuid,
  handoff_outgoing_message text,
  handoff_incoming_message text,
  handoff_delay_seconds integer DEFAULT 4 NOT NULL,
  message_delay_seconds integer DEFAULT 2 NOT NULL,
  handoff_include_summary boolean DEFAULT true NOT NULL,
  welcome_enabled boolean DEFAULT false NOT NULL,
  welcome_message text,
  quick_menu_mode text DEFAULT 'off'::text NOT NULL,
  quick_menu_intro text,
  quick_menu_options jsonb DEFAULT '[]'::jsonb NOT NULL,
  quick_menu_invalid_message text,
  enable_audio_transcription boolean DEFAULT true NOT NULL,
  enable_image_vision boolean DEFAULT true NOT NULL,
  default_schedule_user_id uuid,
  allowed_event_type_ids uuid[] DEFAULT '{}'::uuid[],
  booking_notification_user_ids uuid[] DEFAULT '{}'::uuid[],
  booking_notify_org_admins boolean DEFAULT false,
  PRIMARY KEY (id)
);
CREATE TABLE public.product_catalog_items (
  id uuid DEFAULT gen_random_uuid() NOT NULL,
  organization_id uuid NOT NULL,
  product_id uuid,
  external_id text,
  title text NOT NULL,
  description text,
  price numeric(12,2),
  currency text DEFAULT 'BRL'::text,
  url text,
  thumbnail_url text,
  images text[] DEFAULT '{}'::text[],
  attributes jsonb DEFAULT '{}'::jsonb,
  tags text[] DEFAULT '{}'::text[],
  source_type text DEFAULT 'manual'::text NOT NULL,
  source_url text,
  is_active boolean DEFAULT true NOT NULL,
  search_vector tsvector,
  last_synced_at timestamp with time zone,
  created_at timestamp with time zone DEFAULT now() NOT NULL,
  updated_at timestamp with time zone DEFAULT now() NOT NULL,
  videos text[] DEFAULT '{}'::text[] NOT NULL,
  documents jsonb DEFAULT '[]'::jsonb NOT NULL,
  PRIMARY KEY (id)
);
CREATE TABLE public.product_ctas (
  id uuid DEFAULT gen_random_uuid() NOT NULL,
  product_id uuid,
  organization_id uuid NOT NULL,
  cta_type text NOT NULL,
  label text NOT NULL,
  action_url text,
  whatsapp_number text,
  whatsapp_message text,
  icon text DEFAULT 'link'::text,
  trigger_keywords text[],
  intent_level text DEFAULT 'medium'::text,
  display_order integer DEFAULT 0,
  is_active boolean DEFAULT true,
  created_at timestamp with time zone DEFAULT now(),
  updated_at timestamp with time zone DEFAULT now(),
  video_url text,
  PRIMARY KEY (id)
);
CREATE TABLE public.product_knowledge_sources (
  id uuid DEFAULT gen_random_uuid() NOT NULL,
  product_id uuid NOT NULL,
  organization_id uuid NOT NULL,
  source_type character varying NOT NULL,
  title character varying NOT NULL,
  description text,
  extracted_content text,
  raw_content text,
  file_url text,
  file_type character varying,
  file_size integer,
  source_url text,
  last_crawled_at timestamp with time zone,
  video_id character varying,
  video_duration integer,
  transcript text,
  question text,
  answer text,
  data_category character varying,
  data_json jsonb,
  processing_status character varying DEFAULT 'pending'::character varying,
  processing_error text,
  processed_at timestamp with time zone,
  is_active boolean DEFAULT true,
  is_synced boolean DEFAULT false,
  created_at timestamp with time zone DEFAULT now(),
  updated_at timestamp with time zone DEFAULT now(),
  created_by uuid,
  PRIMARY KEY (id)
);
CREATE TABLE public.product_offers (
  id uuid DEFAULT gen_random_uuid() NOT NULL,
  organization_id uuid NOT NULL,
  product_id uuid,
  name text NOT NULL,
  role text DEFAULT 'main'::text NOT NULL,
  cakto_product_id text,
  external_source text DEFAULT 'cakto'::text,
  price numeric(12,2),
  currency text DEFAULT 'BRL'::text,
  "position" integer DEFAULT 0,
  is_active boolean DEFAULT true NOT NULL,
  notes text,
  created_at timestamp with time zone DEFAULT now() NOT NULL,
  updated_at timestamp with time zone DEFAULT now() NOT NULL,
  PRIMARY KEY (id)
);
CREATE TABLE public.product_onboarding_state (
  id uuid DEFAULT gen_random_uuid() NOT NULL,
  product_id uuid,
  user_id uuid NOT NULL,
  organization_id uuid NOT NULL,
  current_step integer DEFAULT 1,
  total_steps integer DEFAULT 8,
  draft_data jsonb DEFAULT '{}'::jsonb,
  ai_optimizations jsonb DEFAULT '[]'::jsonb,
  completed_at timestamp with time zone,
  created_at timestamp with time zone DEFAULT now(),
  updated_at timestamp with time zone DEFAULT now(),
  PRIMARY KEY (id)
);
CREATE TABLE public.product_suites (
  id uuid DEFAULT gen_random_uuid() NOT NULL,
  organization_id uuid NOT NULL,
  name text NOT NULL,
  slug text,
  description text,
  icon_url text,
  color text DEFAULT '#10B981'::text,
  status text DEFAULT 'active'::text NOT NULL,
  created_by uuid,
  created_at timestamp with time zone DEFAULT now() NOT NULL,
  updated_at timestamp with time zone DEFAULT now() NOT NULL,
  PRIMARY KEY (id)
);
CREATE TABLE public.product_training_videos (
  id uuid DEFAULT gen_random_uuid() NOT NULL,
  product_id uuid NOT NULL,
  organization_id uuid NOT NULL,
  title text NOT NULL,
  description text,
  video_url text NOT NULL,
  thumbnail_url text,
  duration_seconds integer,
  order_index integer DEFAULT 0,
  is_active boolean DEFAULT true,
  created_by uuid,
  created_at timestamp with time zone DEFAULT now(),
  updated_at timestamp with time zone DEFAULT now(),
  PRIMARY KEY (id)
);
CREATE TABLE public.products (
  id uuid DEFAULT gen_random_uuid() NOT NULL,
  organization_id uuid NOT NULL,
  name text NOT NULL,
  description text,
  pitch_15s text,
  pitch_30s text,
  pitch_2min text,
  icp text,
  differentials text[] DEFAULT '{}'::text[],
  pricing jsonb DEFAULT '[]'::jsonb,
  status product_status DEFAULT 'draft'::product_status,
  settings jsonb DEFAULT '{}'::jsonb,
  created_by uuid,
  created_at timestamp with time zone DEFAULT now() NOT NULL,
  updated_at timestamp with time zone DEFAULT now() NOT NULL,
  logo_url text,
  banner_url text,
  product_image_url text,
  category text,
  short_description text,
  external_links jsonb DEFAULT '{}'::jsonb,
  benefits text,
  objections text,
  plans text,
  payment_conditions text,
  guarantee text,
  bonuses text,
  discount_policy text,
  knowledge_base text,
  suite_id uuid,
  PRIMARY KEY (id)
);
CREATE TABLE public.profiles (
  id uuid NOT NULL,
  organization_id uuid,
  full_name text NOT NULL,
  email text NOT NULL,
  avatar_url text,
  phone text,
  is_active boolean DEFAULT true,
  created_at timestamp with time zone DEFAULT now() NOT NULL,
  updated_at timestamp with time zone DEFAULT now() NOT NULL,
  booking_slug text,
  booking_bio text,
  recovery_whatsapp text,
  work_start_time time without time zone DEFAULT '00:00:00'::time without time zone,
  work_end_time time without time zone DEFAULT '23:59:00'::time without time zone,
  farewell_message text,
  default_theme text DEFAULT 'system'::text,
  default_menu_state text DEFAULT 'open'::text,
  default_connection_id uuid,
  guided_onboarding_completed_at timestamp with time zone,
  guided_onboarding_skipped_at timestamp with time zone,
  PRIMARY KEY (id)
);
CREATE TABLE public.quick_replies (
  id uuid DEFAULT gen_random_uuid() NOT NULL,
  organization_id uuid NOT NULL,
  category text DEFAULT 'general'::text NOT NULL,
  title text NOT NULL,
  content text NOT NULL,
  shortcut text,
  is_active boolean DEFAULT true,
  created_by uuid,
  created_at timestamp with time zone DEFAULT now(),
  updated_at timestamp with time zone DEFAULT now(),
  PRIMARY KEY (id)
);
CREATE TABLE public.sales_goals (
  id uuid DEFAULT gen_random_uuid() NOT NULL,
  user_id uuid NOT NULL,
  product_id uuid,
  organization_id uuid,
  period_start date NOT NULL,
  period_end date NOT NULL,
  target_value numeric DEFAULT 0 NOT NULL,
  target_deals integer DEFAULT 0 NOT NULL,
  achieved_value numeric DEFAULT 0,
  achieved_deals integer DEFAULT 0,
  is_active boolean DEFAULT true,
  created_at timestamp with time zone DEFAULT now() NOT NULL,
  updated_at timestamp with time zone DEFAULT now() NOT NULL,
  created_by uuid,
  PRIMARY KEY (id)
);
CREATE TABLE public.sales_leads (
  id uuid DEFAULT gen_random_uuid() NOT NULL,
  company_name text NOT NULL,
  contact_name text NOT NULL,
  email text NOT NULL,
  phone text,
  company_size text,
  segment text,
  current_tools text,
  main_challenge text,
  message text,
  status text DEFAULT 'new'::text,
  notes text,
  utm_source text,
  utm_medium text,
  utm_campaign text,
  created_at timestamp with time zone DEFAULT now(),
  updated_at timestamp with time zone DEFAULT now(),
  PRIMARY KEY (id)
);
CREATE TABLE public.sales_squads (
  id uuid DEFAULT gen_random_uuid() NOT NULL,
  name text NOT NULL,
  description text,
  icon_url text,
  product_id uuid,
  organization_id uuid NOT NULL,
  leader_id uuid,
  color text DEFAULT '#6366F1'::text,
  is_active boolean DEFAULT true,
  created_at timestamp with time zone DEFAULT now(),
  updated_at timestamp with time zone DEFAULT now(),
  created_by uuid,
  PRIMARY KEY (id)
);
CREATE TABLE public.sankhya_mappings (
  id uuid DEFAULT gen_random_uuid() NOT NULL,
  organization_id uuid NOT NULL,
  entity_type text NOT NULL,
  local_id uuid NOT NULL,
  sankhya_id text NOT NULL,
  last_sync_at timestamp with time zone,
  sync_status text DEFAULT 'pending'::text,
  sync_direction text DEFAULT 'from_sankhya'::text,
  metadata jsonb DEFAULT '{}'::jsonb,
  created_at timestamp with time zone DEFAULT now(),
  updated_at timestamp with time zone DEFAULT now(),
  PRIMARY KEY (id)
);
CREATE TABLE public.sankhya_sync_logs (
  id uuid DEFAULT gen_random_uuid() NOT NULL,
  organization_id uuid NOT NULL,
  sync_type text NOT NULL,
  entity_type text NOT NULL,
  records_processed integer DEFAULT 0,
  records_success integer DEFAULT 0,
  records_failed integer DEFAULT 0,
  error_details jsonb,
  started_at timestamp with time zone DEFAULT now(),
  finished_at timestamp with time zone,
  status text DEFAULT 'running'::text,
  PRIMARY KEY (id)
);
CREATE TABLE public.scheduled_messages (
  id uuid DEFAULT gen_random_uuid() NOT NULL,
  conversation_id uuid,
  content text NOT NULL,
  scheduled_at timestamp with time zone NOT NULL,
  status text DEFAULT 'pending'::text,
  created_by uuid,
  organization_id uuid,
  sent_at timestamp with time zone,
  created_at timestamp with time zone DEFAULT now(),
  PRIMARY KEY (id)
);
CREATE TABLE public.sector_members (
  id uuid DEFAULT gen_random_uuid() NOT NULL,
  sector_id uuid NOT NULL,
  user_id uuid NOT NULL,
  joined_at timestamp with time zone DEFAULT now() NOT NULL,
  PRIMARY KEY (id)
);
CREATE TABLE public.sectors (
  id uuid DEFAULT gen_random_uuid() NOT NULL,
  organization_id uuid NOT NULL,
  name text NOT NULL,
  color text DEFAULT '#3B82F6'::text,
  description text,
  bot_order integer DEFAULT 0,
  greeting_message text,
  farewell_message text,
  auto_close_ticket boolean DEFAULT false,
  enable_scheduling boolean DEFAULT false,
  rotation_enabled boolean DEFAULT false,
  rotation_strategy sector_rotation_strategy DEFAULT 'round_robin'::sector_rotation_strategy,
  is_active boolean DEFAULT true,
  created_by uuid,
  created_at timestamp with time zone DEFAULT now() NOT NULL,
  updated_at timestamp with time zone DEFAULT now() NOT NULL,
  icon text DEFAULT 'Building2'::text,
  is_default boolean DEFAULT false NOT NULL,
  PRIMARY KEY (id)
);
CREATE TABLE public.squad_members (
  id uuid DEFAULT gen_random_uuid() NOT NULL,
  squad_id uuid NOT NULL,
  user_id uuid NOT NULL,
  role text DEFAULT 'member'::text,
  joined_at timestamp with time zone DEFAULT now(),
  PRIMARY KEY (id)
);
CREATE TABLE public.stage_values (
  id uuid DEFAULT gen_random_uuid() NOT NULL,
  stage_id uuid NOT NULL,
  product_id uuid NOT NULL,
  expected_value numeric DEFAULT 0,
  probability_percent numeric DEFAULT 0,
  created_at timestamp with time zone DEFAULT now(),
  updated_at timestamp with time zone DEFAULT now(),
  PRIMARY KEY (id)
);
CREATE TABLE public.subscriptions (
  id uuid DEFAULT gen_random_uuid() NOT NULL,
  organization_id uuid,
  plan_type text DEFAULT 'trial'::text,
  status text DEFAULT 'active'::text,
  price_monthly numeric(10,2) DEFAULT 0,
  billing_cycle text DEFAULT 'monthly'::text,
  current_period_start timestamp with time zone,
  current_period_end timestamp with time zone,
  trial_ends_at timestamp with time zone,
  canceled_at timestamp with time zone,
  payment_method jsonb,
  stripe_customer_id text,
  stripe_subscription_id text,
  created_at timestamp with time zone DEFAULT now(),
  updated_at timestamp with time zone DEFAULT now(),
  plan_id uuid,
  PRIMARY KEY (id)
);
CREATE TABLE public.support_messages (
  id uuid DEFAULT gen_random_uuid() NOT NULL,
  ticket_id uuid NOT NULL,
  author_id uuid NOT NULL,
  author_role text NOT NULL,
  content text NOT NULL,
  created_at timestamp with time zone DEFAULT now() NOT NULL,
  PRIMARY KEY (id)
);
CREATE TABLE public.support_tickets (
  id uuid DEFAULT gen_random_uuid() NOT NULL,
  organization_id uuid NOT NULL,
  created_by uuid NOT NULL,
  subject text NOT NULL,
  category text,
  status support_ticket_status DEFAULT 'open'::support_ticket_status NOT NULL,
  priority support_ticket_priority DEFAULT 'normal'::support_ticket_priority NOT NULL,
  assigned_super_admin uuid,
  last_message_at timestamp with time zone DEFAULT now() NOT NULL,
  last_message_by_role text DEFAULT 'admin'::text NOT NULL,
  unread_for_admin boolean DEFAULT false NOT NULL,
  unread_for_super_admin boolean DEFAULT true NOT NULL,
  created_at timestamp with time zone DEFAULT now() NOT NULL,
  updated_at timestamp with time zone DEFAULT now() NOT NULL,
  PRIMARY KEY (id)
);
CREATE TABLE public.suppressed_emails (
  id uuid DEFAULT gen_random_uuid() NOT NULL,
  email text NOT NULL,
  reason text NOT NULL,
  metadata jsonb,
  created_at timestamp with time zone DEFAULT now() NOT NULL,
  PRIMARY KEY (id)
);
CREATE TABLE public.tag_automations (
  id uuid DEFAULT gen_random_uuid() NOT NULL,
  organization_id uuid NOT NULL,
  product_id uuid,
  event_type text NOT NULL,
  tag_id_to_add uuid NOT NULL,
  tag_id_to_remove uuid,
  is_active boolean DEFAULT true NOT NULL,
  created_by uuid,
  created_at timestamp with time zone DEFAULT now() NOT NULL,
  updated_at timestamp with time zone DEFAULT now() NOT NULL,
  PRIMARY KEY (id)
);
CREATE TABLE public.tasks (
  id uuid DEFAULT gen_random_uuid() NOT NULL,
  user_id uuid NOT NULL,
  lead_id uuid,
  product_id uuid,
  title text NOT NULL,
  description text,
  type text DEFAULT 'follow_up'::text,
  status task_status DEFAULT 'pending'::task_status,
  priority task_priority DEFAULT 'medium'::task_priority,
  due_date timestamp with time zone,
  completed_at timestamp with time zone,
  created_at timestamp with time zone DEFAULT now() NOT NULL,
  updated_at timestamp with time zone DEFAULT now() NOT NULL,
  created_by uuid,
  PRIMARY KEY (id)
);
CREATE TABLE public.team_invitations (
  id uuid DEFAULT gen_random_uuid() NOT NULL,
  email text NOT NULL,
  role app_role DEFAULT 'seller'::app_role NOT NULL,
  squad_id uuid,
  invited_by uuid,
  organization_id uuid NOT NULL,
  token text DEFAULT encode(extensions.gen_random_bytes(32), 'hex'::text) NOT NULL,
  status text DEFAULT 'pending'::text NOT NULL,
  expires_at timestamp with time zone DEFAULT (now() + '7 days'::interval) NOT NULL,
  created_at timestamp with time zone DEFAULT now() NOT NULL,
  PRIMARY KEY (id)
);
CREATE TABLE public.user_availability (
  id uuid DEFAULT gen_random_uuid() NOT NULL,
  user_id uuid NOT NULL,
  organization_id uuid NOT NULL,
  day_of_week integer NOT NULL,
  start_time time without time zone NOT NULL,
  end_time time without time zone NOT NULL,
  is_available boolean DEFAULT true,
  created_at timestamp with time zone DEFAULT now(),
  PRIMARY KEY (id)
);
CREATE TABLE public.user_badges (
  id uuid DEFAULT gen_random_uuid() NOT NULL,
  user_id uuid NOT NULL,
  badge_type text NOT NULL,
  badge_name text NOT NULL,
  description text,
  earned_at timestamp with time zone DEFAULT now() NOT NULL,
  metadata jsonb DEFAULT '{}'::jsonb,
  PRIMARY KEY (id)
);
CREATE TABLE public.user_notification_settings (
  user_id uuid NOT NULL,
  organization_id uuid,
  notify_new_tickets boolean DEFAULT true,
  notify_status_change boolean DEFAULT true,
  notify_new_messages boolean DEFAULT true,
  notify_groups boolean DEFAULT false,
  notify_unassigned_sector_tickets boolean DEFAULT false,
  notify_appointments boolean DEFAULT true,
  push_enabled boolean DEFAULT false,
  created_at timestamp with time zone DEFAULT now() NOT NULL,
  updated_at timestamp with time zone DEFAULT now() NOT NULL,
  PRIMARY KEY (user_id)
);
CREATE TABLE public.user_permissions (
  id uuid DEFAULT gen_random_uuid() NOT NULL,
  user_id uuid NOT NULL,
  organization_id uuid NOT NULL,
  view_queue_conversations boolean DEFAULT false,
  view_other_users_conversations boolean DEFAULT false,
  view_other_queues_conversations boolean DEFAULT false,
  allow_close_pending_tickets boolean DEFAULT true,
  view_all_contacts boolean DEFAULT false,
  allow_pipeline boolean DEFAULT false,
  allow_manage_client_portfolio boolean DEFAULT false,
  view_all_kanban_cards boolean DEFAULT false,
  view_all_schedules boolean DEFAULT false,
  allow_dashboard boolean DEFAULT false,
  allow_inbox_panel boolean DEFAULT false,
  allow_groups boolean DEFAULT false,
  allow_connection_actions boolean DEFAULT false,
  created_at timestamp with time zone DEFAULT now(),
  updated_at timestamp with time zone DEFAULT now(),
  view_unassigned_sector_tickets boolean DEFAULT false,
  view_schedules_mode text DEFAULT 'mine_only'::text,
  PRIMARY KEY (id)
);
CREATE TABLE public.user_product_assignments (
  id uuid DEFAULT gen_random_uuid() NOT NULL,
  user_id uuid NOT NULL,
  product_id uuid NOT NULL,
  assigned_by uuid,
  monthly_goal numeric(10,2) DEFAULT 0,
  created_at timestamp with time zone DEFAULT now() NOT NULL,
  PRIMARY KEY (id)
);
CREATE TABLE public.user_roles (
  id uuid DEFAULT gen_random_uuid() NOT NULL,
  user_id uuid NOT NULL,
  role app_role DEFAULT 'seller'::app_role NOT NULL,
  created_at timestamp with time zone DEFAULT now() NOT NULL,
  PRIMARY KEY (id)
);
CREATE TABLE public.user_status (
  id uuid DEFAULT gen_random_uuid() NOT NULL,
  user_id uuid NOT NULL,
  organization_id uuid NOT NULL,
  status text DEFAULT 'offline'::text NOT NULL,
  last_status_change timestamp with time zone DEFAULT now() NOT NULL,
  active_leads_count integer DEFAULT 0 NOT NULL,
  updated_at timestamp with time zone DEFAULT now() NOT NULL,
  PRIMARY KEY (id)
);
CREATE TABLE public.webchat_agent_configs (
  id uuid DEFAULT gen_random_uuid() NOT NULL,
  widget_id uuid NOT NULL,
  organization_id uuid NOT NULL,
  product_id uuid,
  agent_name text DEFAULT 'Assistente Virtual'::text,
  agent_avatar_url text,
  system_prompt text DEFAULT 'Você é um assistente virtual prestativo e amigável. Responda de forma clara e objetiva.'::text,
  knowledge_base text,
  faq jsonb DEFAULT '[]'::jsonb,
  handoff_triggers text[] DEFAULT ARRAY['falar com atendente'::text, 'falar com humano'::text, 'atendente'::text, 'quero comprar'::text, 'preço'::text, 'valor'::text],
  auto_handoff_enabled boolean DEFAULT true,
  greeting_message text DEFAULT 'Olá! Sou o assistente virtual. Como posso ajudar você hoje?'::text,
  fallback_message text DEFAULT 'Desculpe, não entendi. Posso transferir você para um atendente?'::text,
  handoff_message text DEFAULT 'Certo! Estou transferindo você para um atendente. Aguarde um momento.'::text,
  is_active boolean DEFAULT true,
  created_at timestamp with time zone DEFAULT now(),
  updated_at timestamp with time zone DEFAULT now(),
  temperature numeric DEFAULT 0.7,
  max_tokens integer DEFAULT 500,
  persona_style text DEFAULT 'friendly'::text,
  use_product_brain boolean DEFAULT true,
  collect_before_chat boolean DEFAULT true,
  required_fields text[] DEFAULT ARRAY['name'::text, 'whatsapp'::text],
  welcome_flow jsonb DEFAULT '[]'::jsonb,
  sales_prompt text,
  sales_context text,
  chunked_messages_enabled boolean DEFAULT true,
  typing_delay_ms integer DEFAULT 1500,
  max_message_length integer DEFAULT 150,
  PRIMARY KEY (id)
);
CREATE TABLE public.webchat_assignment_events (
  id uuid DEFAULT gen_random_uuid() NOT NULL,
  conversation_id uuid NOT NULL,
  from_user_id uuid,
  to_user_id uuid,
  action text NOT NULL,
  created_at timestamp with time zone DEFAULT now(),
  PRIMARY KEY (id)
);
CREATE TABLE public.webchat_conversations (
  id uuid DEFAULT gen_random_uuid() NOT NULL,
  organization_id uuid NOT NULL,
  widget_id uuid,
  channel text DEFAULT 'web_chat'::text NOT NULL,
  status webchat_conversation_status DEFAULT 'bot_active'::webchat_conversation_status NOT NULL,
  visitor_id text NOT NULL,
  visitor_name text,
  visitor_email text,
  visitor_phone text,
  visitor_ip text,
  visitor_user_agent text,
  assigned_user_id uuid,
  lead_id uuid,
  current_page_url text,
  referrer_url text,
  utm_source text,
  utm_medium text,
  utm_campaign text,
  utm_content text,
  utm_term text,
  last_message_at timestamp with time zone,
  unread_count_agents integer DEFAULT 0,
  first_response_at timestamp with time zone,
  metadata jsonb DEFAULT '{}'::jsonb,
  created_at timestamp with time zone DEFAULT now(),
  updated_at timestamp with time zone DEFAULT now(),
  closed_at timestamp with time zone,
  visitor_whatsapp text,
  lead_created_at timestamp with time zone,
  data_collected boolean DEFAULT false,
  collected_data jsonb DEFAULT '{}'::jsonb,
  current_flow_id uuid,
  current_block_id text,
  flow_variables jsonb DEFAULT '{}'::jsonb,
  flow_completed boolean DEFAULT false,
  current_agent_id uuid,
  evolution_instance_id uuid,
  orchestrator_state text DEFAULT 'triagem'::text NOT NULL,
  orchestrator_context text,
  orchestrator_question_count integer DEFAULT 0 NOT NULL,
  detected_intent text,
  flow_source text,
  sector_id uuid,
  meeting_scheduled_at timestamp with time zone,
  meeting_event_id text,
  meeting_metadata jsonb,
  visitor_avatar_url text,
  product_id uuid,
  accepted_at timestamp with time zone,
  accepted_by uuid,
  needs_human boolean DEFAULT false NOT NULL,
  PRIMARY KEY (id)
);
CREATE TABLE public.webchat_messages (
  id uuid DEFAULT gen_random_uuid() NOT NULL,
  conversation_id uuid NOT NULL,
  direction text NOT NULL,
  sender_type text NOT NULL,
  sender_id uuid,
  content text NOT NULL,
  content_type text DEFAULT 'text'::text,
  metadata jsonb DEFAULT '{}'::jsonb,
  created_at timestamp with time zone DEFAULT now(),
  message_type text DEFAULT 'text'::text,
  buttons jsonb,
  video_url text,
  is_deleted boolean DEFAULT false,
  edited_at timestamp with time zone,
  original_content text,
  reply_to_message_id uuid,
  is_starred boolean DEFAULT false,
  forwarded_from_message_id uuid,
  PRIMARY KEY (id)
);
CREATE TABLE public.webchat_widgets (
  id uuid DEFAULT gen_random_uuid() NOT NULL,
  organization_id uuid NOT NULL,
  name text DEFAULT 'Widget Principal'::text NOT NULL,
  is_active boolean DEFAULT true,
  primary_color text DEFAULT '#14B8A6'::text,
  secondary_color text DEFAULT '#0F172A'::text,
  welcome_message text DEFAULT 'Olá! Como posso ajudar?'::text,
  placeholder_text text DEFAULT 'Digite sua mensagem...'::text,
  "position" text DEFAULT 'bottom-right'::text,
  avatar_url text,
  auto_open_delay integer,
  business_hours jsonb DEFAULT '{"enabled": false}'::jsonb,
  offline_message text DEFAULT 'Estamos offline no momento. Deixe sua mensagem!'::text,
  collect_email boolean DEFAULT false,
  collect_phone boolean DEFAULT false,
  collect_name boolean DEFAULT true,
  created_at timestamp with time zone DEFAULT now(),
  updated_at timestamp with time zone DEFAULT now(),
  product_id uuid,
  PRIMARY KEY (id)
);
CREATE TABLE public.webhook_logs (
  id uuid DEFAULT gen_random_uuid() NOT NULL,
  webhook_id uuid NOT NULL,
  request_method text NOT NULL,
  request_headers jsonb,
  request_body jsonb,
  request_ip text,
  parsed_fields jsonb,
  status text DEFAULT 'pending'::text,
  actions_executed jsonb DEFAULT '[]'::jsonb,
  error_message text,
  lead_id uuid,
  processing_time_ms integer,
  created_at timestamp with time zone DEFAULT now(),
  PRIMARY KEY (id)
);
CREATE TABLE public.webhook_sample_requests (
  id uuid DEFAULT gen_random_uuid() NOT NULL,
  webhook_id uuid NOT NULL,
  name text,
  request_body jsonb NOT NULL,
  extracted_fields jsonb NOT NULL,
  is_default boolean DEFAULT false,
  created_at timestamp with time zone DEFAULT now(),
  PRIMARY KEY (id)
);
CREATE TABLE public.webhooks (
  id uuid DEFAULT gen_random_uuid() NOT NULL,
  organization_id uuid NOT NULL,
  name text NOT NULL,
  slug text NOT NULL,
  description text,
  is_active boolean DEFAULT false,
  is_test_mode boolean DEFAULT true,
  secret_key text,
  allowed_ips text[],
  product_id uuid,
  actions jsonb DEFAULT '[]'::jsonb,
  identification_config jsonb DEFAULT '{}'::jsonb,
  requests_count integer DEFAULT 0,
  requests_this_month integer DEFAULT 0,
  last_request_at timestamp with time zone,
  created_at timestamp with time zone DEFAULT now(),
  updated_at timestamp with time zone DEFAULT now(),
  created_by uuid,
  squad_id uuid,
  PRIMARY KEY (id)
);
-- ============================================================
-- 03_constraints_and_indexes.sql
-- ============================================================

-- FOREIGN KEYS
ALTER TABLE public.admin_agent_messages ADD CONSTRAINT admin_agent_messages_organization_id_fkey FOREIGN KEY (organization_id) REFERENCES organizations(id) ON DELETE CASCADE;
ALTER TABLE public.admin_notifications ADD CONSTRAINT admin_notifications_created_by_fkey FOREIGN KEY (created_by) REFERENCES profiles(id);
ALTER TABLE public.admin_notifications ADD CONSTRAINT admin_notifications_organization_id_fkey FOREIGN KEY (organization_id) REFERENCES organizations(id) ON DELETE CASCADE;
ALTER TABLE public.agent_action_logs ADD CONSTRAINT agent_action_logs_agent_id_fkey FOREIGN KEY (agent_id) REFERENCES product_agents(id) ON DELETE SET NULL;
ALTER TABLE public.agent_action_logs ADD CONSTRAINT agent_action_logs_conversation_id_fkey FOREIGN KEY (conversation_id) REFERENCES webchat_conversations(id) ON DELETE SET NULL;
ALTER TABLE public.agent_action_logs ADD CONSTRAINT agent_action_logs_lead_id_fkey FOREIGN KEY (lead_id) REFERENCES leads(id) ON DELETE SET NULL;
ALTER TABLE public.agent_action_logs ADD CONSTRAINT agent_action_logs_organization_id_fkey FOREIGN KEY (organization_id) REFERENCES organizations(id) ON DELETE CASCADE;
ALTER TABLE public.agent_action_logs ADD CONSTRAINT agent_action_logs_product_id_fkey FOREIGN KEY (product_id) REFERENCES products(id) ON DELETE SET NULL;
ALTER TABLE public.agent_activation_logs ADD CONSTRAINT agent_activation_logs_conversation_id_fkey FOREIGN KEY (conversation_id) REFERENCES webchat_conversations(id) ON DELETE SET NULL;
ALTER TABLE public.agent_activation_logs ADD CONSTRAINT agent_activation_logs_from_agent_id_fkey FOREIGN KEY (from_agent_id) REFERENCES product_agents(id) ON DELETE SET NULL;
ALTER TABLE public.agent_activation_logs ADD CONSTRAINT agent_activation_logs_lead_id_fkey FOREIGN KEY (lead_id) REFERENCES leads(id) ON DELETE SET NULL;
ALTER TABLE public.agent_activation_logs ADD CONSTRAINT agent_activation_logs_organization_id_fkey FOREIGN KEY (organization_id) REFERENCES organizations(id) ON DELETE CASCADE;
ALTER TABLE public.agent_activation_logs ADD CONSTRAINT agent_activation_logs_product_id_fkey FOREIGN KEY (product_id) REFERENCES products(id) ON DELETE SET NULL;
ALTER TABLE public.agent_activation_logs ADD CONSTRAINT agent_activation_logs_to_agent_id_fkey FOREIGN KEY (to_agent_id) REFERENCES product_agents(id) ON DELETE SET NULL;
ALTER TABLE public.agent_post_sale_scenarios ADD CONSTRAINT agent_post_sale_scenarios_created_by_fkey FOREIGN KEY (created_by) REFERENCES auth.users(id) ON DELETE SET NULL;
ALTER TABLE public.agent_post_sale_scenarios ADD CONSTRAINT agent_post_sale_scenarios_organization_id_fkey FOREIGN KEY (organization_id) REFERENCES organizations(id) ON DELETE CASCADE;
ALTER TABLE public.agent_routing_rules ADD CONSTRAINT agent_routing_rules_target_specialist_id_fkey FOREIGN KEY (target_specialist_id) REFERENCES agent_specialists(id) ON DELETE CASCADE;
ALTER TABLE public.agent_training_materials ADD CONSTRAINT agent_training_materials_agent_id_fkey FOREIGN KEY (agent_id) REFERENCES product_agents(id) ON DELETE CASCADE;
ALTER TABLE public.agent_training_materials ADD CONSTRAINT agent_training_materials_organization_id_fkey FOREIGN KEY (organization_id) REFERENCES organizations(id) ON DELETE CASCADE;
ALTER TABLE public.agent_training_materials ADD CONSTRAINT agent_training_materials_product_id_fkey FOREIGN KEY (product_id) REFERENCES products(id);
ALTER TABLE public.ai_audits ADD CONSTRAINT ai_audits_interaction_id_fkey FOREIGN KEY (interaction_id) REFERENCES interactions(id) ON DELETE CASCADE;
ALTER TABLE public.ai_insights ADD CONSTRAINT ai_insights_organization_id_fkey FOREIGN KEY (organization_id) REFERENCES organizations(id) ON DELETE CASCADE;
ALTER TABLE public.ai_insights ADD CONSTRAINT ai_insights_product_id_fkey FOREIGN KEY (product_id) REFERENCES products(id) ON DELETE CASCADE;
ALTER TABLE public.ai_insights ADD CONSTRAINT ai_insights_user_id_fkey FOREIGN KEY (user_id) REFERENCES auth.users(id) ON DELETE CASCADE;
ALTER TABLE public.ai_knowledge_base ADD CONSTRAINT ai_knowledge_base_organization_id_fkey FOREIGN KEY (organization_id) REFERENCES organizations(id) ON DELETE CASCADE;
ALTER TABLE public.ai_knowledge_base ADD CONSTRAINT ai_knowledge_base_product_id_fkey FOREIGN KEY (product_id) REFERENCES products(id) ON DELETE CASCADE;
ALTER TABLE public.ai_outreach_queue ADD CONSTRAINT ai_outreach_queue_agent_id_fkey FOREIGN KEY (agent_id) REFERENCES product_agents(id) ON DELETE SET NULL;
ALTER TABLE public.ai_outreach_queue ADD CONSTRAINT ai_outreach_queue_conversation_id_fkey FOREIGN KEY (conversation_id) REFERENCES webchat_conversations(id) ON DELETE SET NULL;
ALTER TABLE public.ai_outreach_queue ADD CONSTRAINT ai_outreach_queue_lead_id_fkey FOREIGN KEY (lead_id) REFERENCES leads(id) ON DELETE CASCADE;
ALTER TABLE public.ai_outreach_queue ADD CONSTRAINT ai_outreach_queue_organization_id_fkey FOREIGN KEY (organization_id) REFERENCES organizations(id) ON DELETE CASCADE;
ALTER TABLE public.ai_outreach_queue ADD CONSTRAINT ai_outreach_queue_product_id_fkey FOREIGN KEY (product_id) REFERENCES products(id) ON DELETE SET NULL;
ALTER TABLE public.ai_outreach_queue ADD CONSTRAINT ai_outreach_queue_webhook_id_fkey FOREIGN KEY (webhook_id) REFERENCES webhooks(id) ON DELETE SET NULL;
ALTER TABLE public.ai_prompt_variants ADD CONSTRAINT ai_prompt_variants_experiment_id_fkey FOREIGN KEY (experiment_id) REFERENCES ai_prompt_experiments(id) ON DELETE CASCADE;
ALTER TABLE public.ai_response_feedback ADD CONSTRAINT ai_response_feedback_conversation_id_fkey FOREIGN KEY (conversation_id) REFERENCES webchat_conversations(id) ON DELETE CASCADE;
ALTER TABLE public.ai_response_feedback ADD CONSTRAINT ai_response_feedback_created_by_fkey FOREIGN KEY (created_by) REFERENCES profiles(id);
ALTER TABLE public.ai_response_feedback ADD CONSTRAINT ai_response_feedback_message_id_fkey FOREIGN KEY (message_id) REFERENCES webchat_messages(id) ON DELETE CASCADE;
ALTER TABLE public.ai_response_feedback ADD CONSTRAINT ai_response_feedback_organization_id_fkey FOREIGN KEY (organization_id) REFERENCES organizations(id);
ALTER TABLE public.auto_notification_settings ADD CONSTRAINT auto_notification_settings_organization_id_fkey FOREIGN KEY (organization_id) REFERENCES organizations(id) ON DELETE CASCADE;
ALTER TABLE public.availability_overrides ADD CONSTRAINT availability_overrides_organization_id_fkey FOREIGN KEY (organization_id) REFERENCES organizations(id) ON DELETE CASCADE;
ALTER TABLE public.availability_overrides ADD CONSTRAINT availability_overrides_user_id_fkey FOREIGN KEY (user_id) REFERENCES profiles(id) ON DELETE CASCADE;
ALTER TABLE public.billing_history ADD CONSTRAINT billing_history_organization_id_fkey FOREIGN KEY (organization_id) REFERENCES organizations(id) ON DELETE SET NULL;
ALTER TABLE public.billing_history ADD CONSTRAINT billing_history_subscription_id_fkey FOREIGN KEY (subscription_id) REFERENCES subscriptions(id) ON DELETE SET NULL;
ALTER TABLE public.booking_event_types ADD CONSTRAINT booking_event_types_organization_id_fkey FOREIGN KEY (organization_id) REFERENCES organizations(id) ON DELETE CASCADE;
ALTER TABLE public.booking_event_types ADD CONSTRAINT booking_event_types_user_id_fkey FOREIGN KEY (user_id) REFERENCES profiles(id) ON DELETE CASCADE;
ALTER TABLE public.booking_requests ADD CONSTRAINT booking_requests_calendar_event_id_fkey FOREIGN KEY (calendar_event_id) REFERENCES calendar_events(id) ON DELETE SET NULL;
ALTER TABLE public.booking_requests ADD CONSTRAINT booking_requests_event_type_id_fkey FOREIGN KEY (event_type_id) REFERENCES booking_event_types(id) ON DELETE CASCADE;
ALTER TABLE public.booking_requests ADD CONSTRAINT booking_requests_host_user_id_fkey FOREIGN KEY (host_user_id) REFERENCES profiles(id) ON DELETE CASCADE;
ALTER TABLE public.booking_requests ADD CONSTRAINT booking_requests_lead_id_fkey FOREIGN KEY (lead_id) REFERENCES leads(id) ON DELETE SET NULL;
ALTER TABLE public.booking_requests ADD CONSTRAINT booking_requests_organization_id_fkey FOREIGN KEY (organization_id) REFERENCES organizations(id) ON DELETE CASCADE;
ALTER TABLE public.business_holidays ADD CONSTRAINT business_holidays_organization_id_fkey FOREIGN KEY (organization_id) REFERENCES organizations(id) ON DELETE CASCADE;
ALTER TABLE public.business_hours ADD CONSTRAINT business_hours_organization_id_fkey FOREIGN KEY (organization_id) REFERENCES organizations(id) ON DELETE CASCADE;
ALTER TABLE public.cadence_templates ADD CONSTRAINT cadence_templates_product_id_fkey FOREIGN KEY (product_id) REFERENCES products(id) ON DELETE CASCADE;
ALTER TABLE public.cakto_credentials ADD CONSTRAINT cakto_credentials_organization_id_fkey FOREIGN KEY (organization_id) REFERENCES organizations(id) ON DELETE CASCADE;
ALTER TABLE public.cakto_orders ADD CONSTRAINT cakto_orders_assigned_to_fkey FOREIGN KEY (assigned_to) REFERENCES auth.users(id) ON DELETE SET NULL;
ALTER TABLE public.cakto_orders ADD CONSTRAINT cakto_orders_lead_id_fkey FOREIGN KEY (lead_id) REFERENCES leads(id) ON DELETE SET NULL;
ALTER TABLE public.cakto_orders ADD CONSTRAINT cakto_orders_offer_id_fkey FOREIGN KEY (offer_id) REFERENCES product_offers(id) ON DELETE SET NULL;
ALTER TABLE public.cakto_orders ADD CONSTRAINT cakto_orders_organization_id_fkey FOREIGN KEY (organization_id) REFERENCES organizations(id) ON DELETE CASCADE;
ALTER TABLE public.cakto_orders ADD CONSTRAINT cakto_orders_product_id_fkey FOREIGN KEY (product_id) REFERENCES products(id) ON DELETE SET NULL;
ALTER TABLE public.cakto_recovery_config ADD CONSTRAINT cakto_recovery_config_organization_id_fkey FOREIGN KEY (organization_id) REFERENCES organizations(id) ON DELETE CASCADE;
ALTER TABLE public.cakto_recovery_config ADD CONSTRAINT cakto_recovery_config_recovery_agent_id_fkey FOREIGN KEY (recovery_agent_id) REFERENCES product_agents(id) ON DELETE SET NULL;
ALTER TABLE public.cakto_recovery_dispatches ADD CONSTRAINT cakto_recovery_dispatches_agent_id_fkey FOREIGN KEY (agent_id) REFERENCES product_agents(id) ON DELETE SET NULL;
ALTER TABLE public.cakto_recovery_dispatches ADD CONSTRAINT cakto_recovery_dispatches_cakto_order_id_fkey FOREIGN KEY (cakto_order_id) REFERENCES cakto_orders(id) ON DELETE SET NULL;
ALTER TABLE public.cakto_recovery_dispatches ADD CONSTRAINT cakto_recovery_dispatches_lead_id_fkey FOREIGN KEY (lead_id) REFERENCES leads(id) ON DELETE SET NULL;
ALTER TABLE public.cakto_recovery_dispatches ADD CONSTRAINT cakto_recovery_dispatches_organization_id_fkey FOREIGN KEY (organization_id) REFERENCES organizations(id) ON DELETE CASCADE;
ALTER TABLE public.calendar_events ADD CONSTRAINT calendar_events_deal_id_fkey FOREIGN KEY (deal_id) REFERENCES deals(id) ON DELETE SET NULL;
ALTER TABLE public.calendar_events ADD CONSTRAINT calendar_events_lead_id_fkey FOREIGN KEY (lead_id) REFERENCES leads(id) ON DELETE SET NULL;
ALTER TABLE public.calendar_events ADD CONSTRAINT calendar_events_organization_id_fkey FOREIGN KEY (organization_id) REFERENCES organizations(id) ON DELETE CASCADE;
ALTER TABLE public.calendar_events ADD CONSTRAINT calendar_events_parent_event_id_fkey FOREIGN KEY (parent_event_id) REFERENCES calendar_events(id) ON DELETE CASCADE;
ALTER TABLE public.calendar_events ADD CONSTRAINT calendar_events_product_id_fkey FOREIGN KEY (product_id) REFERENCES products(id) ON DELETE SET NULL;
ALTER TABLE public.capture_funnels ADD CONSTRAINT capture_funnels_assigned_squad_id_fkey FOREIGN KEY (assigned_squad_id) REFERENCES sales_squads(id) ON DELETE SET NULL;
ALTER TABLE public.capture_funnels ADD CONSTRAINT capture_funnels_assigned_user_id_fkey FOREIGN KEY (assigned_user_id) REFERENCES profiles(id) ON DELETE SET NULL;
ALTER TABLE public.capture_funnels ADD CONSTRAINT capture_funnels_created_by_fkey FOREIGN KEY (created_by) REFERENCES profiles(id) ON DELETE SET NULL;
ALTER TABLE public.capture_funnels ADD CONSTRAINT capture_funnels_organization_id_fkey FOREIGN KEY (organization_id) REFERENCES organizations(id) ON DELETE CASCADE;
ALTER TABLE public.capture_funnels ADD CONSTRAINT capture_funnels_product_id_fkey FOREIGN KEY (product_id) REFERENCES products(id) ON DELETE CASCADE;
ALTER TABLE public.catalog_sync_logs ADD CONSTRAINT catalog_sync_logs_created_by_fkey FOREIGN KEY (created_by) REFERENCES profiles(id) ON DELETE SET NULL;
ALTER TABLE public.catalog_sync_logs ADD CONSTRAINT catalog_sync_logs_organization_id_fkey FOREIGN KEY (organization_id) REFERENCES organizations(id) ON DELETE CASCADE;
ALTER TABLE public.catalog_sync_logs ADD CONSTRAINT catalog_sync_logs_product_id_fkey FOREIGN KEY (product_id) REFERENCES products(id) ON DELETE SET NULL;
ALTER TABLE public.chat_flows ADD CONSTRAINT chat_flows_created_by_fkey FOREIGN KEY (created_by) REFERENCES profiles(id);
ALTER TABLE public.chat_flows ADD CONSTRAINT chat_flows_organization_id_fkey FOREIGN KEY (organization_id) REFERENCES organizations(id) ON DELETE CASCADE;
ALTER TABLE public.chat_flows ADD CONSTRAINT chat_flows_product_id_fkey FOREIGN KEY (product_id) REFERENCES products(id) ON DELETE CASCADE;
ALTER TABLE public.commission_rules ADD CONSTRAINT commission_rules_organization_id_fkey FOREIGN KEY (organization_id) REFERENCES organizations(id) ON DELETE CASCADE;
ALTER TABLE public.commission_rules ADD CONSTRAINT commission_rules_product_id_fkey FOREIGN KEY (product_id) REFERENCES products(id) ON DELETE CASCADE;
ALTER TABLE public.commission_rules ADD CONSTRAINT commission_rules_stage_id_fkey FOREIGN KEY (stage_id) REFERENCES pipeline_stages(id) ON DELETE SET NULL;
ALTER TABLE public.commission_rules ADD CONSTRAINT commission_rules_user_id_fkey FOREIGN KEY (user_id) REFERENCES auth.users(id) ON DELETE CASCADE;
ALTER TABLE public.commissions ADD CONSTRAINT commissions_deal_id_fkey FOREIGN KEY (deal_id) REFERENCES deals(id) ON DELETE CASCADE;
ALTER TABLE public.commissions ADD CONSTRAINT commissions_organization_id_fkey FOREIGN KEY (organization_id) REFERENCES organizations(id) ON DELETE CASCADE;
ALTER TABLE public.commissions ADD CONSTRAINT commissions_product_id_fkey FOREIGN KEY (product_id) REFERENCES products(id) ON DELETE CASCADE;
ALTER TABLE public.commissions ADD CONSTRAINT commissions_rule_id_fkey FOREIGN KEY (rule_id) REFERENCES commission_rules(id) ON DELETE SET NULL;
ALTER TABLE public.conversation_notes ADD CONSTRAINT conversation_notes_conversation_id_fkey FOREIGN KEY (conversation_id) REFERENCES webchat_conversations(id) ON DELETE CASCADE;
ALTER TABLE public.conversation_notes ADD CONSTRAINT conversation_notes_user_id_fkey FOREIGN KEY (user_id) REFERENCES profiles(id);
ALTER TABLE public.conversation_transfers ADD CONSTRAINT conversation_transfers_conversation_id_fkey FOREIGN KEY (conversation_id) REFERENCES webchat_conversations(id) ON DELETE CASCADE;
ALTER TABLE public.conversation_transfers ADD CONSTRAINT conversation_transfers_created_by_fkey FOREIGN KEY (created_by) REFERENCES profiles(id);
ALTER TABLE public.conversation_transfers ADD CONSTRAINT conversation_transfers_from_user_id_fkey FOREIGN KEY (from_user_id) REFERENCES profiles(id);
ALTER TABLE public.conversation_transfers ADD CONSTRAINT conversation_transfers_to_user_id_fkey FOREIGN KEY (to_user_id) REFERENCES profiles(id);
ALTER TABLE public.custom_fields ADD CONSTRAINT custom_fields_organization_id_fkey FOREIGN KEY (organization_id) REFERENCES organizations(id) ON DELETE CASCADE;
ALTER TABLE public.deals ADD CONSTRAINT deals_lead_id_fkey FOREIGN KEY (lead_id) REFERENCES leads(id) ON DELETE CASCADE;
ALTER TABLE public.deals ADD CONSTRAINT deals_organization_id_fkey FOREIGN KEY (organization_id) REFERENCES organizations(id) ON DELETE CASCADE;
ALTER TABLE public.deals ADD CONSTRAINT deals_product_id_fkey FOREIGN KEY (product_id) REFERENCES products(id) ON DELETE CASCADE;
ALTER TABLE public.distribution_config ADD CONSTRAINT distribution_config_organization_id_fkey FOREIGN KEY (organization_id) REFERENCES organizations(id) ON DELETE CASCADE;
ALTER TABLE public.distribution_config ADD CONSTRAINT distribution_config_squad_id_fkey FOREIGN KEY (squad_id) REFERENCES sales_squads(id) ON DELETE CASCADE;
ALTER TABLE public.email_templates ADD CONSTRAINT email_templates_organization_id_fkey FOREIGN KEY (organization_id) REFERENCES organizations(id) ON DELETE CASCADE;
ALTER TABLE public.evolution_instances ADD CONSTRAINT evolution_instances_organization_id_fkey FOREIGN KEY (organization_id) REFERENCES organizations(id) ON DELETE CASCADE;
ALTER TABLE public.facebook_lead_integrations ADD CONSTRAINT facebook_lead_integrations_assigned_squad_id_fkey FOREIGN KEY (assigned_squad_id) REFERENCES sales_squads(id);
ALTER TABLE public.facebook_lead_integrations ADD CONSTRAINT facebook_lead_integrations_assigned_user_id_fkey FOREIGN KEY (assigned_user_id) REFERENCES profiles(id);
ALTER TABLE public.facebook_lead_integrations ADD CONSTRAINT facebook_lead_integrations_organization_id_fkey FOREIGN KEY (organization_id) REFERENCES organizations(id) ON DELETE CASCADE;
ALTER TABLE public.facebook_lead_integrations ADD CONSTRAINT facebook_lead_integrations_product_id_fkey FOREIGN KEY (product_id) REFERENCES products(id) ON DELETE CASCADE;
ALTER TABLE public.facebook_lead_logs ADD CONSTRAINT facebook_lead_logs_integration_id_fkey FOREIGN KEY (integration_id) REFERENCES facebook_lead_integrations(id) ON DELETE CASCADE;
ALTER TABLE public.facebook_lead_logs ADD CONSTRAINT facebook_lead_logs_lead_id_fkey FOREIGN KEY (lead_id) REFERENCES leads(id);
ALTER TABLE public.form_blocks ADD CONSTRAINT form_blocks_form_id_fkey FOREIGN KEY (form_id) REFERENCES forms(id) ON DELETE CASCADE;
ALTER TABLE public.form_submissions ADD CONSTRAINT form_submissions_form_id_fkey FOREIGN KEY (form_id) REFERENCES forms(id) ON DELETE CASCADE;
ALTER TABLE public.form_submissions ADD CONSTRAINT form_submissions_lead_id_fkey FOREIGN KEY (lead_id) REFERENCES leads(id) ON DELETE SET NULL;
ALTER TABLE public.form_templates ADD CONSTRAINT form_templates_created_by_fkey FOREIGN KEY (created_by) REFERENCES profiles(id);
ALTER TABLE public.form_templates ADD CONSTRAINT form_templates_organization_id_fkey FOREIGN KEY (organization_id) REFERENCES organizations(id) ON DELETE CASCADE;
ALTER TABLE public.forms ADD CONSTRAINT forms_assigned_squad_id_fkey FOREIGN KEY (assigned_squad_id) REFERENCES sales_squads(id);
ALTER TABLE public.forms ADD CONSTRAINT forms_created_by_fkey FOREIGN KEY (created_by) REFERENCES profiles(id);
ALTER TABLE public.forms ADD CONSTRAINT forms_organization_id_fkey FOREIGN KEY (organization_id) REFERENCES organizations(id) ON DELETE CASCADE;
ALTER TABLE public.forms ADD CONSTRAINT forms_product_id_fkey FOREIGN KEY (product_id) REFERENCES products(id) ON DELETE CASCADE;
ALTER TABLE public.funnel_analytics ADD CONSTRAINT funnel_analytics_funnel_id_fkey FOREIGN KEY (funnel_id) REFERENCES capture_funnels(id) ON DELETE CASCADE;
ALTER TABLE public.funnel_webhook_logs ADD CONSTRAINT funnel_webhook_logs_funnel_id_fkey FOREIGN KEY (funnel_id) REFERENCES capture_funnels(id) ON DELETE CASCADE;
ALTER TABLE public.funnel_webhook_logs ADD CONSTRAINT funnel_webhook_logs_lead_id_fkey FOREIGN KEY (lead_id) REFERENCES leads(id) ON DELETE SET NULL;
ALTER TABLE public.funnel_webhook_logs ADD CONSTRAINT funnel_webhook_logs_organization_id_fkey FOREIGN KEY (organization_id) REFERENCES organizations(id) ON DELETE CASCADE;
ALTER TABLE public.google_calendar_connections ADD CONSTRAINT google_calendar_connections_organization_id_fkey FOREIGN KEY (organization_id) REFERENCES organizations(id) ON DELETE CASCADE;
ALTER TABLE public.help_article_feedback ADD CONSTRAINT help_article_feedback_article_id_fkey FOREIGN KEY (article_id) REFERENCES help_articles(id) ON DELETE CASCADE;
ALTER TABLE public.help_articles ADD CONSTRAINT help_articles_category_id_fkey FOREIGN KEY (category_id) REFERENCES help_categories(id) ON DELETE SET NULL;
ALTER TABLE public.help_articles ADD CONSTRAINT help_articles_related_release_id_fkey FOREIGN KEY (related_release_id) REFERENCES platform_releases(id) ON DELETE SET NULL;
ALTER TABLE public.hotmart_credentials ADD CONSTRAINT hotmart_credentials_organization_id_fkey FOREIGN KEY (organization_id) REFERENCES organizations(id) ON DELETE CASCADE;
ALTER TABLE public.hotmart_orders ADD CONSTRAINT hotmart_orders_organization_id_fkey FOREIGN KEY (organization_id) REFERENCES organizations(id) ON DELETE CASCADE;
ALTER TABLE public.hotmart_orders ADD CONSTRAINT hotmart_orders_product_id_fkey FOREIGN KEY (product_id) REFERENCES products(id) ON DELETE SET NULL;
ALTER TABLE public.hotmart_product_mapping ADD CONSTRAINT hotmart_product_mapping_organization_id_fkey FOREIGN KEY (organization_id) REFERENCES organizations(id) ON DELETE CASCADE;
ALTER TABLE public.hotmart_product_mapping ADD CONSTRAINT hotmart_product_mapping_product_id_fkey FOREIGN KEY (product_id) REFERENCES products(id) ON DELETE SET NULL;
ALTER TABLE public.integration_settings ADD CONSTRAINT integration_settings_organization_id_fkey FOREIGN KEY (organization_id) REFERENCES organizations(id) ON DELETE CASCADE;
ALTER TABLE public.interactions ADD CONSTRAINT interactions_lead_id_fkey FOREIGN KEY (lead_id) REFERENCES leads(id) ON DELETE CASCADE;
ALTER TABLE public.interactions ADD CONSTRAINT interactions_user_id_fkey FOREIGN KEY (user_id) REFERENCES auth.users(id) ON DELETE SET NULL;
ALTER TABLE public.lead_notes ADD CONSTRAINT lead_notes_author_id_fkey FOREIGN KEY (author_id) REFERENCES profiles(id) ON DELETE CASCADE;
ALTER TABLE public.lead_notes ADD CONSTRAINT lead_notes_lead_id_fkey FOREIGN KEY (lead_id) REFERENCES leads(id) ON DELETE CASCADE;
ALTER TABLE public.lead_queue ADD CONSTRAINT lead_queue_assigned_to_fkey FOREIGN KEY (assigned_to) REFERENCES profiles(id) ON DELETE SET NULL;
ALTER TABLE public.lead_queue ADD CONSTRAINT lead_queue_lead_id_fkey FOREIGN KEY (lead_id) REFERENCES leads(id) ON DELETE CASCADE;
ALTER TABLE public.lead_queue ADD CONSTRAINT lead_queue_organization_id_fkey FOREIGN KEY (organization_id) REFERENCES organizations(id) ON DELETE CASCADE;
ALTER TABLE public.lead_queue ADD CONSTRAINT lead_queue_product_id_fkey FOREIGN KEY (product_id) REFERENCES products(id) ON DELETE SET NULL;
ALTER TABLE public.lead_queue ADD CONSTRAINT lead_queue_squad_id_fkey FOREIGN KEY (squad_id) REFERENCES sales_squads(id) ON DELETE SET NULL;
ALTER TABLE public.lead_semantic_memory ADD CONSTRAINT lead_semantic_memory_lead_id_fkey FOREIGN KEY (lead_id) REFERENCES leads(id) ON DELETE CASCADE;
ALTER TABLE public.lead_stage_history ADD CONSTRAINT lead_stage_history_lead_id_fkey FOREIGN KEY (lead_id) REFERENCES leads(id) ON DELETE CASCADE;
ALTER TABLE public.lead_stage_history ADD CONSTRAINT lead_stage_history_stage_id_fkey FOREIGN KEY (stage_id) REFERENCES pipeline_stages(id) ON DELETE SET NULL;
ALTER TABLE public.lead_tag_assignments ADD CONSTRAINT lead_tag_assignments_applied_by_fkey FOREIGN KEY (applied_by) REFERENCES auth.users(id) ON DELETE SET NULL;
ALTER TABLE public.lead_tag_assignments ADD CONSTRAINT lead_tag_assignments_lead_id_fkey FOREIGN KEY (lead_id) REFERENCES leads(id) ON DELETE CASCADE;
ALTER TABLE public.lead_tag_assignments ADD CONSTRAINT lead_tag_assignments_tag_id_fkey FOREIGN KEY (tag_id) REFERENCES lead_tags(id) ON DELETE CASCADE;
ALTER TABLE public.lead_tags ADD CONSTRAINT lead_tags_created_by_fkey FOREIGN KEY (created_by) REFERENCES auth.users(id) ON DELETE SET NULL;
ALTER TABLE public.lead_tags ADD CONSTRAINT lead_tags_organization_id_fkey FOREIGN KEY (organization_id) REFERENCES organizations(id) ON DELETE CASCADE;
ALTER TABLE public.lead_transfer_history ADD CONSTRAINT lead_transfer_history_from_squad_id_fkey FOREIGN KEY (from_squad_id) REFERENCES sales_squads(id);
ALTER TABLE public.lead_transfer_history ADD CONSTRAINT lead_transfer_history_from_user_id_fkey FOREIGN KEY (from_user_id) REFERENCES profiles(id);
ALTER TABLE public.lead_transfer_history ADD CONSTRAINT lead_transfer_history_lead_id_fkey FOREIGN KEY (lead_id) REFERENCES leads(id) ON DELETE CASCADE;
ALTER TABLE public.lead_transfer_history ADD CONSTRAINT lead_transfer_history_to_squad_id_fkey FOREIGN KEY (to_squad_id) REFERENCES sales_squads(id);
ALTER TABLE public.lead_transfer_history ADD CONSTRAINT lead_transfer_history_to_user_id_fkey FOREIGN KEY (to_user_id) REFERENCES profiles(id);
ALTER TABLE public.lead_transfer_history ADD CONSTRAINT lead_transfer_history_transferred_by_fkey FOREIGN KEY (transferred_by) REFERENCES profiles(id);
ALTER TABLE public.leads ADD CONSTRAINT leads_assigned_to_fkey FOREIGN KEY (assigned_to) REFERENCES profiles(id) ON DELETE SET NULL;
ALTER TABLE public.leads ADD CONSTRAINT leads_closer_id_fkey FOREIGN KEY (closer_id) REFERENCES profiles(id) ON DELETE SET NULL;
ALTER TABLE public.leads ADD CONSTRAINT leads_current_stage_id_fkey FOREIGN KEY (current_stage_id) REFERENCES pipeline_stages(id) ON DELETE SET NULL;
ALTER TABLE public.leads ADD CONSTRAINT leads_organization_id_fkey FOREIGN KEY (organization_id) REFERENCES organizations(id) ON DELETE CASCADE;
ALTER TABLE public.leads ADD CONSTRAINT leads_product_id_fkey FOREIGN KEY (product_id) REFERENCES products(id) ON DELETE SET NULL;
ALTER TABLE public.leads ADD CONSTRAINT leads_sdr_id_fkey FOREIGN KEY (sdr_id) REFERENCES profiles(id) ON DELETE SET NULL;
ALTER TABLE public.leads ADD CONSTRAINT leads_sector_id_fkey FOREIGN KEY (sector_id) REFERENCES sectors(id) ON DELETE SET NULL;
ALTER TABLE public.leads ADD CONSTRAINT leads_squad_id_fkey FOREIGN KEY (squad_id) REFERENCES sales_squads(id) ON DELETE SET NULL;
ALTER TABLE public.mass_email_campaigns ADD CONSTRAINT mass_email_campaigns_created_by_fkey FOREIGN KEY (created_by) REFERENCES profiles(id) ON DELETE SET NULL;
ALTER TABLE public.mass_email_campaigns ADD CONSTRAINT mass_email_campaigns_organization_id_fkey FOREIGN KEY (organization_id) REFERENCES organizations(id) ON DELETE CASCADE;
ALTER TABLE public.mass_email_campaigns ADD CONSTRAINT mass_email_campaigns_template_id_fkey FOREIGN KEY (template_id) REFERENCES email_templates(id) ON DELETE SET NULL;
ALTER TABLE public.mass_email_recipients ADD CONSTRAINT mass_email_recipients_campaign_id_fkey FOREIGN KEY (campaign_id) REFERENCES mass_email_campaigns(id) ON DELETE CASCADE;
ALTER TABLE public.mass_email_recipients ADD CONSTRAINT mass_email_recipients_user_id_fkey FOREIGN KEY (user_id) REFERENCES profiles(id) ON DELETE SET NULL;
ALTER TABLE public.materials ADD CONSTRAINT materials_organization_id_fkey FOREIGN KEY (organization_id) REFERENCES organizations(id) ON DELETE CASCADE;
ALTER TABLE public.materials ADD CONSTRAINT materials_product_id_fkey FOREIGN KEY (product_id) REFERENCES products(id) ON DELETE CASCADE;
ALTER TABLE public.message_reactions ADD CONSTRAINT message_reactions_conversation_id_fkey FOREIGN KEY (conversation_id) REFERENCES webchat_conversations(id) ON DELETE CASCADE;
ALTER TABLE public.message_reactions ADD CONSTRAINT message_reactions_message_id_fkey FOREIGN KEY (message_id) REFERENCES webchat_messages(id) ON DELETE CASCADE;
ALTER TABLE public.message_reactions ADD CONSTRAINT message_reactions_user_id_fkey FOREIGN KEY (user_id) REFERENCES profiles(id) ON DELETE CASCADE;
ALTER TABLE public.notification_logs ADD CONSTRAINT notification_logs_organization_id_fkey FOREIGN KEY (organization_id) REFERENCES organizations(id) ON DELETE CASCADE;
ALTER TABLE public.notifications ADD CONSTRAINT notifications_admin_notification_id_fkey FOREIGN KEY (admin_notification_id) REFERENCES admin_notifications(id);
ALTER TABLE public.notifications ADD CONSTRAINT notifications_product_id_fkey FOREIGN KEY (product_id) REFERENCES products(id);
ALTER TABLE public.notifications ADD CONSTRAINT notifications_user_id_fkey FOREIGN KEY (user_id) REFERENCES auth.users(id) ON DELETE CASCADE;
ALTER TABLE public.objections ADD CONSTRAINT objections_organization_id_fkey FOREIGN KEY (organization_id) REFERENCES organizations(id) ON DELETE CASCADE;
ALTER TABLE public.objections ADD CONSTRAINT objections_product_id_fkey FOREIGN KEY (product_id) REFERENCES products(id) ON DELETE CASCADE;
ALTER TABLE public.orchestration_logs ADD CONSTRAINT orchestration_logs_agent_routed_to_fkey FOREIGN KEY (agent_routed_to) REFERENCES product_agents(id) ON DELETE SET NULL;
ALTER TABLE public.orchestration_logs ADD CONSTRAINT orchestration_logs_conversation_id_fkey FOREIGN KEY (conversation_id) REFERENCES webchat_conversations(id) ON DELETE SET NULL;
ALTER TABLE public.orchestration_logs ADD CONSTRAINT orchestration_logs_lead_id_fkey FOREIGN KEY (lead_id) REFERENCES leads(id) ON DELETE SET NULL;
ALTER TABLE public.orchestration_logs ADD CONSTRAINT orchestration_logs_organization_id_fkey FOREIGN KEY (organization_id) REFERENCES organizations(id) ON DELETE CASCADE;
ALTER TABLE public.orchestration_logs ADD CONSTRAINT orchestration_logs_produto_id_fkey FOREIGN KEY (produto_id) REFERENCES products(id) ON DELETE SET NULL;
ALTER TABLE public.organization_orchestrator_config ADD CONSTRAINT organization_orchestrator_config_orchestrator_agent_id_fkey FOREIGN KEY (orchestrator_agent_id) REFERENCES product_agents(id) ON DELETE SET NULL;
ALTER TABLE public.organization_orchestrator_config ADD CONSTRAINT organization_orchestrator_config_organization_id_fkey FOREIGN KEY (organization_id) REFERENCES organizations(id) ON DELETE CASCADE;
ALTER TABLE public.organizations ADD CONSTRAINT organizations_owner_id_fkey FOREIGN KEY (owner_id) REFERENCES profiles(id);
ALTER TABLE public.organizations ADD CONSTRAINT organizations_plan_id_fkey FOREIGN KEY (plan_id) REFERENCES platform_plans(id) ON DELETE SET NULL;
ALTER TABLE public.payment_links ADD CONSTRAINT payment_links_conversation_id_fkey FOREIGN KEY (conversation_id) REFERENCES webchat_conversations(id) ON DELETE SET NULL;
ALTER TABLE public.payment_links ADD CONSTRAINT payment_links_created_by_fkey FOREIGN KEY (created_by) REFERENCES profiles(id) ON DELETE SET NULL;
ALTER TABLE public.payment_links ADD CONSTRAINT payment_links_lead_id_fkey FOREIGN KEY (lead_id) REFERENCES leads(id) ON DELETE SET NULL;
ALTER TABLE public.payment_links ADD CONSTRAINT payment_links_organization_id_fkey FOREIGN KEY (organization_id) REFERENCES organizations(id) ON DELETE CASCADE;
ALTER TABLE public.pipeline_stages ADD CONSTRAINT pipeline_stages_product_id_fkey FOREIGN KEY (product_id) REFERENCES products(id) ON DELETE CASCADE;
ALTER TABLE public.platform_audit_logs ADD CONSTRAINT platform_audit_logs_actor_id_fkey FOREIGN KEY (actor_id) REFERENCES profiles(id) ON DELETE SET NULL;
ALTER TABLE public.platform_release_reads ADD CONSTRAINT platform_release_reads_release_id_fkey FOREIGN KEY (release_id) REFERENCES platform_releases(id) ON DELETE CASCADE;
ALTER TABLE public.post_sale_event_actions ADD CONSTRAINT post_sale_event_actions_agent_id_fkey FOREIGN KEY (agent_id) REFERENCES product_agents(id) ON DELETE SET NULL;
ALTER TABLE public.post_sale_event_actions ADD CONSTRAINT post_sale_event_actions_assign_sector_id_fkey FOREIGN KEY (assign_sector_id) REFERENCES sectors(id) ON DELETE SET NULL;
ALTER TABLE public.post_sale_event_actions ADD CONSTRAINT post_sale_event_actions_assign_user_id_fkey FOREIGN KEY (assign_user_id) REFERENCES profiles(id) ON DELETE SET NULL;
ALTER TABLE public.post_sale_event_actions ADD CONSTRAINT post_sale_event_actions_created_by_fkey FOREIGN KEY (created_by) REFERENCES auth.users(id) ON DELETE SET NULL;
ALTER TABLE public.post_sale_event_actions ADD CONSTRAINT post_sale_event_actions_email_template_id_fkey FOREIGN KEY (email_template_id) REFERENCES email_templates(id) ON DELETE SET NULL;
ALTER TABLE public.post_sale_event_actions ADD CONSTRAINT post_sale_event_actions_flow_id_fkey FOREIGN KEY (flow_id) REFERENCES chat_flows(id) ON DELETE SET NULL;
ALTER TABLE public.post_sale_event_actions ADD CONSTRAINT post_sale_event_actions_notify_user_id_fkey FOREIGN KEY (notify_user_id) REFERENCES profiles(id) ON DELETE SET NULL;
ALTER TABLE public.post_sale_event_actions ADD CONSTRAINT post_sale_event_actions_organization_id_fkey FOREIGN KEY (organization_id) REFERENCES organizations(id) ON DELETE CASCADE;
ALTER TABLE public.post_sale_event_actions ADD CONSTRAINT post_sale_event_actions_product_id_fkey FOREIGN KEY (product_id) REFERENCES products(id) ON DELETE CASCADE;
ALTER TABLE public.post_sale_event_actions ADD CONSTRAINT post_sale_event_actions_target_stage_id_fkey FOREIGN KEY (target_stage_id) REFERENCES pipeline_stages(id) ON DELETE SET NULL;
ALTER TABLE public.post_sale_event_logs ADD CONSTRAINT post_sale_event_logs_action_id_fkey FOREIGN KEY (action_id) REFERENCES post_sale_event_actions(id) ON DELETE SET NULL;
ALTER TABLE public.post_sale_event_logs ADD CONSTRAINT post_sale_event_logs_lead_id_fkey FOREIGN KEY (lead_id) REFERENCES leads(id) ON DELETE SET NULL;
ALTER TABLE public.post_sale_event_logs ADD CONSTRAINT post_sale_event_logs_organization_id_fkey FOREIGN KEY (organization_id) REFERENCES organizations(id) ON DELETE CASCADE;
ALTER TABLE public.post_sale_event_logs ADD CONSTRAINT post_sale_event_logs_product_id_fkey FOREIGN KEY (product_id) REFERENCES products(id) ON DELETE SET NULL;
ALTER TABLE public.product_agents ADD CONSTRAINT product_agents_created_by_fkey FOREIGN KEY (created_by) REFERENCES profiles(id);
ALTER TABLE public.product_agents ADD CONSTRAINT product_agents_evolution_instance_id_fkey FOREIGN KEY (evolution_instance_id) REFERENCES evolution_instances(id) ON DELETE SET NULL;
ALTER TABLE public.product_agents ADD CONSTRAINT product_agents_organization_id_fkey FOREIGN KEY (organization_id) REFERENCES organizations(id) ON DELETE CASCADE;
ALTER TABLE public.product_agents ADD CONSTRAINT product_agents_product_id_fkey FOREIGN KEY (product_id) REFERENCES products(id) ON DELETE CASCADE;
ALTER TABLE public.product_catalog_items ADD CONSTRAINT product_catalog_items_organization_id_fkey FOREIGN KEY (organization_id) REFERENCES organizations(id) ON DELETE CASCADE;
ALTER TABLE public.product_catalog_items ADD CONSTRAINT product_catalog_items_product_id_fkey FOREIGN KEY (product_id) REFERENCES products(id) ON DELETE SET NULL;
ALTER TABLE public.product_ctas ADD CONSTRAINT product_ctas_organization_id_fkey FOREIGN KEY (organization_id) REFERENCES organizations(id) ON DELETE CASCADE;
ALTER TABLE public.product_ctas ADD CONSTRAINT product_ctas_product_id_fkey FOREIGN KEY (product_id) REFERENCES products(id) ON DELETE CASCADE;
ALTER TABLE public.product_knowledge_sources ADD CONSTRAINT product_knowledge_sources_organization_id_fkey FOREIGN KEY (organization_id) REFERENCES organizations(id);
ALTER TABLE public.product_knowledge_sources ADD CONSTRAINT product_knowledge_sources_product_id_fkey FOREIGN KEY (product_id) REFERENCES products(id) ON DELETE CASCADE;
ALTER TABLE public.product_offers ADD CONSTRAINT product_offers_product_id_fkey FOREIGN KEY (product_id) REFERENCES products(id) ON DELETE SET NULL;
ALTER TABLE public.product_onboarding_state ADD CONSTRAINT product_onboarding_state_organization_id_fkey FOREIGN KEY (organization_id) REFERENCES organizations(id);
ALTER TABLE public.product_onboarding_state ADD CONSTRAINT product_onboarding_state_product_id_fkey FOREIGN KEY (product_id) REFERENCES products(id) ON DELETE CASCADE;
ALTER TABLE public.product_training_videos ADD CONSTRAINT product_training_videos_created_by_fkey FOREIGN KEY (created_by) REFERENCES auth.users(id);
ALTER TABLE public.product_training_videos ADD CONSTRAINT product_training_videos_organization_id_fkey FOREIGN KEY (organization_id) REFERENCES organizations(id) ON DELETE CASCADE;
ALTER TABLE public.product_training_videos ADD CONSTRAINT product_training_videos_product_id_fkey FOREIGN KEY (product_id) REFERENCES products(id) ON DELETE CASCADE;
ALTER TABLE public.products ADD CONSTRAINT products_created_by_fkey FOREIGN KEY (created_by) REFERENCES auth.users(id);
ALTER TABLE public.products ADD CONSTRAINT products_organization_id_fkey FOREIGN KEY (organization_id) REFERENCES organizations(id) ON DELETE CASCADE;
ALTER TABLE public.products ADD CONSTRAINT products_suite_id_fkey FOREIGN KEY (suite_id) REFERENCES product_suites(id) ON DELETE SET NULL;
ALTER TABLE public.profiles ADD CONSTRAINT profiles_id_fkey FOREIGN KEY (id) REFERENCES auth.users(id) ON DELETE CASCADE;
ALTER TABLE public.profiles ADD CONSTRAINT profiles_organization_id_fkey FOREIGN KEY (organization_id) REFERENCES organizations(id) ON DELETE SET NULL;
ALTER TABLE public.quick_replies ADD CONSTRAINT quick_replies_created_by_fkey FOREIGN KEY (created_by) REFERENCES profiles(id);
ALTER TABLE public.quick_replies ADD CONSTRAINT quick_replies_organization_id_fkey FOREIGN KEY (organization_id) REFERENCES organizations(id) ON DELETE CASCADE;
ALTER TABLE public.sales_goals ADD CONSTRAINT sales_goals_organization_id_fkey FOREIGN KEY (organization_id) REFERENCES organizations(id) ON DELETE CASCADE;
ALTER TABLE public.sales_goals ADD CONSTRAINT sales_goals_product_id_fkey FOREIGN KEY (product_id) REFERENCES products(id) ON DELETE CASCADE;
ALTER TABLE public.sales_squads ADD CONSTRAINT sales_squads_organization_id_fkey FOREIGN KEY (organization_id) REFERENCES organizations(id) ON DELETE CASCADE;
ALTER TABLE public.sales_squads ADD CONSTRAINT sales_squads_product_id_fkey FOREIGN KEY (product_id) REFERENCES products(id) ON DELETE SET NULL;
ALTER TABLE public.sankhya_mappings ADD CONSTRAINT sankhya_mappings_organization_id_fkey FOREIGN KEY (organization_id) REFERENCES organizations(id);
ALTER TABLE public.sankhya_sync_logs ADD CONSTRAINT sankhya_sync_logs_organization_id_fkey FOREIGN KEY (organization_id) REFERENCES organizations(id);
ALTER TABLE public.scheduled_messages ADD CONSTRAINT scheduled_messages_conversation_id_fkey FOREIGN KEY (conversation_id) REFERENCES webchat_conversations(id) ON DELETE CASCADE;
ALTER TABLE public.scheduled_messages ADD CONSTRAINT scheduled_messages_created_by_fkey FOREIGN KEY (created_by) REFERENCES auth.users(id);
ALTER TABLE public.scheduled_messages ADD CONSTRAINT scheduled_messages_organization_id_fkey FOREIGN KEY (organization_id) REFERENCES organizations(id);
ALTER TABLE public.sector_members ADD CONSTRAINT sector_members_sector_id_fkey FOREIGN KEY (sector_id) REFERENCES sectors(id) ON DELETE CASCADE;
ALTER TABLE public.sector_members ADD CONSTRAINT sector_members_user_id_fkey FOREIGN KEY (user_id) REFERENCES profiles(id) ON DELETE CASCADE;
ALTER TABLE public.squad_members ADD CONSTRAINT squad_members_squad_id_fkey FOREIGN KEY (squad_id) REFERENCES sales_squads(id) ON DELETE CASCADE;
ALTER TABLE public.stage_values ADD CONSTRAINT stage_values_product_id_fkey FOREIGN KEY (product_id) REFERENCES products(id) ON DELETE CASCADE;
ALTER TABLE public.stage_values ADD CONSTRAINT stage_values_stage_id_fkey FOREIGN KEY (stage_id) REFERENCES pipeline_stages(id) ON DELETE CASCADE;
ALTER TABLE public.subscriptions ADD CONSTRAINT subscriptions_organization_id_fkey FOREIGN KEY (organization_id) REFERENCES organizations(id) ON DELETE CASCADE;
ALTER TABLE public.subscriptions ADD CONSTRAINT subscriptions_plan_id_fkey FOREIGN KEY (plan_id) REFERENCES platform_plans(id) ON DELETE SET NULL;
ALTER TABLE public.support_messages ADD CONSTRAINT support_messages_author_id_fkey FOREIGN KEY (author_id) REFERENCES auth.users(id) ON DELETE CASCADE;
ALTER TABLE public.support_messages ADD CONSTRAINT support_messages_ticket_id_fkey FOREIGN KEY (ticket_id) REFERENCES support_tickets(id) ON DELETE CASCADE;
ALTER TABLE public.support_tickets ADD CONSTRAINT support_tickets_assigned_super_admin_fkey FOREIGN KEY (assigned_super_admin) REFERENCES auth.users(id) ON DELETE SET NULL;
ALTER TABLE public.support_tickets ADD CONSTRAINT support_tickets_created_by_fkey FOREIGN KEY (created_by) REFERENCES auth.users(id) ON DELETE CASCADE;
ALTER TABLE public.support_tickets ADD CONSTRAINT support_tickets_organization_id_fkey FOREIGN KEY (organization_id) REFERENCES organizations(id) ON DELETE CASCADE;
ALTER TABLE public.tag_automations ADD CONSTRAINT tag_automations_created_by_fkey FOREIGN KEY (created_by) REFERENCES auth.users(id) ON DELETE SET NULL;
ALTER TABLE public.tag_automations ADD CONSTRAINT tag_automations_organization_id_fkey FOREIGN KEY (organization_id) REFERENCES organizations(id) ON DELETE CASCADE;
ALTER TABLE public.tag_automations ADD CONSTRAINT tag_automations_product_id_fkey FOREIGN KEY (product_id) REFERENCES products(id) ON DELETE CASCADE;
ALTER TABLE public.tag_automations ADD CONSTRAINT tag_automations_tag_id_to_add_fkey FOREIGN KEY (tag_id_to_add) REFERENCES lead_tags(id) ON DELETE CASCADE;
ALTER TABLE public.tag_automations ADD CONSTRAINT tag_automations_tag_id_to_remove_fkey FOREIGN KEY (tag_id_to_remove) REFERENCES lead_tags(id) ON DELETE SET NULL;
ALTER TABLE public.tasks ADD CONSTRAINT tasks_created_by_fkey FOREIGN KEY (created_by) REFERENCES profiles(id) ON DELETE SET NULL;
ALTER TABLE public.tasks ADD CONSTRAINT tasks_lead_id_fkey FOREIGN KEY (lead_id) REFERENCES leads(id) ON DELETE CASCADE;
ALTER TABLE public.tasks ADD CONSTRAINT tasks_product_id_fkey FOREIGN KEY (product_id) REFERENCES products(id) ON DELETE SET NULL;
ALTER TABLE public.tasks ADD CONSTRAINT tasks_user_id_fkey FOREIGN KEY (user_id) REFERENCES auth.users(id) ON DELETE CASCADE;
ALTER TABLE public.team_invitations ADD CONSTRAINT team_invitations_invited_by_fkey FOREIGN KEY (invited_by) REFERENCES profiles(id) ON DELETE SET NULL;
ALTER TABLE public.team_invitations ADD CONSTRAINT team_invitations_organization_id_fkey FOREIGN KEY (organization_id) REFERENCES organizations(id) ON DELETE CASCADE;
ALTER TABLE public.team_invitations ADD CONSTRAINT team_invitations_squad_id_fkey FOREIGN KEY (squad_id) REFERENCES sales_squads(id) ON DELETE SET NULL;
ALTER TABLE public.user_availability ADD CONSTRAINT user_availability_organization_id_fkey FOREIGN KEY (organization_id) REFERENCES organizations(id) ON DELETE CASCADE;
ALTER TABLE public.user_availability ADD CONSTRAINT user_availability_user_id_fkey FOREIGN KEY (user_id) REFERENCES profiles(id) ON DELETE CASCADE;
ALTER TABLE public.user_permissions ADD CONSTRAINT user_permissions_organization_id_fkey FOREIGN KEY (organization_id) REFERENCES organizations(id) ON DELETE CASCADE;
ALTER TABLE public.user_permissions ADD CONSTRAINT user_permissions_user_id_fkey FOREIGN KEY (user_id) REFERENCES auth.users(id) ON DELETE CASCADE;
ALTER TABLE public.user_product_assignments ADD CONSTRAINT user_product_assignments_assigned_by_fkey FOREIGN KEY (assigned_by) REFERENCES auth.users(id);
ALTER TABLE public.user_product_assignments ADD CONSTRAINT user_product_assignments_product_id_fkey FOREIGN KEY (product_id) REFERENCES products(id) ON DELETE CASCADE;
ALTER TABLE public.user_product_assignments ADD CONSTRAINT user_product_assignments_user_id_fkey FOREIGN KEY (user_id) REFERENCES auth.users(id) ON DELETE CASCADE;
ALTER TABLE public.user_roles ADD CONSTRAINT user_roles_user_id_fkey FOREIGN KEY (user_id) REFERENCES auth.users(id) ON DELETE CASCADE;
ALTER TABLE public.user_status ADD CONSTRAINT user_status_organization_id_fkey FOREIGN KEY (organization_id) REFERENCES organizations(id) ON DELETE CASCADE;
ALTER TABLE public.user_status ADD CONSTRAINT user_status_user_id_fkey FOREIGN KEY (user_id) REFERENCES profiles(id) ON DELETE CASCADE;
ALTER TABLE public.webchat_agent_configs ADD CONSTRAINT webchat_agent_configs_organization_id_fkey FOREIGN KEY (organization_id) REFERENCES organizations(id) ON DELETE CASCADE;
ALTER TABLE public.webchat_agent_configs ADD CONSTRAINT webchat_agent_configs_product_id_fkey FOREIGN KEY (product_id) REFERENCES products(id) ON DELETE SET NULL;
ALTER TABLE public.webchat_agent_configs ADD CONSTRAINT webchat_agent_configs_widget_id_fkey FOREIGN KEY (widget_id) REFERENCES webchat_widgets(id) ON DELETE CASCADE;
ALTER TABLE public.webchat_assignment_events ADD CONSTRAINT webchat_assignment_events_conversation_id_fkey FOREIGN KEY (conversation_id) REFERENCES webchat_conversations(id) ON DELETE CASCADE;
ALTER TABLE public.webchat_assignment_events ADD CONSTRAINT webchat_assignment_events_from_user_id_fkey FOREIGN KEY (from_user_id) REFERENCES profiles(id) ON DELETE SET NULL;
ALTER TABLE public.webchat_assignment_events ADD CONSTRAINT webchat_assignment_events_to_user_id_fkey FOREIGN KEY (to_user_id) REFERENCES profiles(id) ON DELETE SET NULL;
ALTER TABLE public.webchat_conversations ADD CONSTRAINT webchat_conversations_assigned_user_id_fkey FOREIGN KEY (assigned_user_id) REFERENCES profiles(id) ON DELETE SET NULL;
ALTER TABLE public.webchat_conversations ADD CONSTRAINT webchat_conversations_current_agent_id_fkey FOREIGN KEY (current_agent_id) REFERENCES product_agents(id) ON DELETE SET NULL;
ALTER TABLE public.webchat_conversations ADD CONSTRAINT webchat_conversations_evolution_instance_id_fkey FOREIGN KEY (evolution_instance_id) REFERENCES evolution_instances(id) ON DELETE SET NULL;
ALTER TABLE public.webchat_conversations ADD CONSTRAINT webchat_conversations_lead_id_fkey FOREIGN KEY (lead_id) REFERENCES leads(id) ON DELETE SET NULL;
ALTER TABLE public.webchat_conversations ADD CONSTRAINT webchat_conversations_organization_id_fkey FOREIGN KEY (organization_id) REFERENCES organizations(id) ON DELETE CASCADE;
ALTER TABLE public.webchat_conversations ADD CONSTRAINT webchat_conversations_product_id_fkey FOREIGN KEY (product_id) REFERENCES products(id) ON DELETE SET NULL;
ALTER TABLE public.webchat_conversations ADD CONSTRAINT webchat_conversations_sector_id_fkey FOREIGN KEY (sector_id) REFERENCES sectors(id) ON DELETE SET NULL;
ALTER TABLE public.webchat_conversations ADD CONSTRAINT webchat_conversations_widget_id_fkey FOREIGN KEY (widget_id) REFERENCES webchat_widgets(id) ON DELETE CASCADE;
ALTER TABLE public.webchat_messages ADD CONSTRAINT webchat_messages_conversation_id_fkey FOREIGN KEY (conversation_id) REFERENCES webchat_conversations(id) ON DELETE CASCADE;
ALTER TABLE public.webchat_messages ADD CONSTRAINT webchat_messages_forwarded_from_message_id_fkey FOREIGN KEY (forwarded_from_message_id) REFERENCES webchat_messages(id);
ALTER TABLE public.webchat_messages ADD CONSTRAINT webchat_messages_reply_to_message_id_fkey FOREIGN KEY (reply_to_message_id) REFERENCES webchat_messages(id);
ALTER TABLE public.webchat_messages ADD CONSTRAINT webchat_messages_sender_id_fkey FOREIGN KEY (sender_id) REFERENCES profiles(id) ON DELETE SET NULL;
ALTER TABLE public.webchat_widgets ADD CONSTRAINT webchat_widgets_organization_id_fkey FOREIGN KEY (organization_id) REFERENCES organizations(id) ON DELETE CASCADE;
ALTER TABLE public.webchat_widgets ADD CONSTRAINT webchat_widgets_product_id_fkey FOREIGN KEY (product_id) REFERENCES products(id) ON DELETE CASCADE;
ALTER TABLE public.webhook_logs ADD CONSTRAINT webhook_logs_lead_id_fkey FOREIGN KEY (lead_id) REFERENCES leads(id) ON DELETE SET NULL;
ALTER TABLE public.webhook_logs ADD CONSTRAINT webhook_logs_webhook_id_fkey FOREIGN KEY (webhook_id) REFERENCES webhooks(id) ON DELETE CASCADE;
ALTER TABLE public.webhook_sample_requests ADD CONSTRAINT webhook_sample_requests_webhook_id_fkey FOREIGN KEY (webhook_id) REFERENCES webhooks(id) ON DELETE CASCADE;
ALTER TABLE public.webhooks ADD CONSTRAINT webhooks_created_by_fkey FOREIGN KEY (created_by) REFERENCES profiles(id);
ALTER TABLE public.webhooks ADD CONSTRAINT webhooks_organization_id_fkey FOREIGN KEY (organization_id) REFERENCES organizations(id);
ALTER TABLE public.webhooks ADD CONSTRAINT webhooks_product_id_fkey FOREIGN KEY (product_id) REFERENCES products(id);
ALTER TABLE public.webhooks ADD CONSTRAINT webhooks_squad_id_fkey FOREIGN KEY (squad_id) REFERENCES sales_squads(id) ON DELETE SET NULL;

-- UNIQUE CONSTRAINTS
ALTER TABLE public.auto_notification_settings ADD CONSTRAINT auto_notification_settings_organization_id_key UNIQUE (organization_id);
ALTER TABLE public.availability_overrides ADD CONSTRAINT availability_overrides_user_id_date_key UNIQUE (user_id, date);
ALTER TABLE public.booking_event_types ADD CONSTRAINT booking_event_types_user_id_slug_key UNIQUE (user_id, slug);
ALTER TABLE public.business_holidays ADD CONSTRAINT business_holidays_organization_id_date_key UNIQUE (organization_id, date);
ALTER TABLE public.business_hours ADD CONSTRAINT business_hours_organization_id_key UNIQUE (organization_id);
ALTER TABLE public.cakto_recovery_config ADD CONSTRAINT cakto_recovery_config_organization_id_key UNIQUE (organization_id);
ALTER TABLE public.custom_fields ADD CONSTRAINT custom_fields_organization_id_field_key_key UNIQUE (organization_id, field_key);
ALTER TABLE public.distribution_config ADD CONSTRAINT distribution_config_squad_id_key UNIQUE (squad_id);
ALTER TABLE public.email_templates ADD CONSTRAINT email_templates_organization_id_slug_key UNIQUE (organization_id, slug);
ALTER TABLE public.email_unsubscribe_tokens ADD CONSTRAINT email_unsubscribe_tokens_email_key UNIQUE (email);
ALTER TABLE public.email_unsubscribe_tokens ADD CONSTRAINT email_unsubscribe_tokens_token_key UNIQUE (token);
ALTER TABLE public.forms ADD CONSTRAINT forms_organization_id_slug_key UNIQUE (organization_id, slug);
ALTER TABLE public.funnel_analytics ADD CONSTRAINT funnel_analytics_funnel_id_channel_date_key UNIQUE (funnel_id, channel, date);
ALTER TABLE public.google_calendar_connections ADD CONSTRAINT google_calendar_connections_user_id_key UNIQUE (user_id);
ALTER TABLE public.help_article_feedback ADD CONSTRAINT help_article_feedback_article_id_user_id_key UNIQUE (article_id, user_id);
ALTER TABLE public.help_articles ADD CONSTRAINT help_articles_slug_key UNIQUE (slug);
ALTER TABLE public.help_categories ADD CONSTRAINT help_categories_slug_key UNIQUE (slug);
ALTER TABLE public.hotmart_credentials ADD CONSTRAINT hotmart_credentials_organization_id_key UNIQUE (organization_id);
ALTER TABLE public.hotmart_orders ADD CONSTRAINT hotmart_orders_organization_id_transaction_id_event_type_key UNIQUE (organization_id, transaction_id, event_type);
ALTER TABLE public.hotmart_product_mapping ADD CONSTRAINT hotmart_product_mapping_organization_id_hotmart_product_id_key UNIQUE (organization_id, hotmart_product_id);
ALTER TABLE public.integration_settings ADD CONSTRAINT integration_settings_organization_id_integration_type_key UNIQUE (organization_id, integration_type);
ALTER TABLE public.lead_queue ADD CONSTRAINT lead_queue_lead_id_key UNIQUE (lead_id);
ALTER TABLE public.lead_tag_assignments ADD CONSTRAINT lead_tag_assignments_lead_tag_unique UNIQUE (lead_id, tag_id);
ALTER TABLE public.lead_tags ADD CONSTRAINT lead_tags_organization_id_name_key UNIQUE (organization_id, name);
ALTER TABLE public.notification_logs ADD CONSTRAINT notification_logs_user_id_notification_type_reference_id_re_key UNIQUE (user_id, notification_type, reference_id, reference_date);
ALTER TABLE public.org_ai_credentials ADD CONSTRAINT org_ai_credentials_organization_id_provider_key UNIQUE (organization_id, provider);
ALTER TABLE public.org_ai_routing ADD CONSTRAINT org_ai_routing_organization_id_capability_key UNIQUE (organization_id, capability);
ALTER TABLE public.organization_orchestrator_config ADD CONSTRAINT organization_orchestrator_config_organization_id_key UNIQUE (organization_id);
ALTER TABLE public.platform_email_templates ADD CONSTRAINT platform_email_templates_slug_key UNIQUE (slug);
ALTER TABLE public.platform_plans ADD CONSTRAINT platform_plans_slug_key UNIQUE (slug);
ALTER TABLE public.post_sale_event_actions ADD CONSTRAINT post_sale_event_actions_unique UNIQUE (organization_id, product_id, event_type);
ALTER TABLE public.profiles ADD CONSTRAINT profiles_booking_slug_key UNIQUE (booking_slug);
ALTER TABLE public.sankhya_mappings ADD CONSTRAINT sankhya_mappings_organization_id_entity_type_local_id_key UNIQUE (organization_id, entity_type, local_id);
ALTER TABLE public.sector_members ADD CONSTRAINT sector_members_sector_id_user_id_key UNIQUE (sector_id, user_id);
ALTER TABLE public.sector_members ADD CONSTRAINT sector_members_sector_user_unique UNIQUE (sector_id, user_id);
ALTER TABLE public.sectors ADD CONSTRAINT sectors_organization_id_name_key UNIQUE (organization_id, name);
ALTER TABLE public.squad_members ADD CONSTRAINT squad_members_squad_id_user_id_key UNIQUE (squad_id, user_id);
ALTER TABLE public.stage_values ADD CONSTRAINT stage_values_stage_id_key UNIQUE (stage_id);
ALTER TABLE public.subscriptions ADD CONSTRAINT subscriptions_organization_id_key UNIQUE (organization_id);
ALTER TABLE public.suppressed_emails ADD CONSTRAINT suppressed_emails_email_key UNIQUE (email);
ALTER TABLE public.team_invitations ADD CONSTRAINT team_invitations_token_key UNIQUE (token);
ALTER TABLE public.user_availability ADD CONSTRAINT user_availability_user_id_day_of_week_start_time_key UNIQUE (user_id, day_of_week, start_time);
ALTER TABLE public.user_permissions ADD CONSTRAINT user_permissions_user_id_key UNIQUE (user_id);
ALTER TABLE public.user_product_assignments ADD CONSTRAINT user_product_assignments_user_id_product_id_key UNIQUE (user_id, product_id);
ALTER TABLE public.user_roles ADD CONSTRAINT user_roles_user_id_role_key UNIQUE (user_id, role);
ALTER TABLE public.user_status ADD CONSTRAINT user_status_user_id_key UNIQUE (user_id);
ALTER TABLE public.webchat_conversations ADD CONSTRAINT unique_visitor_session UNIQUE (widget_id, visitor_id);

-- CHECK CONSTRAINTS
ALTER TABLE public.admin_agent_messages ADD CONSTRAINT admin_agent_messages_direction_check CHECK ((direction = ANY (ARRAY['outbound'::text, 'inbound'::text])));
ALTER TABLE public.admin_agent_messages ADD CONSTRAINT admin_agent_messages_message_type_check CHECK ((message_type = ANY (ARRAY['daily_summary'::text, 'weekly_report'::text, 'realtime_alert'::text, 'reactive'::text, 'test'::text])));
ALTER TABLE public.admin_notifications ADD CONSTRAINT admin_notifications_scope_check CHECK ((scope = ANY (ARRAY['all'::text, 'product'::text, 'squad'::text, 'custom'::text])));
ALTER TABLE public.agent_post_sale_scenarios ADD CONSTRAINT agent_post_sale_scenarios_trigger_event_check CHECK ((trigger_event = ANY (ARRAY['paid'::text, 'abandoned'::text, 'refunded'::text])));
ALTER TABLE public.agent_training_materials ADD CONSTRAINT agent_training_materials_category_check CHECK ((category = ANY (ARRAY['sales_techniques'::text, 'communication'::text, 'objections'::text, 'closing'::text, 'prospecting'::text, 'negotiation'::text, 'general'::text])));
ALTER TABLE public.agent_training_materials ADD CONSTRAINT agent_training_materials_material_type_check CHECK ((material_type = ANY (ARRAY['pdf'::text, 'video'::text, 'text'::text, 'website'::text])));
ALTER TABLE public.agent_training_materials ADD CONSTRAINT agent_training_materials_processing_status_check CHECK ((processing_status = ANY (ARRAY['pending'::text, 'processing'::text, 'completed'::text, 'failed'::text])));
ALTER TABLE public.ai_audits ADD CONSTRAINT ai_audits_quality_score_check CHECK (((quality_score >= 0) AND (quality_score <= 100)));
ALTER TABLE public.ai_outreach_queue ADD CONSTRAINT ai_outreach_queue_status_check CHECK ((status = ANY (ARRAY['pending'::text, 'sent'::text, 'replied'::text, 'completed'::text, 'failed'::text])));
ALTER TABLE public.ai_response_feedback ADD CONSTRAINT ai_response_feedback_feedback_type_check CHECK ((feedback_type = ANY (ARRAY['correction'::text, 'tone'::text, 'accuracy'::text, 'content'::text])));
ALTER TABLE public.booking_event_types ADD CONSTRAINT booking_event_types_booking_experience_check CHECK ((booking_experience = ANY (ARRAY['standard'::text, 'conversational'::text])));
ALTER TABLE public.booking_requests ADD CONSTRAINT booking_requests_status_check CHECK ((status = ANY (ARRAY['pending'::text, 'confirmed'::text, 'cancelled'::text, 'completed'::text])));
ALTER TABLE public.cakto_credentials ADD CONSTRAINT cakto_credentials_scope_check CHECK ((scope = ANY (ARRAY['platform'::text, 'organization'::text])));
ALTER TABLE public.cakto_credentials ADD CONSTRAINT cakto_creds_org_required CHECK ((((scope = 'platform'::text) AND (organization_id IS NULL)) OR ((scope = 'organization'::text) AND (organization_id IS NOT NULL))));
ALTER TABLE public.cakto_orders ADD CONSTRAINT cakto_orders_provider_check CHECK ((provider = ANY (ARRAY['tucapay'::text, 'cakto'::text, 'doppus'::text, 'hotmart'::text, 'kiwify'::text, 'manual'::text])));
ALTER TABLE public.cakto_orders ADD CONSTRAINT cakto_orders_scope_check CHECK ((scope = ANY (ARRAY['platform'::text, 'organization'::text])));
ALTER TABLE public.capture_funnels ADD CONSTRAINT capture_funnels_distribution_rule_check CHECK ((distribution_rule = ANY (ARRAY['manual'::text, 'round_robin'::text, 'squad'::text, 'user'::text])));
ALTER TABLE public.capture_funnels ADD CONSTRAINT capture_funnels_status_check CHECK ((status = ANY (ARRAY['draft'::text, 'active'::text, 'paused'::text, 'archived'::text])));
ALTER TABLE public.catalog_sync_logs ADD CONSTRAINT catalog_sync_logs_status_check CHECK ((status = ANY (ARRAY['running'::text, 'completed'::text, 'failed'::text, 'cancelled'::text])));
ALTER TABLE public.commission_rules ADD CONSTRAINT commission_rules_applies_to_check CHECK ((applies_to = ANY (ARRAY['deal'::text, 'stage'::text])));
ALTER TABLE public.commission_rules ADD CONSTRAINT commission_rules_rule_type_check CHECK ((rule_type = ANY (ARRAY['percentage'::text, 'fixed'::text])));
ALTER TABLE public.commissions ADD CONSTRAINT commissions_status_check CHECK ((status = ANY (ARRAY['pending'::text, 'approved'::text, 'paid'::text, 'cancelled'::text])));
ALTER TABLE public.custom_fields ADD CONSTRAINT custom_fields_field_type_check CHECK ((field_type = ANY (ARRAY['text'::text, 'number'::text, 'select'::text, 'boolean'::text, 'date'::text])));
ALTER TABLE public.deals ADD CONSTRAINT deals_status_check CHECK ((status = ANY (ARRAY['won'::text, 'lost'::text, 'cancelled'::text])));
ALTER TABLE public.distribution_config ADD CONSTRAINT distribution_config_method_check CHECK ((method = ANY (ARRAY['round_robin'::text, 'least_busy'::text, 'performance'::text])));
ALTER TABLE public.email_send_log ADD CONSTRAINT email_send_log_status_check CHECK ((status = ANY (ARRAY['pending'::text, 'sent'::text, 'suppressed'::text, 'failed'::text, 'bounced'::text, 'complained'::text, 'dlq'::text])));
ALTER TABLE public.email_send_state ADD CONSTRAINT email_send_state_id_check CHECK ((id = 1));
ALTER TABLE public.form_blocks ADD CONSTRAINT form_blocks_block_type_check CHECK ((block_type = ANY (ARRAY['text'::text, 'email'::text, 'phone'::text, 'number'::text, 'textarea'::text, 'select'::text, 'multi_select'::text, 'yes_no'::text, 'scale'::text, 'conditional'::text, 'score'::text, 'tag'::text, 'hidden_field'::text, 'ai_question'::text, 'ai_followup'::text, 'welcome_screen'::text, 'end_screen'::text])));
ALTER TABLE public.form_submissions ADD CONSTRAINT form_submissions_status_check CHECK ((status = ANY (ARRAY['started'::text, 'abandoned'::text, 'completed'::text])));
ALTER TABLE public.form_templates ADD CONSTRAINT form_templates_category_check CHECK ((category = ANY (ARRAY['general'::text, 'qualification'::text, 'diagnostic'::text, 'pre_sale'::text, 'feedback'::text, 'survey'::text])));
ALTER TABLE public.forms ADD CONSTRAINT forms_distribution_rule_check CHECK ((distribution_rule = ANY (ARRAY['manual'::text, 'round_robin'::text, 'squad'::text, 'user'::text])));
ALTER TABLE public.forms ADD CONSTRAINT forms_status_check CHECK ((status = ANY (ARRAY['draft'::text, 'active'::text, 'paused'::text, 'archived'::text])));
ALTER TABLE public.funnel_analytics ADD CONSTRAINT funnel_analytics_channel_check CHECK ((channel = ANY (ARRAY['chat'::text, 'form'::text, 'widget'::text])));
ALTER TABLE public.help_categories ADD CONSTRAINT help_categories_visibility_check CHECK ((visibility = ANY (ARRAY['all'::text, 'super_admin_only'::text])));
ALTER TABLE public.interactions ADD CONSTRAINT interactions_direction_check CHECK ((direction = ANY (ARRAY['inbound'::text, 'outbound'::text])));
ALTER TABLE public.lead_queue ADD CONSTRAINT lead_queue_status_check CHECK ((status = ANY (ARRAY['pending'::text, 'assigned'::text, 'expired'::text])));
ALTER TABLE public.lead_tag_assignments ADD CONSTRAINT lead_tag_assignments_source_check CHECK ((source = ANY (ARRAY['manual'::text, 'flow'::text, 'ai_agent'::text, 'automation'::text, 'webhook'::text])));
ALTER TABLE public.message_reactions ADD CONSTRAINT message_reactions_check CHECK ((((reactor_type = 'agent'::text) AND (user_id IS NOT NULL) AND (visitor_id IS NULL)) OR ((reactor_type = 'visitor'::text) AND (visitor_id IS NOT NULL) AND (user_id IS NULL))));
ALTER TABLE public.message_reactions ADD CONSTRAINT message_reactions_reactor_type_check CHECK ((reactor_type = ANY (ARRAY['agent'::text, 'visitor'::text])));
ALTER TABLE public.org_ai_credentials ADD CONSTRAINT org_ai_credentials_provider_check CHECK ((provider = ANY (ARRAY['openai'::text, 'anthropic'::text, 'gemini'::text])));
ALTER TABLE public.org_ai_routing ADD CONSTRAINT org_ai_routing_capability_check CHECK ((capability = ANY (ARRAY['agent_chat'::text, 'sales_copilot'::text, 'audio_transcription'::text, 'image_vision'::text, 'content_generation'::text, 'analysis_insights'::text, 'embeddings'::text])));
ALTER TABLE public.org_ai_routing ADD CONSTRAINT org_ai_routing_provider_check CHECK ((provider = ANY (ARRAY['lovable'::text, 'openai'::text, 'anthropic'::text, 'gemini'::text])));
ALTER TABLE public.payment_links ADD CONSTRAINT payment_links_amount_check CHECK ((amount >= (0)::numeric));
ALTER TABLE public.payment_links ADD CONSTRAINT payment_links_status_check CHECK ((status = ANY (ARRAY['sent'::text, 'opened'::text, 'paid'::text, 'expired'::text, 'cancelled'::text])));
ALTER TABLE public.platform_email_templates ADD CONSTRAINT platform_email_templates_category_check CHECK ((category = ANY (ARRAY['acesso'::text, 'cobranca'::text, 'sistema'::text, 'mala_direta'::text])));
ALTER TABLE public.platform_settings ADD CONSTRAINT platform_settings_login_bg_layout_check CHECK ((login_bg_layout = ANY (ARRAY['fullscreen'::text, 'split-left'::text, 'split-right'::text])));
ALTER TABLE public.post_sale_event_actions ADD CONSTRAINT post_sale_actions_deal_outcome_check CHECK ((deal_outcome = ANY (ARRAY['none'::text, 'won'::text, 'lost'::text])));
ALTER TABLE public.post_sale_event_actions ADD CONSTRAINT post_sale_actions_deal_value_source_check CHECK ((deal_value_source = ANY (ARRAY['none'::text, 'webhook'::text, 'manual'::text])));
ALTER TABLE public.post_sale_event_actions ADD CONSTRAINT post_sale_actions_message_channel_check CHECK ((message_channel = ANY (ARRAY['whatsapp'::text, 'email'::text])));
ALTER TABLE public.post_sale_event_actions ADD CONSTRAINT post_sale_actions_send_mode_check CHECK ((send_mode = ANY (ARRAY['none'::text, 'flow'::text, 'message'::text])));
ALTER TABLE public.post_sale_event_actions ADD CONSTRAINT post_sale_event_actions_event_check CHECK ((event_type = ANY (ARRAY['compra_aprovada'::text, 'pix_gerado'::text, 'boleto_gerado'::text, 'carrinho_abandonado'::text, 'checkout_abandonado'::text, 'reembolso'::text, 'chargeback'::text, 'assinatura_cancelada'::text])));
ALTER TABLE public.product_agents ADD CONSTRAINT product_agents_quick_menu_mode_check CHECK ((quick_menu_mode = ANY (ARRAY['off'::text, 'always'::text, 'fallback'::text])));
ALTER TABLE public.product_catalog_items ADD CONSTRAINT product_catalog_items_source_type_check CHECK ((source_type = ANY (ARRAY['manual'::text, 'firecrawl'::text, 'webhook'::text, 'api'::text, 'csv'::text])));
ALTER TABLE public.product_ctas ADD CONSTRAINT product_ctas_cta_type_check CHECK ((cta_type = ANY (ARRAY['checkout'::text, 'whatsapp'::text, 'calendar'::text, 'callback'::text, 'video'::text, 'custom'::text])));
ALTER TABLE public.product_ctas ADD CONSTRAINT product_ctas_intent_level_check CHECK ((intent_level = ANY (ARRAY['high'::text, 'medium'::text, 'low'::text])));
ALTER TABLE public.product_knowledge_sources ADD CONSTRAINT product_knowledge_sources_processing_status_check CHECK (((processing_status)::text = ANY ((ARRAY['pending'::character varying, 'processing'::character varying, 'completed'::character varying, 'failed'::character varying])::text[])));
ALTER TABLE public.product_knowledge_sources ADD CONSTRAINT product_knowledge_sources_source_type_check CHECK (((source_type)::text = ANY ((ARRAY['file'::character varying, 'website'::character varying, 'youtube'::character varying, 'faq'::character varying, 'data'::character varying, 'training'::character varying])::text[])));
ALTER TABLE public.product_offers ADD CONSTRAINT product_offers_role_check CHECK ((role = ANY (ARRAY['main'::text, 'front_end'::text, 'order_bump'::text, 'upsell'::text, 'downsell'::text, 'cross_sell'::text])));
ALTER TABLE public.stage_values ADD CONSTRAINT stage_values_probability_percent_check CHECK (((probability_percent >= (0)::numeric) AND (probability_percent <= (100)::numeric)));
ALTER TABLE public.support_messages ADD CONSTRAINT support_messages_author_role_check CHECK ((author_role = ANY (ARRAY['admin'::text, 'super_admin'::text])));
ALTER TABLE public.suppressed_emails ADD CONSTRAINT suppressed_emails_reason_check CHECK ((reason = ANY (ARRAY['unsubscribe'::text, 'bounce'::text, 'complaint'::text])));
ALTER TABLE public.tag_automations ADD CONSTRAINT tag_automations_event_type_check CHECK ((event_type = ANY (ARRAY['compra_aprovada'::text, 'pix_gerado'::text, 'boleto_gerado'::text, 'checkout_abandonado'::text, 'reembolso'::text, 'chargeback'::text, 'assinatura_cancelada'::text])));
ALTER TABLE public.team_invitations ADD CONSTRAINT team_invitations_status_check CHECK ((status = ANY (ARRAY['pending'::text, 'accepted'::text, 'expired'::text, 'cancelled'::text])));
ALTER TABLE public.user_availability ADD CONSTRAINT user_availability_day_of_week_check CHECK (((day_of_week >= 0) AND (day_of_week <= 6)));
ALTER TABLE public.user_status ADD CONSTRAINT user_status_status_check CHECK ((status = ANY (ARRAY['online'::text, 'away'::text, 'offline'::text])));
ALTER TABLE public.webchat_assignment_events ADD CONSTRAINT webchat_assignment_events_action_check CHECK ((action = ANY (ARRAY['assigned'::text, 'unassigned'::text, 'transferred'::text, 'auto_assigned'::text])));
ALTER TABLE public.webchat_conversations ADD CONSTRAINT webchat_conversations_flow_source_check CHECK (((flow_source IS NULL) OR (flow_source = ANY (ARRAY['chat_flow'::text, 'funnel'::text, 'webhook_trigger'::text]))));
ALTER TABLE public.webchat_messages ADD CONSTRAINT webchat_messages_content_type_check CHECK ((content_type = ANY (ARRAY['text'::text, 'image'::text, 'file'::text, 'audio'::text])));
ALTER TABLE public.webchat_messages ADD CONSTRAINT webchat_messages_direction_check CHECK ((direction = ANY (ARRAY['inbound'::text, 'outbound'::text])));
ALTER TABLE public.webchat_messages ADD CONSTRAINT webchat_messages_sender_type_check CHECK ((sender_type = ANY (ARRAY['visitor'::text, 'bot'::text, 'agent'::text])));
ALTER TABLE public.webchat_widgets ADD CONSTRAINT webchat_widgets_position_check CHECK (("position" = ANY (ARRAY['bottom-right'::text, 'bottom-left'::text])));

-- INDEXES (excluding PK/Unique constraint indexes)
CREATE INDEX idx_admin_agent_messages_org_created ON public.admin_agent_messages USING btree (organization_id, created_at DESC);
CREATE INDEX idx_admin_agent_messages_org_type_ref ON public.admin_agent_messages USING btree (organization_id, message_type, reference_id, created_at DESC);
CREATE INDEX idx_admin_notifications_created_at ON public.admin_notifications USING btree (created_at DESC);
CREATE INDEX idx_admin_notifications_org ON public.admin_notifications USING btree (organization_id);
CREATE INDEX idx_agent_action_logs_agent ON public.agent_action_logs USING btree (agent_id);
CREATE INDEX idx_agent_action_logs_conversation ON public.agent_action_logs USING btree (conversation_id);
CREATE INDEX idx_agent_action_logs_created ON public.agent_action_logs USING btree (created_at DESC);
CREATE INDEX idx_agent_action_logs_lead ON public.agent_action_logs USING btree (lead_id);
CREATE INDEX idx_agent_activation_logs_org_created ON public.agent_activation_logs USING btree (organization_id, created_at DESC);
CREATE INDEX idx_agent_activation_logs_to_agent_created ON public.agent_activation_logs USING btree (to_agent_id, created_at DESC);
CREATE INDEX idx_agent_handoff_history_conv ON public.agent_handoff_history USING btree (conversation_id, created_at DESC);
CREATE INDEX idx_agent_handoff_history_lead ON public.agent_handoff_history USING btree (lead_id, created_at DESC);
CREATE INDEX idx_agent_handoff_history_org ON public.agent_handoff_history USING btree (organization_id, created_at DESC);
CREATE INDEX idx_post_sale_scenarios_org_event ON public.agent_post_sale_scenarios USING btree (organization_id, trigger_event, is_active, priority DESC);
CREATE INDEX idx_agent_routing_rules_org ON public.agent_routing_rules USING btree (organization_id, is_active, priority);
CREATE INDEX idx_agent_specialists_agent ON public.agent_specialists USING btree (agent_id);
CREATE INDEX idx_agent_specialists_org ON public.agent_specialists USING btree (organization_id);
CREATE INDEX idx_agent_specialists_role ON public.agent_specialists USING btree (role);
CREATE INDEX idx_agent_tool_exec_conv ON public.agent_tool_executions USING btree (conversation_id, created_at DESC);
CREATE INDEX idx_agent_tool_exec_lead ON public.agent_tool_executions USING btree (lead_id, created_at DESC);
CREATE INDEX idx_agent_tool_exec_org ON public.agent_tool_executions USING btree (organization_id, created_at DESC);
CREATE INDEX idx_agent_tool_exec_tool ON public.agent_tool_executions USING btree (tool_name, created_at DESC);
CREATE INDEX idx_training_materials_agent ON public.agent_training_materials USING btree (agent_id);
CREATE INDEX idx_training_materials_agent_active ON public.agent_training_materials USING btree (agent_id, is_active) WHERE (is_active = true);
CREATE INDEX idx_training_materials_product ON public.agent_training_materials USING btree (product_id);
CREATE INDEX idx_training_materials_product_active ON public.agent_training_materials USING btree (product_id, is_active) WHERE (is_active = true);
CREATE INDEX idx_ai_knowledge_base_category ON public.ai_knowledge_base USING btree (category);
CREATE INDEX idx_ai_knowledge_base_product ON public.ai_knowledge_base USING btree (product_id);
CREATE INDEX idx_ai_outreach_queue_followup ON public.ai_outreach_queue USING btree (next_followup_at) WHERE ((status = 'sent'::text) AND (followup_enabled = true));
CREATE INDEX idx_ai_outreach_queue_lead ON public.ai_outreach_queue USING btree (lead_id);
CREATE INDEX idx_ai_outreach_queue_org ON public.ai_outreach_queue USING btree (organization_id);
CREATE INDEX idx_ai_outreach_queue_status ON public.ai_outreach_queue USING btree (status);
CREATE INDEX idx_ai_experiments_agent ON public.ai_prompt_experiments USING btree (agent_id);
CREATE INDEX idx_ai_experiments_org ON public.ai_prompt_experiments USING btree (organization_id, status);
CREATE INDEX idx_ai_variants_exp ON public.ai_prompt_variants USING btree (experiment_id);
CREATE INDEX idx_ai_quality_agent ON public.ai_quality_evaluations USING btree (agent_id, created_at DESC);
CREATE INDEX idx_ai_quality_conv ON public.ai_quality_evaluations USING btree (conversation_id);
CREATE INDEX idx_ai_quality_org_created ON public.ai_quality_evaluations USING btree (organization_id, created_at DESC);
CREATE INDEX idx_ai_response_feedback_applied ON public.ai_response_feedback USING btree (applied_to_training);
CREATE INDEX idx_ai_response_feedback_conversation ON public.ai_response_feedback USING btree (conversation_id);
CREATE INDEX idx_ai_response_feedback_org ON public.ai_response_feedback USING btree (organization_id);
CREATE INDEX idx_ai_router_failures_org_created ON public.ai_router_failures USING btree (organization_id, created_at DESC);
CREATE INDEX idx_availability_overrides_user_date ON public.availability_overrides USING btree (user_id, date);
CREATE INDEX idx_booking_event_types_org ON public.booking_event_types USING btree (organization_id);
CREATE INDEX idx_booking_event_types_slug ON public.booking_event_types USING btree (slug);
CREATE INDEX idx_booking_event_types_user ON public.booking_event_types USING btree (user_id);
CREATE INDEX idx_booking_requests_event_type ON public.booking_requests USING btree (event_type_id);
CREATE INDEX idx_booking_requests_host ON public.booking_requests USING btree (host_user_id);
CREATE INDEX idx_booking_requests_start_time ON public.booking_requests USING btree (start_time);
CREATE INDEX idx_booking_requests_token ON public.booking_requests USING btree (confirmation_token);
CREATE INDEX idx_business_holidays_org_date ON public.business_holidays USING btree (organization_id, date);
CREATE UNIQUE INDEX cakto_credentials_org_unique ON public.cakto_credentials USING btree (organization_id) WHERE (scope = 'organization'::text);
CREATE UNIQUE INDEX cakto_credentials_platform_unique ON public.cakto_credentials USING btree (scope) WHERE (scope = 'platform'::text);
CREATE INDEX cakto_orders_lookup_idx ON public.cakto_orders USING btree (scope, organization_id, status, paid_at DESC);
CREATE UNIQUE INDEX cakto_orders_scope_org_cakto_id_key ON public.cakto_orders USING btree (scope, organization_id, cakto_id);
CREATE UNIQUE INDEX cakto_orders_unique_per_scope ON public.cakto_orders USING btree (scope, COALESCE(organization_id, '00000000-0000-0000-0000-000000000000'::uuid), cakto_id);
CREATE INDEX idx_cakto_orders_assigned_to ON public.cakto_orders USING btree (assigned_to);
CREATE INDEX idx_cakto_orders_items ON public.cakto_orders USING gin (items);
CREATE INDEX idx_cakto_orders_offer ON public.cakto_orders USING btree (offer_id);
CREATE INDEX idx_cakto_orders_product ON public.cakto_orders USING btree (product_id);
CREATE INDEX idx_cakto_orders_provider ON public.cakto_orders USING btree (organization_id, provider, paid_at DESC);
CREATE INDEX idx_recovery_dispatches_lead_event ON public.cakto_recovery_dispatches USING btree (lead_id, cakto_event, created_at DESC);
CREATE INDEX idx_recovery_dispatches_order ON public.cakto_recovery_dispatches USING btree (cakto_order_id);
CREATE INDEX idx_recovery_dispatches_org_created ON public.cakto_recovery_dispatches USING btree (organization_id, created_at DESC);
CREATE INDEX idx_calendar_events_google_event_id ON public.calendar_events USING btree (google_event_id) WHERE (google_event_id IS NOT NULL);
CREATE INDEX idx_calendar_events_google_id ON public.calendar_events USING btree (google_event_id);
CREATE INDEX idx_calendar_events_lead_id ON public.calendar_events USING btree (lead_id);
CREATE INDEX idx_calendar_events_org_id ON public.calendar_events USING btree (organization_id);
CREATE INDEX idx_calendar_events_start_time ON public.calendar_events USING btree (start_time);
CREATE INDEX idx_calendar_events_user_id ON public.calendar_events USING btree (user_id);
CREATE UNIQUE INDEX capture_funnels_org_slug_idx ON public.capture_funnels USING btree (organization_id, slug);
CREATE INDEX capture_funnels_organization_idx ON public.capture_funnels USING btree (organization_id);
CREATE INDEX capture_funnels_product_idx ON public.capture_funnels USING btree (product_id);
CREATE INDEX capture_funnels_status_idx ON public.capture_funnels USING btree (status);
CREATE INDEX catalog_sync_logs_org_product_idx ON public.catalog_sync_logs USING btree (organization_id, product_id, started_at DESC);
CREATE INDEX idx_chat_flows_org_active ON public.chat_flows USING btree (organization_id, is_active);
CREATE INDEX idx_chat_flows_product ON public.chat_flows USING btree (product_id);
CREATE INDEX idx_conversation_notes_conv ON public.conversation_notes USING btree (conversation_id);
CREATE INDEX idx_conversation_transfers_conv ON public.conversation_transfers USING btree (conversation_id);
CREATE INDEX idx_email_send_log_created ON public.email_send_log USING btree (created_at DESC);
CREATE INDEX idx_email_send_log_message ON public.email_send_log USING btree (message_id);
CREATE UNIQUE INDEX idx_email_send_log_message_sent_unique ON public.email_send_log USING btree (message_id) WHERE (status = 'sent'::text);
CREATE INDEX idx_email_send_log_recipient ON public.email_send_log USING btree (recipient_email);
CREATE INDEX idx_unsubscribe_tokens_token ON public.email_unsubscribe_tokens USING btree (token);
CREATE INDEX idx_evolution_instances_instance_id ON public.evolution_instances USING btree (instance_id);
CREATE UNIQUE INDEX idx_evolution_instances_one_default ON public.evolution_instances USING btree (organization_id) WHERE (is_default = true);
CREATE INDEX idx_evolution_instances_org ON public.evolution_instances USING btree (organization_id);
CREATE INDEX idx_fb_integrations_org ON public.facebook_lead_integrations USING btree (organization_id);
CREATE INDEX idx_fb_integrations_page ON public.facebook_lead_integrations USING btree (page_id);
CREATE INDEX idx_fb_integrations_product ON public.facebook_lead_integrations USING btree (product_id);
CREATE INDEX idx_fb_logs_integration ON public.facebook_lead_logs USING btree (integration_id);
CREATE INDEX idx_fb_logs_leadgen ON public.facebook_lead_logs USING btree (leadgen_id);
CREATE INDEX idx_fb_logs_status ON public.facebook_lead_logs USING btree (status);
CREATE INDEX idx_form_blocks_form ON public.form_blocks USING btree (form_id);
CREATE INDEX idx_form_blocks_order ON public.form_blocks USING btree (form_id, order_index);
CREATE INDEX idx_form_submissions_created ON public.form_submissions USING btree (created_at DESC);
CREATE INDEX idx_form_submissions_form ON public.form_submissions USING btree (form_id);
CREATE INDEX idx_form_submissions_lead ON public.form_submissions USING btree (lead_id);
CREATE INDEX idx_form_submissions_status ON public.form_submissions USING btree (status);
CREATE INDEX idx_form_templates_category ON public.form_templates USING btree (category);
CREATE INDEX idx_form_templates_org ON public.form_templates USING btree (organization_id);
CREATE INDEX idx_forms_organization ON public.forms USING btree (organization_id);
CREATE INDEX idx_forms_product ON public.forms USING btree (product_id);
CREATE INDEX idx_forms_slug ON public.forms USING btree (slug);
CREATE INDEX idx_forms_status ON public.forms USING btree (status);
CREATE INDEX funnel_analytics_channel_idx ON public.funnel_analytics USING btree (channel);
CREATE INDEX funnel_analytics_date_idx ON public.funnel_analytics USING btree (date);
CREATE INDEX funnel_analytics_funnel_idx ON public.funnel_analytics USING btree (funnel_id);
CREATE INDEX idx_funnel_webhook_logs_block ON public.funnel_webhook_logs USING btree (funnel_id, block_id, created_at DESC);
CREATE INDEX idx_funnel_webhook_logs_funnel ON public.funnel_webhook_logs USING btree (funnel_id, created_at DESC);
CREATE INDEX idx_funnel_webhook_logs_org ON public.funnel_webhook_logs USING btree (organization_id, created_at DESC);
CREATE INDEX idx_help_articles_category ON public.help_articles USING btree (category_id) WHERE (is_published = true);
CREATE INDEX idx_help_articles_published ON public.help_articles USING btree (is_published, published_at DESC);
CREATE INDEX idx_help_articles_tags ON public.help_articles USING gin (tags);
CREATE INDEX idx_hotmart_orders_buyer_email ON public.hotmart_orders USING btree (organization_id, buyer_email);
CREATE INDEX idx_hotmart_orders_created ON public.hotmart_orders USING btree (created_at_hotmart DESC);
CREATE INDEX idx_hotmart_orders_org ON public.hotmart_orders USING btree (organization_id);
CREATE INDEX idx_hotmart_orders_product ON public.hotmart_orders USING btree (product_id);
CREATE INDEX idx_hotmart_orders_status ON public.hotmart_orders USING btree (organization_id, status);
CREATE INDEX idx_lead_notes_author_id ON public.lead_notes USING btree (author_id);
CREATE INDEX idx_lead_notes_lead_id ON public.lead_notes USING btree (lead_id);
CREATE INDEX idx_lead_semantic_memory_created ON public.lead_semantic_memory USING btree (created_at DESC);
CREATE INDEX idx_lead_semantic_memory_embedding ON public.lead_semantic_memory USING hnsw (embedding vector_cosine_ops) WITH (m='16', ef_construction='64');
CREATE INDEX idx_lead_semantic_memory_lead ON public.lead_semantic_memory USING btree (lead_id);
CREATE INDEX idx_lead_semantic_memory_org ON public.lead_semantic_memory USING btree (organization_id);
CREATE INDEX idx_lead_tag_assignments_lead ON public.lead_tag_assignments USING btree (lead_id);
CREATE INDEX idx_lead_tag_assignments_tag ON public.lead_tag_assignments USING btree (tag_id);
CREATE INDEX idx_lead_tags_org ON public.lead_tags USING btree (organization_id);
CREATE INDEX idx_lead_transfer_history_lead_id ON public.lead_transfer_history USING btree (lead_id);
CREATE INDEX idx_leads_assigned_to ON public.leads USING btree (assigned_to);
CREATE INDEX idx_leads_closer_id ON public.leads USING btree (closer_id);
CREATE INDEX idx_leads_lead_origin ON public.leads USING btree (lead_origin);
CREATE INDEX idx_leads_product_stage ON public.leads USING btree (product_id, current_stage_id);
CREATE INDEX idx_leads_sdr_id ON public.leads USING btree (sdr_id);
CREATE INDEX idx_leads_sector ON public.leads USING btree (sector_id);
CREATE INDEX idx_leads_squad_id ON public.leads USING btree (squad_id);
CREATE INDEX idx_leads_stage_value ON public.leads USING btree (current_stage_id, deal_value);
CREATE INDEX idx_leads_utm_source ON public.leads USING btree (utm_source);
CREATE UNIQUE INDEX leads_org_phone_unique ON public.leads USING btree (organization_id, phone_normalized) WHERE ((phone_normalized IS NOT NULL) AND (phone_normalized <> ''::text));
CREATE INDEX idx_message_reactions_conversation ON public.message_reactions USING btree (conversation_id);
CREATE INDEX idx_message_reactions_message ON public.message_reactions USING btree (message_id);
CREATE UNIQUE INDEX idx_message_reactions_unique_agent ON public.message_reactions USING btree (message_id, user_id) WHERE (user_id IS NOT NULL);
CREATE UNIQUE INDEX idx_message_reactions_unique_visitor ON public.message_reactions USING btree (message_id, visitor_id) WHERE (visitor_id IS NOT NULL);
CREATE INDEX idx_notification_logs_date ON public.notification_logs USING btree (reference_date);
CREATE INDEX idx_notification_logs_type ON public.notification_logs USING btree (notification_type);
CREATE INDEX idx_notification_logs_user ON public.notification_logs USING btree (user_id);
CREATE INDEX idx_notifications_admin_notification_id ON public.notifications USING btree (admin_notification_id);
CREATE INDEX idx_orchestration_logs_conversation ON public.orchestration_logs USING btree (conversation_id, created_at DESC);
CREATE INDEX idx_orchestration_logs_org_created ON public.orchestration_logs USING btree (organization_id, created_at DESC);
CREATE INDEX idx_payment_links_conv ON public.payment_links USING btree (conversation_id);
CREATE INDEX idx_payment_links_lead ON public.payment_links USING btree (lead_id);
CREATE INDEX idx_payment_links_org ON public.payment_links USING btree (organization_id, created_at DESC);
CREATE INDEX idx_platform_plans_active ON public.platform_plans USING btree (is_active, display_order);
CREATE INDEX idx_platform_release_reads_user ON public.platform_release_reads USING btree (user_id);
CREATE INDEX idx_platform_releases_published ON public.platform_releases USING btree (is_published, published_at DESC);
CREATE INDEX idx_post_sale_actions_org_event ON public.post_sale_event_actions USING btree (organization_id, event_type) WHERE (is_active = true);
CREATE INDEX idx_post_sale_actions_product ON public.post_sale_event_actions USING btree (product_id, event_type) WHERE (is_active = true);
CREATE INDEX idx_post_sale_logs_lead ON public.post_sale_event_logs USING btree (lead_id, created_at DESC);
CREATE INDEX idx_post_sale_logs_org_created ON public.post_sale_event_logs USING btree (organization_id, created_at DESC);
CREATE INDEX idx_product_agents_activation_priority ON public.product_agents USING btree (product_id, is_active, activation_priority DESC);
CREATE INDEX idx_product_agents_active ON public.product_agents USING btree (is_active);
CREATE INDEX idx_product_agents_evolution_instance ON public.product_agents USING btree (evolution_instance_id);
CREATE INDEX idx_product_agents_org ON public.product_agents USING btree (organization_id);
CREATE INDEX idx_product_agents_product ON public.product_agents USING btree (product_id);
CREATE INDEX idx_product_agents_type ON public.product_agents USING btree (agent_type);
CREATE INDEX product_catalog_items_attributes_idx ON public.product_catalog_items USING gin (attributes);
CREATE INDEX product_catalog_items_description_trgm_idx ON public.product_catalog_items USING gin (description gin_trgm_ops);
CREATE UNIQUE INDEX product_catalog_items_org_external_unique ON public.product_catalog_items USING btree (organization_id, COALESCE(product_id, '00000000-0000-0000-0000-000000000000'::uuid), external_id) WHERE (external_id IS NOT NULL);
CREATE INDEX product_catalog_items_org_product_active_price_idx ON public.product_catalog_items USING btree (organization_id, product_id, is_active, price);
CREATE INDEX product_catalog_items_search_idx ON public.product_catalog_items USING gin (search_vector);
CREATE INDEX product_catalog_items_tags_idx ON public.product_catalog_items USING gin (tags);
CREATE INDEX product_catalog_items_title_trgm_idx ON public.product_catalog_items USING gin (title gin_trgm_ops);
CREATE INDEX idx_product_ctas_organization_id ON public.product_ctas USING btree (organization_id);
CREATE INDEX idx_product_ctas_product_id ON public.product_ctas USING btree (product_id);
CREATE INDEX idx_product_offers_org ON public.product_offers USING btree (organization_id);
CREATE INDEX idx_product_offers_product ON public.product_offers USING btree (product_id);
CREATE UNIQUE INDEX uq_product_offers_cakto_per_org ON public.product_offers USING btree (organization_id, cakto_product_id) WHERE (cakto_product_id IS NOT NULL);
CREATE INDEX idx_product_suites_org ON public.product_suites USING btree (organization_id);
CREATE INDEX idx_product_training_videos_org ON public.product_training_videos USING btree (organization_id);
CREATE INDEX idx_product_training_videos_product ON public.product_training_videos USING btree (product_id);
CREATE INDEX idx_products_suite ON public.products USING btree (suite_id);
CREATE INDEX idx_quick_replies_category ON public.quick_replies USING btree (category);
CREATE INDEX idx_quick_replies_org ON public.quick_replies USING btree (organization_id);
CREATE INDEX idx_sankhya_mappings_local_id ON public.sankhya_mappings USING btree (local_id);
CREATE INDEX idx_sankhya_mappings_org_entity ON public.sankhya_mappings USING btree (organization_id, entity_type);
CREATE INDEX idx_sankhya_sync_logs_org ON public.sankhya_sync_logs USING btree (organization_id, started_at DESC);
CREATE INDEX idx_sector_members_sector ON public.sector_members USING btree (sector_id);
CREATE INDEX idx_sector_members_user ON public.sector_members USING btree (user_id);
CREATE INDEX idx_sectors_active ON public.sectors USING btree (organization_id, is_active);
CREATE INDEX idx_sectors_org ON public.sectors USING btree (organization_id);
CREATE UNIQUE INDEX sectors_one_default_per_org ON public.sectors USING btree (organization_id) WHERE (is_default = true);
CREATE INDEX idx_support_messages_ticket ON public.support_messages USING btree (ticket_id, created_at);
CREATE INDEX idx_support_tickets_org ON public.support_tickets USING btree (organization_id);
CREATE INDEX idx_support_tickets_status ON public.support_tickets USING btree (status);
CREATE INDEX idx_support_tickets_unread_sa ON public.support_tickets USING btree (unread_for_super_admin) WHERE (unread_for_super_admin = true);
CREATE INDEX idx_suppressed_emails_email ON public.suppressed_emails USING btree (email);
CREATE INDEX idx_tag_automations_org_event ON public.tag_automations USING btree (organization_id, event_type) WHERE (is_active = true);
CREATE INDEX idx_team_invitations_email ON public.team_invitations USING btree (email);
CREATE INDEX idx_team_invitations_organization ON public.team_invitations USING btree (organization_id);
CREATE INDEX idx_team_invitations_token ON public.team_invitations USING btree (token);
CREATE INDEX idx_user_availability_user ON public.user_availability USING btree (user_id);
CREATE INDEX idx_webchat_agent_configs_org ON public.webchat_agent_configs USING btree (organization_id);
CREATE INDEX idx_webchat_agent_configs_widget ON public.webchat_agent_configs USING btree (widget_id);
CREATE INDEX idx_webchat_conv_needs_human ON public.webchat_conversations USING btree (organization_id, needs_human) WHERE (needs_human = true);
CREATE INDEX idx_webchat_conv_org_lastmsg ON public.webchat_conversations USING btree (organization_id, last_message_at DESC NULLS LAST);
CREATE INDEX idx_webchat_conv_org_lead ON public.webchat_conversations USING btree (organization_id, lead_id);
CREATE INDEX idx_webchat_conv_org_status_lastmsg ON public.webchat_conversations USING btree (organization_id, status, last_message_at DESC NULLS LAST);
CREATE INDEX idx_webchat_conversations_agent ON public.webchat_conversations USING btree (current_agent_id);
CREATE INDEX idx_webchat_conversations_assigned ON public.webchat_conversations USING btree (assigned_user_id);
CREATE INDEX idx_webchat_conversations_evolution_instance ON public.webchat_conversations USING btree (evolution_instance_id);
CREATE INDEX idx_webchat_conversations_flow ON public.webchat_conversations USING btree (current_flow_id) WHERE (current_flow_id IS NOT NULL);
CREATE INDEX idx_webchat_conversations_lead ON public.webchat_conversations USING btree (lead_id);
CREATE INDEX idx_webchat_conversations_org ON public.webchat_conversations USING btree (organization_id);
CREATE INDEX idx_webchat_conversations_product ON public.webchat_conversations USING btree (product_id);
CREATE INDEX idx_webchat_conversations_sector ON public.webchat_conversations USING btree (sector_id);
CREATE INDEX idx_webchat_conversations_status ON public.webchat_conversations USING btree (status);
CREATE INDEX idx_webchat_conversations_visitor ON public.webchat_conversations USING btree (visitor_id);
CREATE INDEX idx_webchat_conversations_widget ON public.webchat_conversations USING btree (widget_id);
CREATE INDEX idx_webchat_messages_conversation ON public.webchat_messages USING btree (conversation_id);
CREATE INDEX idx_webchat_messages_created ON public.webchat_messages USING btree (created_at);
CREATE INDEX idx_webchat_widgets_org ON public.webchat_widgets USING btree (organization_id);
CREATE INDEX idx_webchat_widgets_product_id ON public.webchat_widgets USING btree (product_id);
CREATE UNIQUE INDEX webchat_widgets_product_unique ON public.webchat_widgets USING btree (product_id) WHERE (product_id IS NOT NULL);
CREATE INDEX idx_webhook_logs_created ON public.webhook_logs USING btree (created_at DESC);
CREATE INDEX idx_webhook_logs_status ON public.webhook_logs USING btree (status);
CREATE INDEX idx_webhook_logs_webhook ON public.webhook_logs USING btree (webhook_id);
CREATE INDEX idx_webhook_samples_webhook ON public.webhook_sample_requests USING btree (webhook_id);
CREATE INDEX idx_webhooks_org ON public.webhooks USING btree (organization_id);
CREATE UNIQUE INDEX idx_webhooks_org_slug ON public.webhooks USING btree (organization_id, slug);
-- ============================================================
-- 04_functions.sql
-- ============================================================

CREATE OR REPLACE FUNCTION public.accept_invitation(invitation_token text, user_id uuid)
 RETURNS boolean
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  inv public.team_invitations%ROWTYPE;
  v_current_org uuid;
  v_user_id uuid := accept_invitation.user_id;
BEGIN
  SELECT ti.* INTO inv FROM public.team_invitations AS ti
  WHERE ti.token = accept_invitation.invitation_token
  AND ti.status = 'pending'
  AND ti.expires_at > now()
  LIMIT 1;
  
  IF inv.id IS NULL THEN
    RETURN FALSE;
  END IF;

  SELECT p.organization_id INTO v_current_org
  FROM public.profiles AS p WHERE p.id = v_user_id;

  IF auth.uid() IS NOT NULL AND auth.uid() <> v_user_id THEN
    RETURN FALSE;
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM public.profiles AS p
    WHERE p.id = v_user_id AND lower(p.email) = lower(inv.email)
  ) THEN
    RETURN FALSE;
  END IF;

  INSERT INTO public.user_organizations (user_id, organization_id, role, joined_via, is_default)
  VALUES (v_user_id, inv.organization_id, inv.role, 'invite', v_current_org IS NULL)
  ON CONFLICT (user_id, organization_id) DO UPDATE SET role = EXCLUDED.role;

  IF v_current_org IS NULL OR v_current_org = inv.organization_id THEN
    UPDATE public.profiles AS p SET organization_id = inv.organization_id WHERE p.id = v_user_id;
    INSERT INTO public.user_roles (user_id, role) VALUES (v_user_id, inv.role) ON CONFLICT DO NOTHING;
    PERFORM public.initialize_user_permissions(v_user_id, inv.organization_id, inv.role::text);
  END IF;
  
  -- Add to squad if specified
  IF inv.squad_id IS NOT NULL THEN
    INSERT INTO public.squad_members (squad_id, user_id, role)
    VALUES (inv.squad_id, v_user_id, 'member')
    ON CONFLICT DO NOTHING;
  END IF;

  UPDATE public.team_invitations AS ti SET status = 'accepted' WHERE ti.id = inv.id;
  
  RETURN TRUE;
END;
$function$
;

CREATE OR REPLACE FUNCTION public.apply_tag_automations(p_lead_id uuid, p_event_type text, p_product_id uuid DEFAULT NULL::uuid, p_organization_id uuid DEFAULT NULL::uuid)
 RETURNS TABLE(tag_id uuid, action text)
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_org_id uuid := p_organization_id;
  v_automation RECORD;
  v_tag_name text;
  v_inserted boolean;
BEGIN
  -- Resolve organization_id pelo lead se não passado
  IF v_org_id IS NULL THEN
    SELECT organization_id INTO v_org_id FROM leads WHERE id = p_lead_id;
    IF v_org_id IS NULL THEN
      RETURN;
    END IF;
  END IF;

  -- Itera automações ativas que casam com o evento
  -- Regras com product_id específico têm prioridade sobre globais (NULL)
  FOR v_automation IN
    SELECT ta.id, ta.tag_id_to_add, ta.product_id
    FROM tag_automations ta
    WHERE ta.organization_id = v_org_id
      AND ta.event_type = p_event_type
      AND ta.is_active = true
      AND (
        ta.product_id IS NULL
        OR ta.product_id = p_product_id
      )
    ORDER BY ta.product_id NULLS LAST -- específicas primeiro
  LOOP
    -- Tenta inserir; se já existe, ignora silenciosamente (preserva histórico original)
    INSERT INTO lead_tag_assignments (lead_id, tag_id, source, applied_by)
    VALUES (p_lead_id, v_automation.tag_id_to_add, 'automation', NULL)
    ON CONFLICT (lead_id, tag_id) DO NOTHING;

    GET DIAGNOSTICS v_inserted = ROW_COUNT;

    IF v_inserted::int > 0 THEN
      -- Busca nome da tag pra nota de auditoria
      SELECT name INTO v_tag_name FROM lead_tags WHERE id = v_automation.tag_id_to_add;

      -- Registra nota de auditoria
      INSERT INTO lead_notes (lead_id, organization_id, content, note_type, created_by)
      VALUES (
        p_lead_id,
        v_org_id,
        format('Etiqueta "%s" aplicada automaticamente (evento: %s)', COALESCE(v_tag_name, 'desconhecida'), p_event_type),
        'system',
        NULL
      );

      tag_id := v_automation.tag_id_to_add;
      action := 'added';
      RETURN NEXT;
    END IF;
  END LOOP;

  RETURN;
END;
$function$
;

CREATE OR REPLACE FUNCTION public.calculate_commission(p_deal_id uuid, p_deal_value numeric, p_product_id uuid, p_seller_id uuid, p_organization_id uuid)
 RETURNS numeric
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_rule RECORD;
  v_commission NUMERIC;
BEGIN
  -- Buscar regra específica do vendedor ou regra padrão
  SELECT * INTO v_rule
  FROM public.commission_rules
  WHERE product_id = p_product_id
    AND organization_id = p_organization_id
    AND is_active = true
    AND (user_id = p_seller_id OR (user_id IS NULL AND is_default = true))
  ORDER BY user_id NULLS LAST
  LIMIT 1;

  IF NOT FOUND THEN
    RETURN 0;
  END IF;

  -- Calcular comissão baseado no tipo de regra
  IF v_rule.rule_type = 'percentage' THEN
    v_commission := p_deal_value * (v_rule.base_value / 100);
  ELSE
    v_commission := v_rule.base_value;
  END IF;

  -- Aplicar limites min/max
  IF v_rule.min_value IS NOT NULL AND v_commission < v_rule.min_value THEN
    v_commission := v_rule.min_value;
  END IF;
  
  IF v_rule.max_value IS NOT NULL AND v_commission > v_rule.max_value THEN
    v_commission := v_rule.max_value;
  END IF;

  -- Inserir registro de comissão
  INSERT INTO public.commissions (
    deal_id, user_id, product_id, organization_id, 
    amount, percentage_applied, rule_id, status
  ) VALUES (
    p_deal_id, p_seller_id, p_product_id, p_organization_id,
    v_commission, v_rule.base_value, v_rule.id, 'pending'
  );

  RETURN v_commission;
END;
$function$
;

CREATE OR REPLACE FUNCTION public.claim_first_super_admin()
 RETURNS boolean
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_uid uuid := auth.uid();
BEGIN
  IF v_uid IS NULL THEN
    RETURN false;
  END IF;

  IF EXISTS (SELECT 1 FROM public.user_roles WHERE role = 'super_admin'::public.app_role) THEN
    RETURN false;
  END IF;

  INSERT INTO public.user_roles (user_id, role)
  VALUES (v_uid, 'super_admin'::public.app_role)
  ON CONFLICT DO NOTHING;

  RETURN true;
END;
$function$
;

CREATE OR REPLACE FUNCTION public.create_product_tag_package(p_organization_id uuid, p_product_id uuid, p_product_label text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_specs jsonb := jsonb_build_array(
    jsonb_build_object('event','pix_gerado',          'name','PIX Gerado',          'color','#EAB308', 'lifecycle', true),
    jsonb_build_object('event','boleto_gerado',       'name','Boleto Gerado',       'color','#3B82F6', 'lifecycle', true),
    jsonb_build_object('event','pix_gerado',          'name','Aguardando Pagamento','color','#F97316', 'lifecycle', true, 'also_event','boleto_gerado'),
    jsonb_build_object('event','checkout_abandonado', 'name','Checkout Abandonado', 'color','#6B7280', 'lifecycle', true),
    jsonb_build_object('event','compra_aprovada',     'name','Cliente',             'color','#22C55E', 'lifecycle', false),
    jsonb_build_object('event','reembolso',           'name','Reembolso',           'color','#EF4444', 'lifecycle', false)
  );
  v_spec jsonb;
  v_tag_id uuid;
  v_full_name text;
  v_created jsonb := '[]'::jsonb;
BEGIN
  IF p_organization_id IS NULL OR p_product_id IS NULL OR p_product_label IS NULL THEN
    RAISE EXCEPTION 'organization_id, product_id e product_label são obrigatórios';
  END IF;

  FOR v_spec IN SELECT * FROM jsonb_array_elements(v_specs)
  LOOP
    v_full_name := (v_spec->>'name') || ' · ' || p_product_label;

    -- Tag (idempotente por nome+org)
    SELECT id INTO v_tag_id
    FROM lead_tags
    WHERE organization_id = p_organization_id AND name = v_full_name
    LIMIT 1;

    IF v_tag_id IS NULL THEN
      INSERT INTO lead_tags (organization_id, name, color, is_automatic, is_lifecycle_status)
      VALUES (
        p_organization_id,
        v_full_name,
        v_spec->>'color',
        true,
        (v_spec->>'lifecycle')::boolean
      )
      RETURNING id INTO v_tag_id;
    ELSE
      -- Garante que o flag de lifecycle esteja correto
      UPDATE lead_tags
      SET is_lifecycle_status = (v_spec->>'lifecycle')::boolean
      WHERE id = v_tag_id;
    END IF;

    -- Automação principal (idempotente por org+evento+produto+tag)
    INSERT INTO tag_automations (organization_id, product_id, event_type, tag_id_to_add, is_active)
    SELECT p_organization_id, p_product_id, v_spec->>'event', v_tag_id, true
    WHERE NOT EXISTS (
      SELECT 1 FROM tag_automations
      WHERE organization_id = p_organization_id
        AND product_id = p_product_id
        AND event_type = v_spec->>'event'
        AND tag_id_to_add = v_tag_id
    );

    -- Caso especial "Aguardando Pagamento": vincula também a boleto_gerado
    IF v_spec ? 'also_event' THEN
      INSERT INTO tag_automations (organization_id, product_id, event_type, tag_id_to_add, is_active)
      SELECT p_organization_id, p_product_id, v_spec->>'also_event', v_tag_id, true
      WHERE NOT EXISTS (
        SELECT 1 FROM tag_automations
        WHERE organization_id = p_organization_id
          AND product_id = p_product_id
          AND event_type = v_spec->>'also_event'
          AND tag_id_to_add = v_tag_id
      );
    END IF;

    v_created := v_created || jsonb_build_object('tag_id', v_tag_id, 'name', v_full_name);
  END LOOP;

  RETURN jsonb_build_object('ok', true, 'tags', v_created);
END;
$function$
;

CREATE OR REPLACE FUNCTION public.delete_email(queue_name text, message_id bigint)
 RETURNS boolean
 LANGUAGE plpgsql
 SECURITY DEFINER
AS $function$
BEGIN
  RETURN pgmq.delete(queue_name, message_id);
EXCEPTION WHEN undefined_table THEN
  RETURN FALSE;
END;
$function$
;

CREATE OR REPLACE FUNCTION public.delete_product_safe(p_product_id uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
BEGIN
  -- 1. Deletar atribuições de usuário ao produto
  DELETE FROM public.user_product_assignments WHERE product_id = p_product_id;

  -- 2. Nullify product_id em tabelas que aceitam NULL
  UPDATE public.leads SET product_id = NULL, current_stage_id = NULL WHERE product_id = p_product_id;
  UPDATE public.tasks SET product_id = NULL WHERE product_id = p_product_id;
  UPDATE public.calendar_events SET product_id = NULL WHERE product_id = p_product_id;
  UPDATE public.lead_queue SET product_id = NULL WHERE product_id = p_product_id;
  UPDATE public.sales_squads SET product_id = NULL WHERE product_id = p_product_id;
  UPDATE public.webchat_agent_configs SET product_id = NULL WHERE product_id = p_product_id;
  UPDATE public.agent_training_materials SET product_id = NULL WHERE product_id = p_product_id;
  UPDATE public.webhooks SET product_id = NULL WHERE product_id = p_product_id;
  UPDATE public.notifications SET product_id = NULL WHERE product_id = p_product_id;

  -- 3. Deletar o produto (as outras tabelas têm ON DELETE CASCADE)
  DELETE FROM public.products WHERE id = p_product_id;
END;
$function$
;

CREATE OR REPLACE FUNCTION public.delete_team_member(p_user_id uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
BEGIN
  DELETE FROM public.user_product_assignments WHERE user_id = p_user_id;
  DELETE FROM public.squad_members WHERE user_id = p_user_id;
  DELETE FROM public.user_roles WHERE user_id = p_user_id;

  UPDATE public.leads SET assigned_to = NULL WHERE assigned_to = p_user_id;
  UPDATE public.deals SET seller_id = NULL WHERE seller_id = p_user_id;

  DELETE FROM public.user_status WHERE user_id = p_user_id;
  DELETE FROM public.availability_overrides WHERE user_id = p_user_id;
  DELETE FROM public.notifications WHERE user_id = p_user_id;

  DELETE FROM public.profiles WHERE id = p_user_id;
END;
$function$
;

CREATE OR REPLACE FUNCTION public.distribute_lead(p_lead_id uuid, p_squad_id uuid, p_organization_id uuid, p_product_id uuid DEFAULT NULL::uuid)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_config RECORD;
  v_assigned_user_id uuid;
  v_members uuid[];
  v_idx integer;
BEGIN
  -- Get distribution config for this squad
  SELECT * INTO v_config
  FROM distribution_config
  WHERE squad_id = p_squad_id AND organization_id = p_organization_id;

  -- Default to round_robin if no config
  IF NOT FOUND THEN
    INSERT INTO distribution_config (organization_id, squad_id, method)
    VALUES (p_organization_id, p_squad_id, 'round_robin')
    RETURNING * INTO v_config;
  END IF;

  -- Get online members of this squad (SEM filtro de organization_id no user_status)
  -- O filtro por squad_id já garante que são membros da organização correta
  SELECT ARRAY_AGG(sm.user_id ORDER BY sm.user_id) INTO v_members
  FROM squad_members sm
  JOIN user_status us ON us.user_id = sm.user_id
  WHERE sm.squad_id = p_squad_id
    AND us.status = 'online';

  -- No online members? Queue the lead
  IF v_members IS NULL OR array_length(v_members, 1) IS NULL THEN
    INSERT INTO lead_queue (lead_id, organization_id, squad_id, product_id, status)
    VALUES (p_lead_id, p_organization_id, p_squad_id, p_product_id, 'pending')
    ON CONFLICT (lead_id) DO NOTHING;
    RETURN NULL;
  END IF;

  -- Apply distribution method
  IF v_config.method = 'round_robin' THEN
    v_idx := v_config.round_robin_index % array_length(v_members, 1);
    v_assigned_user_id := v_members[v_idx + 1];
    UPDATE distribution_config SET round_robin_index = v_config.round_robin_index + 1
    WHERE id = v_config.id;

  ELSIF v_config.method = 'least_busy' THEN
    SELECT us.user_id INTO v_assigned_user_id
    FROM user_status us
    WHERE us.user_id = ANY(v_members) AND us.status = 'online'
    ORDER BY us.active_leads_count ASC
    LIMIT 1;

  ELSE -- performance or fallback
    v_idx := v_config.round_robin_index % array_length(v_members, 1);
    v_assigned_user_id := v_members[v_idx + 1];
    UPDATE distribution_config SET round_robin_index = v_config.round_robin_index + 1
    WHERE id = v_config.id;
  END IF;

  -- Assign lead
  IF v_assigned_user_id IS NOT NULL THEN
    UPDATE leads SET assigned_to = v_assigned_user_id WHERE id = p_lead_id;
    -- Increment active leads count (trigger will also do it, so use GREATEST to avoid double)
    -- Actually the trigger handles it, so just update lead
    RETURN v_assigned_user_id;
  END IF;

  -- Fallback: queue
  INSERT INTO lead_queue (lead_id, organization_id, squad_id, product_id, status)
  VALUES (p_lead_id, p_organization_id, p_squad_id, p_product_id, 'pending')
  ON CONFLICT (lead_id) DO NOTHING;
  RETURN NULL;
END;
$function$
;

CREATE OR REPLACE FUNCTION public.enforce_single_attendant()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
BEGIN
  -- Humano definido (ou trocado) → IA sai
  IF NEW.assigned_user_id IS NOT NULL
     AND NEW.assigned_user_id IS DISTINCT FROM OLD.assigned_user_id THEN
    NEW.current_agent_id := NULL;
  -- IA definida (ou trocada) e humano não foi alterado nesta operação → humano sai
  ELSIF NEW.current_agent_id IS NOT NULL
     AND NEW.current_agent_id IS DISTINCT FROM OLD.current_agent_id THEN
    NEW.assigned_user_id := NULL;
  END IF;
  RETURN NEW;
END;
$function$
;

CREATE OR REPLACE FUNCTION public.enqueue_email(queue_name text, payload jsonb)
 RETURNS bigint
 LANGUAGE plpgsql
 SECURITY DEFINER
AS $function$
BEGIN
  RETURN pgmq.send(queue_name, payload);
EXCEPTION WHEN undefined_table THEN
  PERFORM pgmq.create(queue_name);
  RETURN pgmq.send(queue_name, payload);
END;
$function$
;

CREATE OR REPLACE FUNCTION public.ensure_first_user_is_admin()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  has_admin_in_org boolean;
BEGIN
  IF NEW.organization_id IS NULL THEN
    RETURN NEW;
  END IF;

  IF TG_OP = 'UPDATE' AND OLD.organization_id IS NOT DISTINCT FROM NEW.organization_id THEN
    RETURN NEW;
  END IF;

  SELECT EXISTS(
    SELECT 1 FROM public.user_roles ur
    JOIN public.profiles p ON p.id = ur.user_id
    WHERE p.organization_id = NEW.organization_id
      AND ur.role = 'admin'::app_role
      AND p.id <> NEW.id
  ) INTO has_admin_in_org;

  IF NOT has_admin_in_org THEN
    INSERT INTO public.user_roles (user_id, role)
    VALUES (NEW.id, 'admin'::app_role)
    ON CONFLICT DO NOTHING;
  END IF;

  RETURN NEW;
END;
$function$
;

CREATE OR REPLACE FUNCTION public.ensure_org_owner_is_admin()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
BEGIN
  IF NEW.owner_id IS NOT NULL THEN
    INSERT INTO public.user_roles (user_id, role)
    VALUES (NEW.owner_id, 'admin'::app_role)
    ON CONFLICT DO NOTHING;
  END IF;
  RETURN NEW;
END;
$function$
;

CREATE OR REPLACE FUNCTION public.evaluate_routing_rules(p_organization_id uuid, p_lead_id uuid DEFAULT NULL::uuid, p_stage_id uuid DEFAULT NULL::uuid, p_tag_ids uuid[] DEFAULT NULL::uuid[], p_product_id uuid DEFAULT NULL::uuid, p_channel text DEFAULT NULL::text, p_event text DEFAULT NULL::text, p_deal_value numeric DEFAULT NULL::numeric)
 RETURNS TABLE(rule_id uuid, specialist_id uuid, agent_id uuid, role text, display_name text)
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
BEGIN
  RETURN QUERY
  SELECT 
    r.id AS rule_id,
    s.id AS specialist_id,
    s.agent_id,
    s.role,
    s.display_name
  FROM public.agent_routing_rules r
  JOIN public.agent_specialists s ON s.id = r.target_specialist_id
  WHERE r.organization_id = p_organization_id
    AND r.is_active = true
    AND s.is_active = true
    AND (r.match_stage_ids IS NULL OR p_stage_id = ANY(r.match_stage_ids))
    AND (r.match_tag_ids IS NULL OR r.match_tag_ids && COALESCE(p_tag_ids, ARRAY[]::UUID[]))
    AND (r.match_product_ids IS NULL OR p_product_id = ANY(r.match_product_ids))
    AND (r.match_channels IS NULL OR p_channel = ANY(r.match_channels))
    AND (r.match_events IS NULL OR p_event = ANY(r.match_events))
    AND (r.deal_value_min IS NULL OR COALESCE(p_deal_value, 0) >= r.deal_value_min)
    AND (r.deal_value_max IS NULL OR COALESCE(p_deal_value, 0) <= r.deal_value_max)
  ORDER BY r.priority ASC, s.priority ASC
  LIMIT 1;
END;
$function$
;

CREATE OR REPLACE FUNCTION public.fill_default_sector()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_sec uuid;
BEGIN
  IF NEW.sector_id IS NULL AND NEW.organization_id IS NOT NULL THEN
    -- Tenta achar setor padrão da org (mais antigo)
    SELECT id INTO v_sec
    FROM public.sectors
    WHERE organization_id = NEW.organization_id
    ORDER BY created_at ASC
    LIMIT 1;

    IF v_sec IS NOT NULL THEN
      NEW.sector_id := v_sec;
    END IF;
  END IF;
  RETURN NEW;
END;
$function$
;

CREATE OR REPLACE FUNCTION public.get_booking_by_token(p_token text)
 RETURNS TABLE(id uuid, guest_name text, guest_email text, guest_phone text, start_time timestamp with time zone, end_time timestamp with time zone, timezone text, status text, confirmation_token text, additional_info jsonb, created_at timestamp with time zone, event_type_id uuid, host_user_id uuid, calendar_event_id uuid, organization_id uuid, cancellation_reason text)
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  SELECT
    br.id,
    br.guest_name,
    br.guest_email,
    br.guest_phone,
    br.start_time,
    br.end_time,
    br.timezone,
    br.status::text,
    br.confirmation_token,
    br.additional_info,
    br.created_at,
    br.event_type_id,
    br.host_user_id,
    br.calendar_event_id,
    br.organization_id,
    br.cancellation_reason
  FROM public.booking_requests br
  WHERE p_token IS NOT NULL
    AND length(p_token) >= 16
    AND br.confirmation_token = p_token
  LIMIT 1;
$function$
;

CREATE OR REPLACE FUNCTION public.get_organization_effective_limits(p_org_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_org RECORD;
  v_plan RECORD;
  v_result JSONB;
BEGIN
  SELECT * INTO v_org FROM public.organizations WHERE id = p_org_id;
  IF NOT FOUND THEN RETURN NULL; END IF;

  IF v_org.plan_id IS NOT NULL THEN
    SELECT * INTO v_plan FROM public.platform_plans WHERE id = v_org.plan_id;
  END IF;

  v_result := jsonb_build_object(
    'plan_id', v_org.plan_id,
    'plan_name', COALESCE(v_plan.name, 'Personalizado'),
    'plan_slug', COALESCE(v_plan.slug, 'custom'),
    'limits', jsonb_build_object(
      'max_users', COALESCE(v_org.max_users, v_plan.max_users, 5),
      'max_connections', COALESCE(v_org.max_connections, v_plan.max_connections, 1),
      'max_sectors', COALESCE(v_plan.max_sectors, 3),
      'max_products', COALESCE(v_org.max_products, v_plan.max_products, 5),
      'max_contacts', COALESCE(v_plan.max_contacts, 1000),
      'max_messages_month', COALESCE(v_plan.max_messages_month, 5000),
      'max_ai_tokens_month', COALESCE(v_plan.max_ai_tokens_month, 100000)
    ),
    'features', COALESCE(v_org.features, '{}'::jsonb) || jsonb_build_object(
      'whatsapp', COALESCE(v_plan.feature_whatsapp, true),
      'facebook', COALESCE(v_plan.feature_facebook, false),
      'instagram', COALESCE(v_plan.feature_instagram, false),
      'campaigns', COALESCE(v_plan.feature_campaigns, false),
      'scheduling', COALESCE(v_plan.feature_scheduling, true),
      'internal_chat', COALESCE(v_plan.feature_internal_chat, true),
      'external_api', COALESCE(v_plan.feature_external_api, false),
      'kanban', COALESCE(v_plan.feature_kanban, true),
      'pipeline', COALESCE(v_plan.feature_pipeline, true),
      'integrations', COALESCE(v_plan.feature_integrations, false),
      'audio_transcription_ai', COALESCE(v_plan.feature_audio_transcription_ai, false),
      'text_correction_ai', COALESCE(v_plan.feature_text_correction_ai, false),
      'ai_agents', COALESCE(v_plan.feature_ai_agents, false),
      'voice_agents', COALESCE(v_plan.feature_voice_agents, false),
      'outreach', COALESCE(v_plan.feature_outreach, false),
      'capture_funnels', COALESCE(v_plan.feature_capture_funnels, false),
      'forms', COALESCE(v_plan.feature_forms, true),
      'webhooks', COALESCE(v_plan.feature_webhooks, false)
    ) || COALESCE(v_plan.extra_features, '{}'::jsonb)
  );

  RETURN v_result;
END;
$function$
;

CREATE OR REPLACE FUNCTION public.get_product_performance(p_org_id uuid, p_from timestamp with time zone DEFAULT NULL::timestamp with time zone, p_to timestamp with time zone DEFAULT NULL::timestamp with time zone)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_result jsonb;
BEGIN
  WITH filtered AS (
    SELECT co.*
    FROM cakto_orders co
    WHERE co.organization_id = p_org_id
      AND (p_from IS NULL OR co.created_at_cakto >= p_from)
      AND (p_to IS NULL OR co.created_at_cakto <= p_to)
  ),
  by_product AS (
    SELECT
      f.product_id,
      p.name AS product_name,
      p.suite_id,
      COUNT(*) FILTER (WHERE f.status = 'paid') AS paid_count,
      COUNT(*) FILTER (WHERE f.status IN ('pending','waiting_payment')) AS pending_count,
      COUNT(*) FILTER (WHERE f.status = 'refunded') AS refunded_count,
      COALESCE(SUM(f.amount) FILTER (WHERE f.status = 'paid'), 0) AS revenue,
      COALESCE(AVG(f.amount) FILTER (WHERE f.status = 'paid'), 0) AS avg_ticket
    FROM filtered f
    LEFT JOIN products p ON p.id = f.product_id
    GROUP BY f.product_id, p.name, p.suite_id
  ),
  by_role AS (
    SELECT
      f.product_id,
      COALESCE(po.role, 'unmapped') AS role,
      COUNT(*) FILTER (WHERE f.status = 'paid') AS paid_count,
      COALESCE(SUM(f.amount) FILTER (WHERE f.status = 'paid'), 0) AS revenue
    FROM filtered f
    LEFT JOIN product_offers po ON po.id = f.offer_id
    GROUP BY f.product_id, COALESCE(po.role, 'unmapped')
  )
  SELECT jsonb_build_object(
    'products', COALESCE(jsonb_agg(
      jsonb_build_object(
        'product_id', bp.product_id,
        'product_name', bp.product_name,
        'suite_id', bp.suite_id,
        'paid_count', bp.paid_count,
        'pending_count', bp.pending_count,
        'refunded_count', bp.refunded_count,
        'revenue', bp.revenue,
        'avg_ticket', bp.avg_ticket,
        'roles', (
          SELECT jsonb_agg(jsonb_build_object('role', br.role, 'paid_count', br.paid_count, 'revenue', br.revenue))
          FROM by_role br WHERE br.product_id IS NOT DISTINCT FROM bp.product_id
        )
      )
    ), '[]'::jsonb),
    'totals', (
      SELECT jsonb_build_object(
        'revenue', COALESCE(SUM(amount) FILTER (WHERE status='paid'),0),
        'paid_count', COUNT(*) FILTER (WHERE status='paid'),
        'pending_count', COUNT(*) FILTER (WHERE status IN ('pending','waiting_payment')),
        'refunded_count', COUNT(*) FILTER (WHERE status='refunded'),
        'avg_ticket', COALESCE(AVG(amount) FILTER (WHERE status='paid'),0)
      )
      FROM filtered
    )
  ) INTO v_result
  FROM by_product bp;

  RETURN v_result;
END;
$function$
;

CREATE OR REPLACE FUNCTION public.get_user_organization(_user_id uuid)
 RETURNS uuid
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
    SELECT organization_id
    FROM public.profiles
    WHERE id = _user_id
$function$
;

CREATE OR REPLACE FUNCTION public.handle_new_user()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
BEGIN
  INSERT INTO public.profiles (id, full_name, email)
  VALUES (
    NEW.id,
    COALESCE(NEW.raw_user_meta_data->>'full_name', NEW.email),
    NEW.email
  );

  INSERT INTO public.user_roles (user_id, role)
  VALUES (NEW.id, 'seller'::public.app_role)
  ON CONFLICT DO NOTHING;

  RETURN NEW;
END;
$function$
;

CREATE OR REPLACE FUNCTION public.has_role(_user_id uuid, _role app_role)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
    SELECT EXISTS (
        SELECT 1
        FROM public.user_roles
        WHERE user_id = _user_id
          AND role = _role
    )
$function$
;

CREATE OR REPLACE FUNCTION public.has_sector_access(_user_id uuid, _sector_id uuid)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  SELECT EXISTS (
    SELECT 1 FROM public.sector_members
    WHERE sector_id = _sector_id AND user_id = _user_id
  );
$function$
;

CREATE OR REPLACE FUNCTION public.inbox_count_conversations(p_user_id uuid, p_product_ids uuid[] DEFAULT NULL::uuid[], p_include_no_product boolean DEFAULT false, p_sector_ids uuid[] DEFAULT NULL::uuid[], p_include_no_sector boolean DEFAULT false, p_assigned_user_ids uuid[] DEFAULT NULL::uuid[], p_include_unassigned boolean DEFAULT false, p_tag_ids uuid[] DEFAULT NULL::uuid[], p_channel text DEFAULT NULL::text, p_search text DEFAULT NULL::text)
 RETURNS TABLE(attending bigint, waiting bigint, resolved bigint)
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_org_id uuid;
  v_is_super_admin boolean;
  v_is_admin boolean;
  v_perm_queue boolean := false;
  v_perm_other_users boolean := false;
  v_perm_other_queues boolean := false;
  v_perm_unassigned_sector boolean := false;
  v_user_sectors uuid[];
BEGIN
  IF p_user_id IS NULL THEN
    RAISE EXCEPTION 'user_id is required';
  END IF;

  SELECT pr.organization_id INTO v_org_id FROM public.profiles pr WHERE pr.id = p_user_id;

  v_is_super_admin := EXISTS (
    SELECT 1 FROM public.user_roles ur WHERE ur.user_id = p_user_id AND ur.role = 'super_admin'::app_role
  );
  v_is_admin := v_is_super_admin OR EXISTS (
    SELECT 1 FROM public.user_roles ur WHERE ur.user_id = p_user_id AND ur.role = 'admin'::app_role
  );

  IF v_org_id IS NULL AND NOT v_is_super_admin THEN
    RAISE EXCEPTION 'User has no organization';
  END IF;

  IF NOT v_is_admin THEN
    SELECT
      COALESCE(up.view_queue_conversations, false),
      COALESCE(up.view_other_users_conversations, false),
      COALESCE(up.view_other_queues_conversations, false),
      COALESCE(up.view_unassigned_sector_tickets, false)
    INTO v_perm_queue, v_perm_other_users, v_perm_other_queues, v_perm_unassigned_sector
    FROM public.user_permissions up WHERE up.user_id = p_user_id LIMIT 1;

    SELECT COALESCE(array_agg(sm.sector_id), ARRAY[]::uuid[]) INTO v_user_sectors
    FROM public.sector_members sm WHERE sm.user_id = p_user_id;
  END IF;

  RETURN QUERY
  WITH base AS (
    SELECT c.status, c.id
    FROM public.webchat_conversations c
    LEFT JOIN public.leads l           ON l.id = c.lead_id
    LEFT JOIN public.webchat_widgets w ON w.id = c.widget_id
    WHERE
      (v_org_id IS NULL OR c.organization_id = v_org_id)
      AND (p_channel IS NULL OR c.channel = p_channel)
      AND (
        v_is_admin
        OR c.assigned_user_id = p_user_id
        OR (c.sector_id IS NULL AND v_perm_unassigned_sector)
        OR (c.sector_id = ANY(v_user_sectors) AND c.assigned_user_id IS NULL AND v_perm_queue)
        OR (c.sector_id = ANY(v_user_sectors) AND c.assigned_user_id IS NOT NULL AND v_perm_other_users)
        OR (c.sector_id IS NOT NULL AND NOT (c.sector_id = ANY(v_user_sectors)) AND v_perm_other_queues)
      )
      AND (
        (p_product_ids IS NULL AND NOT p_include_no_product)
        OR (p_include_no_product AND COALESCE(c.product_id, l.product_id, w.product_id) IS NULL)
        OR (p_product_ids IS NOT NULL AND COALESCE(c.product_id, l.product_id, w.product_id) = ANY(p_product_ids))
      )
      AND (
        (p_sector_ids IS NULL AND NOT p_include_no_sector)
        OR (p_include_no_sector AND c.sector_id IS NULL)
        OR (p_sector_ids IS NOT NULL AND c.sector_id = ANY(p_sector_ids))
      )
      AND (
        (p_assigned_user_ids IS NULL AND NOT p_include_unassigned)
        OR (p_include_unassigned AND c.assigned_user_id IS NULL)
        OR (p_assigned_user_ids IS NOT NULL AND c.assigned_user_id = ANY(p_assigned_user_ids))
      )
      AND (
        p_tag_ids IS NULL
        OR EXISTS (
          SELECT 1 FROM public.lead_tag_assignments lta
          WHERE lta.lead_id = c.lead_id AND lta.tag_id = ANY(p_tag_ids)
        )
      )
      AND (
        p_search IS NULL OR p_search = ''
        OR c.visitor_name  ILIKE '%' || p_search || '%'
        OR c.visitor_email ILIKE '%' || p_search || '%'
        OR c.visitor_phone ILIKE '%' || p_search || '%'
        OR l.name          ILIKE '%' || p_search || '%'
        OR l.email         ILIKE '%' || p_search || '%'
        OR l.phone         ILIKE '%' || p_search || '%'
      )
  )
  SELECT
    COUNT(*) FILTER (WHERE status IN ('human_active','bot_active'))::bigint AS attending,
    COUNT(*) FILTER (WHERE status = 'waiting_human')::bigint AS waiting,
    COUNT(*) FILTER (WHERE status = 'closed')::bigint AS resolved
  FROM base;
END;
$function$
;

CREATE OR REPLACE FUNCTION public.inbox_list_conversations(p_user_id uuid, p_tab text DEFAULT 'attending'::text, p_product_ids uuid[] DEFAULT NULL::uuid[], p_include_no_product boolean DEFAULT false, p_sector_ids uuid[] DEFAULT NULL::uuid[], p_include_no_sector boolean DEFAULT false, p_assigned_user_ids uuid[] DEFAULT NULL::uuid[], p_include_unassigned boolean DEFAULT false, p_tag_ids uuid[] DEFAULT NULL::uuid[], p_channel text DEFAULT NULL::text, p_search text DEFAULT NULL::text, p_cursor_last_message_at timestamp with time zone DEFAULT NULL::timestamp with time zone, p_limit integer DEFAULT 50)
 RETURNS TABLE(id uuid, organization_id uuid, widget_id uuid, visitor_id text, lead_id uuid, product_id uuid, effective_product_id uuid, effective_product_name text, assigned_user_id uuid, assigned_user_name text, assigned_user_avatar text, current_agent_id uuid, current_agent_name text, current_agent_avatar text, sector_id uuid, sector_name text, sector_color text, evolution_instance_id uuid, status text, channel text, needs_human boolean, last_message_at timestamp with time zone, unread_count_agents integer, created_at timestamp with time zone, updated_at timestamp with time zone, closed_at timestamp with time zone, visitor_name text, visitor_email text, visitor_phone text, visitor_avatar_url text, visitor_whatsapp text, accepted_at timestamp with time zone, accepted_by uuid, widget_name text, widget_primary_color text, widget_product_id uuid, lead_name text, lead_email text, lead_phone text, lead_product_id uuid)
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_org_id uuid;
  v_is_super_admin boolean;
  v_is_admin boolean;
  v_perm_queue boolean := false;
  v_perm_other_users boolean := false;
  v_perm_other_queues boolean := false;
  v_perm_unassigned_sector boolean := false;
  v_user_sectors uuid[];
BEGIN
  IF p_user_id IS NULL THEN
    RAISE EXCEPTION 'user_id is required';
  END IF;

  SELECT pr.organization_id INTO v_org_id
  FROM public.profiles pr WHERE pr.id = p_user_id;

  v_is_super_admin := EXISTS (
    SELECT 1 FROM public.user_roles ur WHERE ur.user_id = p_user_id AND ur.role = 'super_admin'::app_role
  );
  v_is_admin := v_is_super_admin OR EXISTS (
    SELECT 1 FROM public.user_roles ur WHERE ur.user_id = p_user_id AND ur.role = 'admin'::app_role
  );

  IF v_org_id IS NULL AND NOT v_is_super_admin THEN
    RAISE EXCEPTION 'User has no organization';
  END IF;

  IF NOT v_is_admin THEN
    SELECT
      COALESCE(up.view_queue_conversations, false),
      COALESCE(up.view_other_users_conversations, false),
      COALESCE(up.view_other_queues_conversations, false),
      COALESCE(up.view_unassigned_sector_tickets, false)
    INTO v_perm_queue, v_perm_other_users, v_perm_other_queues, v_perm_unassigned_sector
    FROM public.user_permissions up
    WHERE up.user_id = p_user_id
    LIMIT 1;

    SELECT COALESCE(array_agg(sm.sector_id), ARRAY[]::uuid[]) INTO v_user_sectors
    FROM public.sector_members sm WHERE sm.user_id = p_user_id;
  END IF;

  RETURN QUERY
  WITH base AS (
    SELECT
      c.id, c.organization_id, c.widget_id, c.visitor_id, c.lead_id, c.product_id,
      c.assigned_user_id, c.current_agent_id, c.sector_id, c.evolution_instance_id,
      c.status, c.channel, c.needs_human, c.last_message_at, c.unread_count_agents,
      c.created_at, c.updated_at, c.closed_at,
      c.visitor_name, c.visitor_email, c.visitor_phone, c.visitor_avatar_url, c.visitor_whatsapp,
      c.accepted_at, c.accepted_by,
      COALESCE(c.product_id, l.product_id, w.product_id) AS eff_product_id,
      l.name  AS l_name,
      l.email AS l_email,
      l.phone AS l_phone,
      l.product_id AS l_product_id,
      w.name AS w_name,
      w.primary_color AS w_primary_color,
      w.product_id AS w_product_id,
      pa.full_name AS au_name,
      pa.avatar_url AS au_avatar,
      ag.name AS ag_name,
      ag.avatar_url AS ag_avatar,
      sec.name AS sec_name,
      sec.color AS sec_color,
      prd.name AS prd_name
    FROM public.webchat_conversations c
    LEFT JOIN public.leads l            ON l.id = c.lead_id
    LEFT JOIN public.webchat_widgets w  ON w.id = c.widget_id
    LEFT JOIN public.profiles pa        ON pa.id = c.assigned_user_id
    LEFT JOIN public.product_agents ag  ON ag.id = c.current_agent_id
    LEFT JOIN public.sectors sec        ON sec.id = c.sector_id
    LEFT JOIN public.products prd       ON prd.id = COALESCE(c.product_id, l.product_id, w.product_id)
    WHERE
      (v_org_id IS NULL OR c.organization_id = v_org_id)
      AND (
        p_tab = 'all'
        OR (p_tab = 'attending' AND c.status IN ('human_active','bot_active'))
        OR (p_tab = 'waiting'   AND c.status = 'waiting_human')
        OR (p_tab = 'resolved'  AND c.status = 'closed')
      )
      AND (p_channel IS NULL OR c.channel = p_channel)
      AND (p_cursor_last_message_at IS NULL OR c.last_message_at < p_cursor_last_message_at)
      AND (
        v_is_admin
        OR c.assigned_user_id = p_user_id
        OR (c.sector_id IS NULL AND v_perm_unassigned_sector)
        OR (c.sector_id = ANY(v_user_sectors) AND c.assigned_user_id IS NULL AND v_perm_queue)
        OR (c.sector_id = ANY(v_user_sectors) AND c.assigned_user_id IS NOT NULL AND v_perm_other_users)
        OR (c.sector_id IS NOT NULL AND NOT (c.sector_id = ANY(v_user_sectors)) AND v_perm_other_queues)
      )
      AND (
        (p_product_ids IS NULL AND NOT p_include_no_product)
        OR (p_include_no_product AND COALESCE(c.product_id, l.product_id, w.product_id) IS NULL)
        OR (p_product_ids IS NOT NULL AND COALESCE(c.product_id, l.product_id, w.product_id) = ANY(p_product_ids))
      )
      AND (
        (p_sector_ids IS NULL AND NOT p_include_no_sector)
        OR (p_include_no_sector AND c.sector_id IS NULL)
        OR (p_sector_ids IS NOT NULL AND c.sector_id = ANY(p_sector_ids))
      )
      AND (
        (p_assigned_user_ids IS NULL AND NOT p_include_unassigned)
        OR (p_include_unassigned AND c.assigned_user_id IS NULL)
        OR (p_assigned_user_ids IS NOT NULL AND c.assigned_user_id = ANY(p_assigned_user_ids))
      )
      AND (
        p_tag_ids IS NULL
        OR EXISTS (
          SELECT 1 FROM public.lead_tag_assignments lta
          WHERE lta.lead_id = c.lead_id AND lta.tag_id = ANY(p_tag_ids)
        )
      )
      AND (
        p_search IS NULL OR p_search = ''
        OR c.visitor_name  ILIKE '%' || p_search || '%'
        OR c.visitor_email ILIKE '%' || p_search || '%'
        OR c.visitor_phone ILIKE '%' || p_search || '%'
        OR l.name          ILIKE '%' || p_search || '%'
        OR l.email         ILIKE '%' || p_search || '%'
        OR l.phone         ILIKE '%' || p_search || '%'
      )
  )
  SELECT
    b.id, b.organization_id, b.widget_id,
    b.visitor_id::text, b.lead_id, b.product_id,
    b.eff_product_id AS effective_product_id,
    b.prd_name::text AS effective_product_name,
    b.assigned_user_id,
    b.au_name::text AS assigned_user_name,
    b.au_avatar::text AS assigned_user_avatar,
    b.current_agent_id,
    b.ag_name::text AS current_agent_name,
    b.ag_avatar::text AS current_agent_avatar,
    b.sector_id,
    b.sec_name::text AS sector_name,
    b.sec_color::text AS sector_color,
    b.evolution_instance_id,
    b.status::text,
    b.channel::text,
    b.needs_human,
    b.last_message_at, b.unread_count_agents,
    b.created_at, b.updated_at, b.closed_at,
    b.visitor_name::text, b.visitor_email::text, b.visitor_phone::text,
    b.visitor_avatar_url::text, b.visitor_whatsapp::text,
    b.accepted_at, b.accepted_by,
    b.w_name::text AS widget_name,
    b.w_primary_color::text AS widget_primary_color,
    b.w_product_id AS widget_product_id,
    b.l_name::text AS lead_name,
    b.l_email::text AS lead_email,
    b.l_phone::text AS lead_phone,
    b.l_product_id AS lead_product_id
  FROM base b
  ORDER BY b.last_message_at DESC NULLS LAST, b.id DESC
  LIMIT GREATEST(1, LEAST(p_limit, 200));
END;
$function$
;

CREATE OR REPLACE FUNCTION public.increment_form_submissions_count(p_form_id uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
BEGIN
  UPDATE forms SET submissions_count = submissions_count + 1 WHERE id = p_form_id;
END;
$function$
;

CREATE OR REPLACE FUNCTION public.increment_form_views(p_form_id uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
BEGIN
  UPDATE forms SET views_count = views_count + 1 WHERE id = p_form_id;
END;
$function$
;

CREATE OR REPLACE FUNCTION public.increment_funnel_leads(p_funnel_id uuid, p_channel text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
BEGIN
  -- Atualiza contador agregado no funil
  UPDATE capture_funnels SET total_leads = total_leads + 1 WHERE id = p_funnel_id;
  
  -- Insere ou atualiza analytics por canal/dia
  INSERT INTO funnel_analytics (funnel_id, channel, date, leads_created, completions)
  VALUES (p_funnel_id, p_channel, CURRENT_DATE, 1, 1)
  ON CONFLICT (funnel_id, channel, date)
  DO UPDATE SET 
    leads_created = funnel_analytics.leads_created + 1,
    completions = funnel_analytics.completions + 1;
END;
$function$
;

CREATE OR REPLACE FUNCTION public.increment_funnel_views(p_funnel_id uuid, p_channel text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
BEGIN
  -- Atualiza contador agregado no funil
  UPDATE capture_funnels SET total_views = total_views + 1 WHERE id = p_funnel_id;
  
  -- Insere ou atualiza analytics por canal/dia
  INSERT INTO funnel_analytics (funnel_id, channel, date, views)
  VALUES (p_funnel_id, p_channel, CURRENT_DATE, 1)
  ON CONFLICT (funnel_id, channel, date)
  DO UPDATE SET views = funnel_analytics.views + 1;
END;
$function$
;

CREATE OR REPLACE FUNCTION public.increment_webhook_requests(p_webhook_id uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
BEGIN
  UPDATE webhooks 
  SET 
    requests_count = requests_count + 1,
    requests_this_month = requests_this_month + 1,
    last_request_at = now()
  WHERE id = p_webhook_id;
END;
$function$
;

CREATE OR REPLACE FUNCTION public.initialize_user_permissions(p_user_id uuid, p_organization_id uuid, p_role text DEFAULT 'seller'::text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
BEGIN
  INSERT INTO public.user_permissions (user_id, organization_id,
    view_queue_conversations, view_other_users_conversations, view_other_queues_conversations,
    allow_close_pending_tickets, view_all_contacts, allow_pipeline,
    allow_manage_client_portfolio, view_all_kanban_cards, view_all_schedules,
    allow_dashboard, allow_inbox_panel, allow_groups, allow_connection_actions,
    view_unassigned_sector_tickets, view_schedules_mode)
  VALUES (
    p_user_id, p_organization_id,
    -- view_queue_conversations: sellers also need this to pick up unassigned-sector tickets
    CASE WHEN p_role IN ('admin','manager') THEN true ELSE true END,
    CASE WHEN p_role IN ('admin','manager') THEN true ELSE false END,
    CASE WHEN p_role IN ('admin','manager') THEN true ELSE false END,
    true,
    CASE WHEN p_role IN ('admin', 'manager') THEN true ELSE false END,
    CASE WHEN p_role IN ('admin', 'manager') THEN true ELSE false END,
    CASE WHEN p_role IN ('admin', 'manager') THEN true ELSE false END,
    CASE WHEN p_role IN ('admin', 'manager') THEN true ELSE false END,
    CASE WHEN p_role IN ('admin', 'manager') THEN true ELSE false END,
    CASE WHEN p_role IN ('admin', 'manager') THEN true ELSE false END,
    -- allow_inbox_panel: sellers need to see the inbox
    true,
    CASE WHEN p_role IN ('admin', 'manager') THEN true ELSE false END,
    CASE WHEN p_role = 'admin' THEN true ELSE false END,
    -- view_unassigned_sector_tickets: sellers can see queue items without a sector
    true,
    CASE WHEN p_role IN ('admin', 'manager') THEN 'all' ELSE 'mine_only' END
  )
  ON CONFLICT (user_id) DO NOTHING;

  -- Initialize notification settings
  INSERT INTO public.user_notification_settings (user_id, organization_id)
  VALUES (p_user_id, p_organization_id)
  ON CONFLICT (user_id) DO NOTHING;
END;
$function$
;

CREATE OR REPLACE FUNCTION public.is_super_admin(_user_id uuid)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  SELECT EXISTS (
    SELECT 1 FROM public.user_roles
    WHERE user_id = _user_id AND role = 'super_admin'
  )
$function$
;

CREATE OR REPLACE FUNCTION public.is_system_initialized()
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  SELECT EXISTS (SELECT 1 FROM public.user_roles WHERE role = 'super_admin'::public.app_role)
$function$
;

CREATE OR REPLACE FUNCTION public.is_within_business_hours(p_org_id uuid)
 RETURNS boolean
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_config RECORD;
  v_now TIMESTAMPTZ := now();
  v_local_time TIME;
  v_local_date DATE;
  v_dow_key TEXT;
  v_blocks JSONB;
  v_block JSONB;
BEGIN
  SELECT * INTO v_config FROM public.business_hours WHERE organization_id = p_org_id;
  
  -- Sem configuração = sempre aberto
  IF NOT FOUND THEN
    RETURN TRUE;
  END IF;

  v_local_time := (v_now AT TIME ZONE v_config.timezone)::TIME;
  v_local_date := (v_now AT TIME ZONE v_config.timezone)::DATE;

  -- Feriado?
  IF EXISTS (
    SELECT 1 FROM public.business_holidays 
    WHERE organization_id = p_org_id AND date = v_local_date
  ) THEN
    RETURN FALSE;
  END IF;

  v_dow_key := CASE EXTRACT(DOW FROM v_local_date)::INT
    WHEN 0 THEN 'sun'
    WHEN 1 THEN 'mon'
    WHEN 2 THEN 'tue'
    WHEN 3 THEN 'wed'
    WHEN 4 THEN 'thu'
    WHEN 5 THEN 'fri'
    WHEN 6 THEN 'sat'
  END;

  v_blocks := v_config.schedule -> v_dow_key;

  IF v_blocks IS NULL OR jsonb_array_length(v_blocks) = 0 THEN
    RETURN FALSE;
  END IF;

  FOR v_block IN SELECT * FROM jsonb_array_elements(v_blocks) LOOP
    IF v_local_time >= (v_block->>'start')::TIME 
       AND v_local_time < (v_block->>'end')::TIME THEN
      RETURN TRUE;
    END IF;
  END LOOP;

  RETURN FALSE;
END;
$function$
;

CREATE OR REPLACE FUNCTION public.mark_default_password_changed()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
BEGIN
  -- Só age se for o admin padrão E a senha realmente mudou
  IF NEW.email = 'admin@vendus.com.br'
     AND OLD.encrypted_password IS DISTINCT FROM NEW.encrypted_password THEN
    UPDATE public.platform_settings
    SET default_password_changed = true,
        updated_at = now()
    WHERE default_password_changed = false;
  END IF;
  RETURN NEW;
END;
$function$
;

CREATE OR REPLACE FUNCTION public.move_to_dlq(source_queue text, dlq_name text, message_id bigint, payload jsonb)
 RETURNS bigint
 LANGUAGE plpgsql
 SECURITY DEFINER
AS $function$
DECLARE new_id BIGINT;
BEGIN
  SELECT pgmq.send(dlq_name, payload) INTO new_id;
  PERFORM pgmq.delete(source_queue, message_id);
  RETURN new_id;
EXCEPTION WHEN undefined_table THEN
  BEGIN
    PERFORM pgmq.create(dlq_name);
  EXCEPTION WHEN OTHERS THEN
    NULL;
  END;
  SELECT pgmq.send(dlq_name, payload) INTO new_id;
  BEGIN
    PERFORM pgmq.delete(source_queue, message_id);
  EXCEPTION WHEN undefined_table THEN
    NULL;
  END;
  RETURN new_id;
END;
$function$
;

CREATE OR REPLACE FUNCTION public.normalize_phone_br(p text)
 RETURNS text
 LANGUAGE plpgsql
 IMMUTABLE
AS $function$
DECLARE
  digits text;
BEGIN
  IF p IS NULL THEN RETURN NULL; END IF;
  digits := regexp_replace(p, '\D', '', 'g');
  digits := regexp_replace(digits, '^0+', '', 'g');
  IF length(digits) < 8 THEN RETURN NULL; END IF;
  IF length(digits) IN (10, 11) THEN
    digits := '55' || digits;
  END IF;
  RETURN digits;
END;
$function$
;

CREATE OR REPLACE FUNCTION public.pick_prompt_variant(p_experiment_id uuid, p_seed text)
 RETURNS TABLE(variant_id uuid, label text, prompt_override text, prompt_mode text)
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_total_weight INT;
  v_hash_pos INT;
  v_cumulative INT := 0;
  v_chosen RECORD;
BEGIN
  -- Soma pesos das variantes
  SELECT COALESCE(SUM(weight), 0) INTO v_total_weight
  FROM public.ai_prompt_variants
  WHERE experiment_id = p_experiment_id AND weight > 0;

  IF v_total_weight = 0 THEN
    RETURN;
  END IF;

  -- Hash determinístico do seed (lead_id) -> 0..total_weight-1
  v_hash_pos := abs(hashtext(COALESCE(p_seed, '') || p_experiment_id::text)) % v_total_weight;

  -- Itera variantes ordenadas e acha a faixa
  FOR v_chosen IN
    SELECT id, label, prompt_override, prompt_mode, weight
    FROM public.ai_prompt_variants
    WHERE experiment_id = p_experiment_id AND weight > 0
    ORDER BY created_at ASC, id ASC
  LOOP
    v_cumulative := v_cumulative + v_chosen.weight;
    IF v_hash_pos < v_cumulative THEN
      variant_id := v_chosen.id;
      label := v_chosen.label;
      prompt_override := v_chosen.prompt_override;
      prompt_mode := v_chosen.prompt_mode;
      RETURN NEXT;
      RETURN;
    END IF;
  END LOOP;
END;
$function$
;

CREATE OR REPLACE FUNCTION public.process_pending_queue(p_user_id uuid)
 RETURNS TABLE(assigned_lead_id uuid, assigned_squad_id uuid)
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_queue_item RECORD;
  v_user_squads uuid[];
BEGIN
  -- Get user's squads
  SELECT ARRAY_AGG(squad_id) INTO v_user_squads
  FROM squad_members WHERE user_id = p_user_id;

  IF v_user_squads IS NULL THEN
    RETURN;
  END IF;

  -- Find oldest pending lead in user's squads
  SELECT * INTO v_queue_item
  FROM lead_queue lq
  WHERE lq.squad_id = ANY(v_user_squads)
    AND lq.status = 'pending'
  ORDER BY lq.priority DESC, lq.queued_at ASC
  LIMIT 1
  FOR UPDATE SKIP LOCKED;

  IF NOT FOUND THEN
    RETURN;
  END IF;

  -- Assign the lead
  UPDATE leads SET assigned_to = p_user_id WHERE id = v_queue_item.lead_id;

  -- Update queue
  UPDATE lead_queue SET
    status = 'assigned',
    assigned_to = p_user_id,
    assigned_at = now()
  WHERE id = v_queue_item.id;

  -- Increment active leads
  UPDATE user_status SET active_leads_count = active_leads_count + 1
  WHERE user_id = p_user_id;

  assigned_lead_id := v_queue_item.lead_id;
  assigned_squad_id := v_queue_item.squad_id;
  RETURN NEXT;
END;
$function$
;

CREATE OR REPLACE FUNCTION public.protect_booking_public_updates()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
BEGIN
  -- Authenticated host/owner edits bypass this guard
  IF auth.uid() IS NOT NULL AND auth.uid() = OLD.host_user_id THEN
    RETURN NEW;
  END IF;

  -- Public/anon updates: keep identity columns immutable
  IF NEW.id IS DISTINCT FROM OLD.id
     OR NEW.organization_id IS DISTINCT FROM OLD.organization_id
     OR NEW.event_type_id IS DISTINCT FROM OLD.event_type_id
     OR NEW.host_user_id IS DISTINCT FROM OLD.host_user_id
     OR NEW.confirmation_token IS DISTINCT FROM OLD.confirmation_token
     OR NEW.guest_email IS DISTINCT FROM OLD.guest_email
     OR NEW.guest_name IS DISTINCT FROM OLD.guest_name
     OR NEW.guest_phone IS DISTINCT FROM OLD.guest_phone
     OR NEW.lead_id IS DISTINCT FROM OLD.lead_id
     OR NEW.calendar_event_id IS DISTINCT FROM OLD.calendar_event_id THEN
    RAISE EXCEPTION 'Public updates may only change status, cancellation_reason, start_time, end_time and timezone';
  END IF;
  RETURN NEW;
END;
$function$
;

CREATE OR REPLACE FUNCTION public.read_email_batch(queue_name text, batch_size integer, vt integer)
 RETURNS TABLE(msg_id bigint, read_ct integer, message jsonb)
 LANGUAGE plpgsql
 SECURITY DEFINER
AS $function$
BEGIN
  RETURN QUERY SELECT r.msg_id, r.read_ct, r.message FROM pgmq.read(queue_name, vt, batch_size) r;
EXCEPTION WHEN undefined_table THEN
  PERFORM pgmq.create(queue_name);
  RETURN;
END;
$function$
;

CREATE OR REPLACE FUNCTION public.record_variant_impression(p_variant_id uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
BEGIN
  UPDATE public.ai_prompt_variants
  SET impressions = impressions + 1
  WHERE id = p_variant_id;
END;
$function$
;

CREATE OR REPLACE FUNCTION public.record_variant_score(p_variant_id uuid, p_score numeric)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
BEGIN
  UPDATE public.ai_prompt_variants
  SET total_score = total_score + p_score,
      evaluations_count = evaluations_count + 1
  WHERE id = p_variant_id;
END;
$function$
;

CREATE OR REPLACE FUNCTION public.remove_lifecycle_tags_on_event(p_lead_id uuid, p_event_type text, p_product_id uuid DEFAULT NULL::uuid, p_organization_id uuid DEFAULT NULL::uuid)
 RETURNS TABLE(tag_id uuid, action text)
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_org_id uuid := p_organization_id;
  v_tag RECORD;
  v_tag_name text;
BEGIN
  IF v_org_id IS NULL THEN
    SELECT organization_id INTO v_org_id FROM leads WHERE id = p_lead_id;
    IF v_org_id IS NULL THEN RETURN; END IF;
  END IF;

  -- Remove TODAS as tags transitórias (is_lifecycle_status=true) atualmente atribuídas ao lead
  -- que pertencem a automações do MESMO produto (ou globais sem produto).
  -- NUNCA toca em tags permanentes (is_lifecycle_status=false).
  FOR v_tag IN
    SELECT DISTINCT lta.tag_id, lt.name AS tag_name
    FROM lead_tag_assignments lta
    JOIN lead_tags lt ON lt.id = lta.tag_id
    WHERE lta.lead_id = p_lead_id
      AND lt.organization_id = v_org_id
      AND lt.is_lifecycle_status = true
      AND EXISTS (
        SELECT 1 FROM tag_automations ta
        WHERE ta.tag_id_to_add = lta.tag_id
          AND ta.organization_id = v_org_id
          AND (
            ta.product_id = p_product_id
            OR (ta.product_id IS NULL AND p_product_id IS NULL)
          )
      )
  LOOP
    DELETE FROM lead_tag_assignments
    WHERE lead_id = p_lead_id AND lead_tag_assignments.tag_id = v_tag.tag_id;

    -- Auditoria
    INSERT INTO lead_notes (lead_id, organization_id, content, note_type, created_by)
    VALUES (
      p_lead_id,
      v_org_id,
      format('Etiqueta "%s" removida automaticamente (evento: %s)', v_tag.tag_name, p_event_type),
      'system',
      NULL
    );

    tag_id := v_tag.tag_id;
    action := 'removed';
    RETURN NEXT;
  END LOOP;

  RETURN;
END;
$function$
;

CREATE OR REPLACE FUNCTION public.reset_monthly_webhook_requests()
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
BEGIN
  UPDATE webhooks SET requests_this_month = 0;
END;
$function$
;

CREATE OR REPLACE FUNCTION public.search_catalog_smart(p_organization_id uuid, p_product_id uuid DEFAULT NULL::uuid, p_query text DEFAULT NULL::text, p_price_min numeric DEFAULT NULL::numeric, p_price_max numeric DEFAULT NULL::numeric, p_tags text[] DEFAULT NULL::text[], p_attribute_filters jsonb DEFAULT NULL::jsonb, p_limit integer DEFAULT 5)
 RETURNS TABLE(id uuid, title text, description text, price numeric, currency text, url text, thumbnail_url text, images jsonb, videos jsonb, documents jsonb, attributes jsonb, tags text[], match_score real, match_strategy text)
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_limit integer := GREATEST(LEAST(COALESCE(p_limit, 5), 20), 1);
  v_query_clean text := NULLIF(TRIM(COALESCE(p_query, '')), '');
  v_results_count integer;
BEGIN
  -- Camada 1: Full-text search (mais preciso) com filtros
  IF v_query_clean IS NOT NULL THEN
    RETURN QUERY
    SELECT
      pci.id, pci.title, pci.description, pci.price, pci.currency,
      pci.url, pci.thumbnail_url, pci.images, pci.videos, pci.documents,
      pci.attributes, pci.tags,
      ts_rank(pci.search_vector, websearch_to_tsquery('portuguese', v_query_clean))::real AS match_score,
      'fulltext'::text AS match_strategy
    FROM public.product_catalog_items pci
    WHERE pci.organization_id = p_organization_id
      AND pci.is_active = true
      AND (p_product_id IS NULL OR pci.product_id = p_product_id)
      AND (p_price_min IS NULL OR pci.price >= p_price_min)
      AND (p_price_max IS NULL OR pci.price <= p_price_max)
      AND (p_tags IS NULL OR pci.tags && p_tags)
      AND (p_attribute_filters IS NULL OR pci.attributes @> p_attribute_filters)
      AND pci.search_vector @@ websearch_to_tsquery('portuguese', v_query_clean)
    ORDER BY match_score DESC
    LIMIT v_limit;

    GET DIAGNOSTICS v_results_count = ROW_COUNT;
    IF v_results_count > 0 THEN RETURN; END IF;

    -- Camada 2: Trigram fuzzy (tolera erros de digitação)
    RETURN QUERY
    SELECT
      pci.id, pci.title, pci.description, pci.price, pci.currency,
      pci.url, pci.thumbnail_url, pci.images, pci.videos, pci.documents,
      pci.attributes, pci.tags,
      GREATEST(
        similarity(COALESCE(pci.title, ''), v_query_clean),
        similarity(COALESCE(pci.description, ''), v_query_clean) * 0.7
      )::real AS match_score,
      'fuzzy'::text AS match_strategy
    FROM public.product_catalog_items pci
    WHERE pci.organization_id = p_organization_id
      AND pci.is_active = true
      AND (p_product_id IS NULL OR pci.product_id = p_product_id)
      AND (p_price_min IS NULL OR pci.price >= p_price_min)
      AND (p_price_max IS NULL OR pci.price <= p_price_max)
      AND (p_tags IS NULL OR pci.tags && p_tags)
      AND (p_attribute_filters IS NULL OR pci.attributes @> p_attribute_filters)
      AND (
        COALESCE(pci.title, '') % v_query_clean
        OR COALESCE(pci.description, '') % v_query_clean
        OR COALESCE(pci.title, '') ILIKE '%' || v_query_clean || '%'
      )
    ORDER BY match_score DESC
    LIMIT v_limit;

    GET DIAGNOSTICS v_results_count = ROW_COUNT;
    IF v_results_count > 0 THEN RETURN; END IF;

    -- Camada 3: Fallback — alternativas próximas ignorando query (mantém só filtros estruturais)
    RETURN QUERY
    SELECT
      pci.id, pci.title, pci.description, pci.price, pci.currency,
      pci.url, pci.thumbnail_url, pci.images, pci.videos, pci.documents,
      pci.attributes, pci.tags,
      0.1::real AS match_score,
      'alternatives'::text AS match_strategy
    FROM public.product_catalog_items pci
    WHERE pci.organization_id = p_organization_id
      AND pci.is_active = true
      AND (p_product_id IS NULL OR pci.product_id = p_product_id)
      AND (p_price_min IS NULL OR pci.price >= p_price_min)
      AND (p_price_max IS NULL OR pci.price <= p_price_max)
    ORDER BY pci.created_at DESC
    LIMIT v_limit;
  ELSE
    -- Sem query: apenas filtros
    RETURN QUERY
    SELECT
      pci.id, pci.title, pci.description, pci.price, pci.currency,
      pci.url, pci.thumbnail_url, pci.images, pci.videos, pci.documents,
      pci.attributes, pci.tags,
      1.0::real AS match_score,
      'filter_only'::text AS match_strategy
    FROM public.product_catalog_items pci
    WHERE pci.organization_id = p_organization_id
      AND pci.is_active = true
      AND (p_product_id IS NULL OR pci.product_id = p_product_id)
      AND (p_price_min IS NULL OR pci.price >= p_price_min)
      AND (p_price_max IS NULL OR pci.price <= p_price_max)
      AND (p_tags IS NULL OR pci.tags && p_tags)
      AND (p_attribute_filters IS NULL OR pci.attributes @> p_attribute_filters)
    ORDER BY pci.created_at DESC
    LIMIT v_limit;
  END IF;
END;
$function$
;

CREATE OR REPLACE FUNCTION public.search_lead_memory(p_lead_id uuid, p_query_embedding vector, p_match_count integer DEFAULT 8, p_min_similarity numeric DEFAULT 0.5)
 RETURNS TABLE(id uuid, content text, source text, role text, importance_score numeric, similarity numeric, metadata jsonb, created_at timestamp with time zone)
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
BEGIN
  RETURN QUERY
  SELECT 
    m.id,
    m.content,
    m.source,
    m.role,
    m.importance_score,
    (1 - (m.embedding <=> p_query_embedding))::NUMERIC AS similarity,
    m.metadata,
    m.created_at
  FROM public.lead_semantic_memory m
  WHERE m.lead_id = p_lead_id
    AND m.embedding IS NOT NULL
    AND (1 - (m.embedding <=> p_query_embedding)) >= p_min_similarity
  ORDER BY 
    -- Combina similaridade + importância
    ((1 - (m.embedding <=> p_query_embedding)) * 0.7 + m.importance_score * 0.3) DESC,
    m.created_at DESC
  LIMIT p_match_count;
END;
$function$
;

CREATE OR REPLACE FUNCTION public.sync_active_leads_count()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
BEGIN
  -- Decrement old assignee's counter
  IF OLD.assigned_to IS NOT NULL AND OLD.assigned_to IS DISTINCT FROM NEW.assigned_to THEN
    UPDATE user_status 
    SET active_leads_count = GREATEST(0, active_leads_count - 1)
    WHERE user_id = OLD.assigned_to;
  END IF;

  -- Increment new assignee's counter
  IF NEW.assigned_to IS NOT NULL AND NEW.assigned_to IS DISTINCT FROM OLD.assigned_to THEN
    -- Ensure user_status record exists
    INSERT INTO user_status (user_id, organization_id, status, active_leads_count)
    SELECT NEW.assigned_to, NEW.organization_id, 'offline', 0
    WHERE NOT EXISTS (
      SELECT 1 FROM user_status WHERE user_id = NEW.assigned_to
    );
    
    UPDATE user_status 
    SET active_leads_count = active_leads_count + 1
    WHERE user_id = NEW.assigned_to;
  END IF;

  RETURN NEW;
END;
$function$
;

CREATE OR REPLACE FUNCTION public.update_catalog_search_vector()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO 'public'
AS $function$
DECLARE
  attr_text TEXT := '';
BEGIN
  -- Concatena valores escalares do JSONB attributes para indexar
  IF NEW.attributes IS NOT NULL THEN
    SELECT string_agg(value::text, ' ')
    INTO attr_text
    FROM jsonb_each_text(NEW.attributes);
  END IF;

  NEW.search_vector :=
    setweight(to_tsvector('portuguese', COALESCE(NEW.title, '')), 'A') ||
    setweight(to_tsvector('portuguese', COALESCE(array_to_string(NEW.tags, ' '), '')), 'B') ||
    setweight(to_tsvector('portuguese', COALESCE(attr_text, '')), 'B') ||
    setweight(to_tsvector('portuguese', COALESCE(NEW.description, '')), 'C');

  NEW.updated_at := now();
  RETURN NEW;
END;
$function$
;

CREATE OR REPLACE FUNCTION public.update_ticket_on_new_message()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
BEGIN
  UPDATE public.support_tickets
  SET 
    last_message_at = NEW.created_at,
    last_message_by_role = NEW.author_role,
    unread_for_admin = CASE WHEN NEW.author_role = 'super_admin' THEN true ELSE unread_for_admin END,
    unread_for_super_admin = CASE WHEN NEW.author_role = 'admin' THEN true ELSE unread_for_super_admin END,
    status = CASE 
      WHEN status = 'closed' AND NEW.author_role = 'admin' THEN 'open'::support_ticket_status
      ELSE status
    END,
    updated_at = now()
  WHERE id = NEW.ticket_id;
  RETURN NEW;
END;
$function$
;

CREATE OR REPLACE FUNCTION public.update_updated_at_column()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO 'public'
AS $function$
BEGIN
    NEW.updated_at = now();
    RETURN NEW;
END;
$function$
;

CREATE OR REPLACE FUNCTION public.user_belongs_to_organization(_user_id uuid, _org_id uuid)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
    SELECT EXISTS (
        SELECT 1
        FROM public.profiles
        WHERE id = _user_id
          AND organization_id = _org_id
    )
$function$
;

CREATE OR REPLACE FUNCTION public.user_in_sector_organization(_user_id uuid, _sector_id uuid)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  SELECT EXISTS (
    SELECT 1
    FROM public.sectors s
    JOIN public.profiles p ON p.organization_id = s.organization_id
    WHERE s.id = _sector_id AND p.id = _user_id
  );
$function$
;

CREATE OR REPLACE FUNCTION public.user_sector_ids(_user_id uuid)
 RETURNS SETOF uuid
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  SELECT sector_id FROM public.sector_members WHERE user_id = _user_id;
$function$
;

CREATE OR REPLACE FUNCTION public.validate_scheduled_message_status()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO 'public'
AS $function$
BEGIN
  IF NEW.status NOT IN ('pending', 'sent', 'cancelled', 'failed') THEN
    RAISE EXCEPTION 'Invalid status: %', NEW.status;
  END IF;
  RETURN NEW;
END;
$function$
;

-- ============================================================
-- 05_triggers_and_views.sql
-- ============================================================

-- TRIGGERS
CREATE TRIGGER trg_post_sale_scenarios_updated_at BEFORE UPDATE ON public.agent_post_sale_scenarios FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();
CREATE TRIGGER agent_routing_rules_updated_at BEFORE UPDATE ON public.agent_routing_rules FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();
CREATE TRIGGER update_agent_safety_limits_updated_at BEFORE UPDATE ON public.agent_safety_limits FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();
CREATE TRIGGER agent_specialists_updated_at BEFORE UPDATE ON public.agent_specialists FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();
CREATE TRIGGER update_agent_training_materials_updated_at BEFORE UPDATE ON public.agent_training_materials FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();
CREATE TRIGGER update_ai_knowledge_base_updated_at BEFORE UPDATE ON public.ai_knowledge_base FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();
CREATE TRIGGER ai_experiments_updated_at BEFORE UPDATE ON public.ai_prompt_experiments FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();
CREATE TRIGGER ai_variants_updated_at BEFORE UPDATE ON public.ai_prompt_variants FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();
CREATE TRIGGER update_auto_notification_settings_updated_at BEFORE UPDATE ON public.auto_notification_settings FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();
CREATE TRIGGER update_booking_event_types_updated_at BEFORE UPDATE ON public.booking_event_types FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();
CREATE TRIGGER trg_protect_booking_public_updates BEFORE UPDATE ON public.booking_requests FOR EACH ROW EXECUTE FUNCTION protect_booking_public_updates();
CREATE TRIGGER update_business_hours_updated_at BEFORE UPDATE ON public.business_hours FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();
CREATE TRIGGER update_cadence_templates_updated_at BEFORE UPDATE ON public.cadence_templates FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();
CREATE TRIGGER cakto_credentials_updated_at BEFORE UPDATE ON public.cakto_credentials FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();
CREATE TRIGGER cakto_orders_updated_at BEFORE UPDATE ON public.cakto_orders FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();
CREATE TRIGGER cakto_recovery_config_updated_at BEFORE UPDATE ON public.cakto_recovery_config FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();
CREATE TRIGGER update_calendar_events_updated_at BEFORE UPDATE ON public.calendar_events FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();
CREATE TRIGGER update_capture_funnels_updated_at BEFORE UPDATE ON public.capture_funnels FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();
CREATE TRIGGER update_chat_flows_updated_at BEFORE UPDATE ON public.chat_flows FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();
CREATE TRIGGER update_commission_rules_updated_at BEFORE UPDATE ON public.commission_rules FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();
CREATE TRIGGER update_custom_fields_updated_at BEFORE UPDATE ON public.custom_fields FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();
CREATE TRIGGER update_deals_updated_at BEFORE UPDATE ON public.deals FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();
CREATE TRIGGER update_distribution_config_updated_at BEFORE UPDATE ON public.distribution_config FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();
CREATE TRIGGER update_email_templates_updated_at BEFORE UPDATE ON public.email_templates FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();
CREATE TRIGGER update_evolution_instances_updated_at BEFORE UPDATE ON public.evolution_instances FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();
CREATE TRIGGER update_facebook_lead_integrations_updated_at BEFORE UPDATE ON public.facebook_lead_integrations FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();
CREATE TRIGGER update_form_templates_updated_at BEFORE UPDATE ON public.form_templates FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();
CREATE TRIGGER update_forms_updated_at BEFORE UPDATE ON public.forms FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();
CREATE TRIGGER update_google_calendar_connections_updated_at BEFORE UPDATE ON public.google_calendar_connections FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();
CREATE TRIGGER update_help_articles_updated_at BEFORE UPDATE ON public.help_articles FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();
CREATE TRIGGER update_help_categories_updated_at BEFORE UPDATE ON public.help_categories FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();
CREATE TRIGGER trg_hotmart_credentials_updated_at BEFORE UPDATE ON public.hotmart_credentials FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();
CREATE TRIGGER trg_hotmart_orders_updated_at BEFORE UPDATE ON public.hotmart_orders FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();
CREATE TRIGGER trg_hotmart_product_mapping_updated_at BEFORE UPDATE ON public.hotmart_product_mapping FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();
CREATE TRIGGER update_integration_settings_updated_at BEFORE UPDATE ON public.integration_settings FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();
CREATE TRIGGER update_lead_tags_updated_at BEFORE UPDATE ON public.lead_tags FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();
CREATE TRIGGER leads_assignee_change AFTER UPDATE OF assigned_to ON public.leads FOR EACH ROW EXECUTE FUNCTION sync_active_leads_count();
CREATE TRIGGER leads_assignee_insert AFTER INSERT ON public.leads FOR EACH ROW WHEN ((new.assigned_to IS NOT NULL)) EXECUTE FUNCTION sync_active_leads_count();
CREATE TRIGGER update_leads_updated_at BEFORE UPDATE ON public.leads FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();
CREATE TRIGGER update_materials_updated_at BEFORE UPDATE ON public.materials FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();
CREATE TRIGGER update_objections_updated_at BEFORE UPDATE ON public.objections FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();
CREATE TRIGGER update_org_ai_credentials_updated_at BEFORE UPDATE ON public.org_ai_credentials FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();
CREATE TRIGGER update_org_ai_routing_updated_at BEFORE UPDATE ON public.org_ai_routing FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();
CREATE TRIGGER update_org_orchestrator_config_updated_at BEFORE UPDATE ON public.organization_orchestrator_config FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();
CREATE TRIGGER trg_ensure_org_owner_is_admin AFTER INSERT OR UPDATE OF owner_id ON public.organizations FOR EACH ROW EXECUTE FUNCTION ensure_org_owner_is_admin();
CREATE TRIGGER update_organizations_updated_at BEFORE UPDATE ON public.organizations FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();
CREATE TRIGGER payment_links_updated_at BEFORE UPDATE ON public.payment_links FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();
CREATE TRIGGER update_platform_email_settings_updated_at BEFORE UPDATE ON public.platform_email_settings FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();
CREATE TRIGGER update_platform_email_templates_updated_at BEFORE UPDATE ON public.platform_email_templates FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();
CREATE TRIGGER update_platform_plans_updated_at BEFORE UPDATE ON public.platform_plans FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();
CREATE TRIGGER update_platform_releases_updated_at BEFORE UPDATE ON public.platform_releases FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();
CREATE TRIGGER update_platform_settings_updated_at BEFORE UPDATE ON public.platform_settings FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();
CREATE TRIGGER update_post_sale_event_actions_updated_at BEFORE UPDATE ON public.post_sale_event_actions FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();
CREATE TRIGGER update_product_agents_updated_at BEFORE UPDATE ON public.product_agents FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();
CREATE TRIGGER product_catalog_items_search_vector_trigger BEFORE INSERT OR UPDATE ON public.product_catalog_items FOR EACH ROW EXECUTE FUNCTION update_catalog_search_vector();
CREATE TRIGGER update_product_ctas_updated_at BEFORE UPDATE ON public.product_ctas FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();
CREATE TRIGGER update_product_knowledge_sources_updated_at BEFORE UPDATE ON public.product_knowledge_sources FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();
CREATE TRIGGER trg_product_offers_updated BEFORE UPDATE ON public.product_offers FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();
CREATE TRIGGER update_product_onboarding_state_updated_at BEFORE UPDATE ON public.product_onboarding_state FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();
CREATE TRIGGER trg_product_suites_updated BEFORE UPDATE ON public.product_suites FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();
CREATE TRIGGER update_product_training_videos_updated_at BEFORE UPDATE ON public.product_training_videos FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();
CREATE TRIGGER update_products_updated_at BEFORE UPDATE ON public.products FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();
CREATE TRIGGER trg_ensure_first_user_is_admin AFTER INSERT OR UPDATE OF organization_id ON public.profiles FOR EACH ROW EXECUTE FUNCTION ensure_first_user_is_admin();
CREATE TRIGGER update_profiles_updated_at BEFORE UPDATE ON public.profiles FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();
CREATE TRIGGER update_sales_goals_updated_at BEFORE UPDATE ON public.sales_goals FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();
CREATE TRIGGER update_sales_squads_updated_at BEFORE UPDATE ON public.sales_squads FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();
CREATE TRIGGER trg_validate_scheduled_message_status BEFORE INSERT OR UPDATE ON public.scheduled_messages FOR EACH ROW EXECUTE FUNCTION validate_scheduled_message_status();
CREATE TRIGGER update_sectors_updated_at BEFORE UPDATE ON public.sectors FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();
CREATE TRIGGER update_stage_values_updated_at BEFORE UPDATE ON public.stage_values FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();
CREATE TRIGGER update_subscriptions_updated_at BEFORE UPDATE ON public.subscriptions FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();
CREATE TRIGGER trg_support_message_updates_ticket AFTER INSERT ON public.support_messages FOR EACH ROW EXECUTE FUNCTION update_ticket_on_new_message();
CREATE TRIGGER update_support_tickets_updated_at BEFORE UPDATE ON public.support_tickets FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();
CREATE TRIGGER update_tag_automations_updated_at BEFORE UPDATE ON public.tag_automations FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();
CREATE TRIGGER update_tasks_updated_at BEFORE UPDATE ON public.tasks FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();
CREATE TRIGGER update_user_notification_settings_updated_at BEFORE UPDATE ON public.user_notification_settings FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();
CREATE TRIGGER update_user_status_updated_at BEFORE UPDATE ON public.user_status FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();
CREATE TRIGGER update_webchat_agent_configs_updated_at BEFORE UPDATE ON public.webchat_agent_configs FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();
CREATE TRIGGER trg_enforce_single_attendant BEFORE UPDATE OF assigned_user_id, current_agent_id ON public.webchat_conversations FOR EACH ROW EXECUTE FUNCTION enforce_single_attendant();
CREATE TRIGGER trg_fill_default_sector BEFORE INSERT ON public.webchat_conversations FOR EACH ROW EXECUTE FUNCTION fill_default_sector();
CREATE TRIGGER update_webchat_conversations_updated_at BEFORE UPDATE ON public.webchat_conversations FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();
CREATE TRIGGER update_webchat_widgets_updated_at BEFORE UPDATE ON public.webchat_widgets FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();
CREATE TRIGGER update_webhooks_updated_at BEFORE UPDATE ON public.webhooks FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();

-- VIEWS
CREATE OR REPLACE VIEW public.platform_branding_public AS
SELECT
  id,
  platform_name,
  logo_url,
  logo_dark_url,
  favicon_url,
  primary_color,
  accent_color,
  font_family,
  font_url,
  default_theme,
  default_language,
  base_font_size,
  border_radius,
  footer_text,
  terms_url,
  privacy_url,
  support_email,
  NULL::text AS public_app_url,
  login_headline,
  login_subheadline,
  login_stats_enabled,
  login_bg_image_url,
  login_bg_layout,
  login_logo_position,
  hide_widget_branding,
  widget_accent_color,
  browser_title,
  meta_description,
  og_image_url,
  twitter_handle,
  powered_by_text,
  gradient_style,
  gradient_custom,
  created_at,
  updated_at
FROM public.platform_settings;

CREATE OR REPLACE VIEW public.public_booking_profiles AS
SELECT
  id,
  full_name,
  avatar_url,
  booking_slug,
  booking_bio
FROM public.profiles
WHERE booking_slug IS NOT NULL;

CREATE OR REPLACE VIEW public.v_agent_quality_30d AS
SELECT
  organization_id,
  agent_id,
  COUNT(*)::bigint AS evaluations,
  ROUND(AVG(score_overall), 2) AS avg_overall,
  ROUND(AVG(score_clarity), 2) AS avg_clarity,
  ROUND(AVG(score_tone), 2) AS avg_tone,
  ROUND(AVG(score_objectivity), 2) AS avg_objectivity,
  ROUND(AVG(score_accuracy), 2) AS avg_accuracy,
  ROUND(AVG(score_conversion_potential), 2) AS avg_conversion_potential
FROM public.ai_quality_evaluations
WHERE created_at >= (now() - interval '30 days')
GROUP BY organization_id, agent_id;


-- ============================================================
-- 06_rls_policies.sql
-- ============================================================

-- ENABLE RLS on tables
ALTER TABLE public.admin_agent_messages ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.admin_notifications ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.agent_action_logs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.agent_activation_logs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.agent_handoff_history ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.agent_post_sale_scenarios ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.agent_routing_rules ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.agent_safety_limits ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.agent_specialists ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.agent_tool_executions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.agent_training_materials ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.ai_audits ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.ai_insights ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.ai_knowledge_base ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.ai_outreach_queue ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.ai_prompt_experiments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.ai_prompt_variants ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.ai_quality_evaluations ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.ai_response_feedback ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.ai_router_failures ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.auto_notification_settings ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.availability_overrides ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.billing_history ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.booking_event_types ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.booking_requests ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.business_holidays ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.business_hours ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.cadence_templates ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.cakto_credentials ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.cakto_orders ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.cakto_recovery_config ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.cakto_recovery_dispatches ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.calendar_events ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.capture_funnels ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.catalog_sync_logs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.chat_flows ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.commission_rules ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.commissions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.conversation_notes ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.conversation_transfers ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.custom_fields ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.deals ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.distribution_config ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.email_send_log ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.email_send_state ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.email_templates ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.email_unsubscribe_tokens ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.evolution_instances ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.facebook_lead_integrations ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.facebook_lead_logs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.form_blocks ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.form_submissions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.form_templates ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.forms ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.funnel_analytics ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.funnel_webhook_logs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.google_calendar_connections ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.help_article_feedback ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.help_articles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.help_categories ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.hotmart_credentials ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.hotmart_orders ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.hotmart_product_mapping ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.integration_settings ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.interactions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.lead_notes ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.lead_queue ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.lead_semantic_memory ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.lead_stage_history ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.lead_tag_assignments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.lead_tags ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.lead_transfer_history ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.leads ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.mass_email_campaigns ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.mass_email_recipients ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.materials ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.message_reactions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.notification_logs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.notifications ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.objections ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.orchestration_logs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.org_ai_credentials ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.org_ai_routing ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.organization_orchestrator_config ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.organizations ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.payment_links ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.pipeline_stages ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.platform_audit_logs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.platform_email_settings ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.platform_email_templates ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.platform_plans ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.platform_release_reads ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.platform_releases ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.platform_settings ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.post_sale_event_actions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.post_sale_event_logs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.product_agents ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.product_catalog_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.product_ctas ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.product_knowledge_sources ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.product_offers ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.product_onboarding_state ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.product_suites ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.product_training_videos ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.products ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.quick_replies ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.sales_goals ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.sales_leads ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.sales_squads ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.sankhya_mappings ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.sankhya_sync_logs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.scheduled_messages ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.sector_members ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.sectors ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.squad_members ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.stage_values ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.subscriptions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.support_messages ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.support_tickets ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.suppressed_emails ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.tag_automations ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.tasks ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.team_invitations ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.user_availability ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.user_badges ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.user_notification_settings ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.user_permissions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.user_product_assignments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.user_roles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.user_status ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.webchat_agent_configs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.webchat_assignment_events ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.webchat_conversations ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.webchat_messages ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.webchat_widgets ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.webhook_logs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.webhook_sample_requests ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.webhooks ENABLE ROW LEVEL SECURITY;

-- POLICIES
CREATE POLICY "Admins can view their org admin agent messages" ON public.admin_agent_messages AS PERMISSIVE FOR SELECT TO authenticated
  USING ((user_belongs_to_organization(auth.uid(), organization_id) AND (has_role(auth.uid(), 'admin'::app_role) OR is_super_admin(auth.uid()))));
CREATE POLICY "Service role can insert admin agent messages" ON public.admin_agent_messages AS PERMISSIVE FOR INSERT TO authenticated
  WITH CHECK ((user_belongs_to_organization(auth.uid(), organization_id) AND has_role(auth.uid(), 'admin'::app_role)));
CREATE POLICY "Admins and managers can create admin notifications" ON public.admin_notifications AS PERMISSIVE FOR INSERT TO public
  WITH CHECK ((user_belongs_to_organization(auth.uid(), organization_id) AND (has_role(auth.uid(), 'admin'::app_role) OR has_role(auth.uid(), 'manager'::app_role))));
CREATE POLICY "Admins and managers can update admin notifications" ON public.admin_notifications AS PERMISSIVE FOR UPDATE TO public
  USING ((user_belongs_to_organization(auth.uid(), organization_id) AND (has_role(auth.uid(), 'admin'::app_role) OR has_role(auth.uid(), 'manager'::app_role))));
CREATE POLICY "Admins and managers can view admin notifications" ON public.admin_notifications AS PERMISSIVE FOR SELECT TO public
  USING ((user_belongs_to_organization(auth.uid(), organization_id) AND (has_role(auth.uid(), 'admin'::app_role) OR has_role(auth.uid(), 'manager'::app_role))));
CREATE POLICY "Service role can insert action logs" ON public.agent_action_logs AS PERMISSIVE FOR INSERT TO service_role
  WITH CHECK (true);
CREATE POLICY "Users can view action logs from their organization" ON public.agent_action_logs AS PERMISSIVE FOR SELECT TO public
  USING ((organization_id IN ( SELECT profiles.organization_id
   FROM profiles
  WHERE (profiles.id = auth.uid()))));
CREATE POLICY "Org admins/managers can view activation logs" ON public.agent_activation_logs AS PERMISSIVE FOR SELECT TO authenticated
  USING ((user_belongs_to_organization(auth.uid(), organization_id) AND (has_role(auth.uid(), 'admin'::app_role) OR has_role(auth.uid(), 'manager'::app_role) OR is_super_admin(auth.uid()))));
CREATE POLICY "Service role inserts activation logs" ON public.agent_activation_logs AS PERMISSIVE FOR INSERT TO service_role
  WITH CHECK (true);
CREATE POLICY "Org members can read handoff history" ON public.agent_handoff_history AS PERMISSIVE FOR SELECT TO authenticated
  USING (user_belongs_to_organization(auth.uid(), organization_id));
CREATE POLICY "Service role full access on handoff history" ON public.agent_handoff_history AS PERMISSIVE FOR ALL TO service_role
  USING (true)
  WITH CHECK (true);
CREATE POLICY "Admins/managers can delete scenarios" ON public.agent_post_sale_scenarios AS PERMISSIVE FOR DELETE TO public
  USING ((user_belongs_to_organization(auth.uid(), organization_id) AND (has_role(auth.uid(), 'admin'::app_role) OR has_role(auth.uid(), 'manager'::app_role))));
CREATE POLICY "Admins/managers can insert scenarios" ON public.agent_post_sale_scenarios AS PERMISSIVE FOR INSERT TO public
  WITH CHECK ((user_belongs_to_organization(auth.uid(), organization_id) AND (has_role(auth.uid(), 'admin'::app_role) OR has_role(auth.uid(), 'manager'::app_role))));
CREATE POLICY "Admins/managers can update scenarios" ON public.agent_post_sale_scenarios AS PERMISSIVE FOR UPDATE TO public
  USING ((user_belongs_to_organization(auth.uid(), organization_id) AND (has_role(auth.uid(), 'admin'::app_role) OR has_role(auth.uid(), 'manager'::app_role))));
CREATE POLICY "Admins/managers can view scenarios" ON public.agent_post_sale_scenarios AS PERMISSIVE FOR SELECT TO public
  USING ((user_belongs_to_organization(auth.uid(), organization_id) AND (has_role(auth.uid(), 'admin'::app_role) OR has_role(auth.uid(), 'manager'::app_role))));
CREATE POLICY "Org members can manage routing rules" ON public.agent_routing_rules AS PERMISSIVE FOR ALL TO authenticated
  USING (user_belongs_to_organization(auth.uid(), organization_id))
  WITH CHECK (user_belongs_to_organization(auth.uid(), organization_id));
CREATE POLICY "Service role full access on routing rules" ON public.agent_routing_rules AS PERMISSIVE FOR ALL TO service_role
  USING (true)
  WITH CHECK (true);
CREATE POLICY "Org admin manages safety limits" ON public.agent_safety_limits AS PERMISSIVE FOR ALL TO authenticated
  USING ((user_belongs_to_organization(auth.uid(), organization_id) AND (has_role(auth.uid(), 'admin'::app_role) OR is_super_admin(auth.uid()))))
  WITH CHECK ((user_belongs_to_organization(auth.uid(), organization_id) AND (has_role(auth.uid(), 'admin'::app_role) OR is_super_admin(auth.uid()))));
CREATE POLICY "Org members read safety limits" ON public.agent_safety_limits AS PERMISSIVE FOR SELECT TO authenticated
  USING ((user_belongs_to_organization(auth.uid(), organization_id) OR is_super_admin(auth.uid())));
CREATE POLICY "Org members can manage specialists" ON public.agent_specialists AS PERMISSIVE FOR ALL TO authenticated
  USING (user_belongs_to_organization(auth.uid(), organization_id))
  WITH CHECK (user_belongs_to_organization(auth.uid(), organization_id));
CREATE POLICY "Service role full access on specialists" ON public.agent_specialists AS PERMISSIVE FOR ALL TO service_role
  USING (true)
  WITH CHECK (true);
CREATE POLICY "Org members read tool executions" ON public.agent_tool_executions AS PERMISSIVE FOR SELECT TO authenticated
  USING ((user_belongs_to_organization(auth.uid(), organization_id) OR is_super_admin(auth.uid())));
CREATE POLICY "Service role inserts tool executions" ON public.agent_tool_executions AS PERMISSIVE FOR INSERT TO service_role
  WITH CHECK (true);
CREATE POLICY "Super admin reads all tool executions" ON public.agent_tool_executions AS PERMISSIVE FOR SELECT TO authenticated
  USING (is_super_admin(auth.uid()));
CREATE POLICY "Admins/Managers can manage training materials" ON public.agent_training_materials AS PERMISSIVE FOR ALL TO public
  USING (((organization_id IN ( SELECT profiles.organization_id
   FROM profiles
  WHERE (profiles.id = auth.uid()))) AND (has_role(auth.uid(), 'admin'::app_role) OR has_role(auth.uid(), 'manager'::app_role))));
CREATE POLICY "Users can view training materials in their org" ON public.agent_training_materials AS PERMISSIVE FOR SELECT TO public
  USING ((organization_id IN ( SELECT profiles.organization_id
   FROM profiles
  WHERE (profiles.id = auth.uid()))));
CREATE POLICY "Authenticated users can insert audits" ON public.ai_audits AS PERMISSIVE FOR INSERT TO authenticated
  WITH CHECK (((EXISTS ( SELECT 1
   FROM interactions i
  WHERE ((i.id = ai_audits.interaction_id) AND (i.user_id = auth.uid())))) OR has_role(auth.uid(), 'admin'::app_role) OR has_role(auth.uid(), 'manager'::app_role)));
CREATE POLICY "Users can view audits of their interactions" ON public.ai_audits AS PERMISSIVE FOR SELECT TO authenticated
  USING ((EXISTS ( SELECT 1
   FROM (interactions i
     JOIN leads l ON ((l.id = i.lead_id)))
  WHERE ((i.id = ai_audits.interaction_id) AND (l.organization_id = get_user_organization(auth.uid()))))));
CREATE POLICY "Authenticated users can insert insights" ON public.ai_insights AS PERMISSIVE FOR INSERT TO authenticated
  WITH CHECK (((user_id = auth.uid()) OR (organization_id = get_user_organization(auth.uid()))));
CREATE POLICY "Users can view their insights" ON public.ai_insights AS PERMISSIVE FOR SELECT TO authenticated
  USING (((user_id = auth.uid()) OR (organization_id = get_user_organization(auth.uid()))));
CREATE POLICY "Admins and managers can manage knowledge base" ON public.ai_knowledge_base AS PERMISSIVE FOR ALL TO public
  USING (((organization_id = get_user_organization(auth.uid())) AND (has_role(auth.uid(), 'admin'::app_role) OR has_role(auth.uid(), 'manager'::app_role))));
CREATE POLICY "Users can view knowledge base of their org products" ON public.ai_knowledge_base AS PERMISSIVE FOR SELECT TO public
  USING ((EXISTS ( SELECT 1
   FROM products p
  WHERE ((p.id = ai_knowledge_base.product_id) AND (p.organization_id = get_user_organization(auth.uid()))))));
CREATE POLICY "Users can insert outreach in their org" ON public.ai_outreach_queue AS PERMISSIVE FOR INSERT TO public
  WITH CHECK ((organization_id IN ( SELECT profiles.organization_id
   FROM profiles
  WHERE (profiles.id = auth.uid()))));
CREATE POLICY "Users can update outreach in their org" ON public.ai_outreach_queue AS PERMISSIVE FOR UPDATE TO public
  USING ((organization_id IN ( SELECT profiles.organization_id
   FROM profiles
  WHERE (profiles.id = auth.uid()))));
CREATE POLICY "Users can view outreach in their org" ON public.ai_outreach_queue AS PERMISSIVE FOR SELECT TO public
  USING ((organization_id IN ( SELECT profiles.organization_id
   FROM profiles
  WHERE (profiles.id = auth.uid()))));
CREATE POLICY "Org members can manage experiments" ON public.ai_prompt_experiments AS PERMISSIVE FOR ALL TO authenticated
  USING (user_belongs_to_organization(auth.uid(), organization_id))
  WITH CHECK (user_belongs_to_organization(auth.uid(), organization_id));
CREATE POLICY "Service role full access on experiments" ON public.ai_prompt_experiments AS PERMISSIVE FOR ALL TO service_role
  USING (true)
  WITH CHECK (true);
CREATE POLICY "Org members can manage variants" ON public.ai_prompt_variants AS PERMISSIVE FOR ALL TO authenticated
  USING (user_belongs_to_organization(auth.uid(), organization_id))
  WITH CHECK (user_belongs_to_organization(auth.uid(), organization_id));
CREATE POLICY "Service role full access on variants" ON public.ai_prompt_variants AS PERMISSIVE FOR ALL TO service_role
  USING (true)
  WITH CHECK (true);
CREATE POLICY "Org members can read evaluations" ON public.ai_quality_evaluations AS PERMISSIVE FOR SELECT TO authenticated
  USING (user_belongs_to_organization(auth.uid(), organization_id));
CREATE POLICY "Service role full access on evaluations" ON public.ai_quality_evaluations AS PERMISSIVE FOR ALL TO service_role
  USING (true)
  WITH CHECK (true);
CREATE POLICY "Users can create feedback for their organization" ON public.ai_response_feedback AS PERMISSIVE FOR INSERT TO public
  WITH CHECK ((organization_id IN ( SELECT profiles.organization_id
   FROM profiles
  WHERE (profiles.id = auth.uid()))));
CREATE POLICY "Users can delete feedback from their organization" ON public.ai_response_feedback AS PERMISSIVE FOR DELETE TO public
  USING ((organization_id IN ( SELECT profiles.organization_id
   FROM profiles
  WHERE (profiles.id = auth.uid()))));
CREATE POLICY "Users can update feedback from their organization" ON public.ai_response_feedback AS PERMISSIVE FOR UPDATE TO public
  USING ((organization_id IN ( SELECT profiles.organization_id
   FROM profiles
  WHERE (profiles.id = auth.uid()))));
CREATE POLICY "Users can view feedback from their organization" ON public.ai_response_feedback AS PERMISSIVE FOR SELECT TO public
  USING ((organization_id IN ( SELECT profiles.organization_id
   FROM profiles
  WHERE (profiles.id = auth.uid()))));
CREATE POLICY "Org admins can view router failures" ON public.ai_router_failures AS PERMISSIVE FOR SELECT TO authenticated
  USING (((organization_id = get_user_organization(auth.uid())) AND (has_role(auth.uid(), 'admin'::app_role) OR has_role(auth.uid(), 'super_admin'::app_role))));
CREATE POLICY "Admins can manage auto notification settings" ON public.auto_notification_settings AS PERMISSIVE FOR ALL TO public
  USING (((organization_id = get_user_organization(auth.uid())) AND has_role(auth.uid(), 'admin'::app_role)));
CREATE POLICY "Users can view their org auto notification settings" ON public.auto_notification_settings AS PERMISSIVE FOR SELECT TO public
  USING ((organization_id = get_user_organization(auth.uid())));
CREATE POLICY "Org members can view availability overrides" ON public.availability_overrides AS PERMISSIVE FOR SELECT TO authenticated
  USING (user_belongs_to_organization(auth.uid(), organization_id));
CREATE POLICY "Users can manage own overrides" ON public.availability_overrides AS PERMISSIVE FOR ALL TO authenticated
  USING ((user_id = auth.uid()))
  WITH CHECK ((user_id = auth.uid()));
CREATE POLICY "Org admins can view own billing history" ON public.billing_history AS PERMISSIVE FOR SELECT TO public
  USING ((organization_id = get_user_organization(auth.uid())));
CREATE POLICY "Super admins can manage all billing history" ON public.billing_history AS PERMISSIVE FOR ALL TO public
  USING (is_super_admin(auth.uid()));
CREATE POLICY "Anyone can view active event types" ON public.booking_event_types AS PERMISSIVE FOR SELECT TO public
  USING ((is_active = true));
CREATE POLICY "Org members can view all event types" ON public.booking_event_types AS PERMISSIVE FOR SELECT TO authenticated
  USING (user_belongs_to_organization(auth.uid(), organization_id));
CREATE POLICY "Users can manage own event types" ON public.booking_event_types AS PERMISSIVE FOR ALL TO authenticated
  USING ((user_id = auth.uid()))
  WITH CHECK ((user_id = auth.uid()));
CREATE POLICY "Anyone can create booking requests" ON public.booking_requests AS PERMISSIVE FOR INSERT TO public
  WITH CHECK (true);
CREATE POLICY "Hosts can view and manage their bookings" ON public.booking_requests AS PERMISSIVE FOR ALL TO authenticated
  USING ((host_user_id = auth.uid()));
CREATE POLICY "Public can cancel or reschedule by token" ON public.booking_requests AS PERMISSIVE FOR UPDATE TO anon, authenticated
  USING (((confirmation_token IS NOT NULL) AND (confirmation_token <> ''::text)))
  WITH CHECK (((confirmation_token IS NOT NULL) AND (confirmation_token <> ''::text)));
CREATE POLICY "Admins gerenciam feriados" ON public.business_holidays AS PERMISSIVE FOR ALL TO public
  USING ((is_super_admin(auth.uid()) OR (user_belongs_to_organization(auth.uid(), organization_id) AND (has_role(auth.uid(), 'admin'::app_role) OR has_role(auth.uid(), 'manager'::app_role)))))
  WITH CHECK ((is_super_admin(auth.uid()) OR (user_belongs_to_organization(auth.uid(), organization_id) AND (has_role(auth.uid(), 'admin'::app_role) OR has_role(auth.uid(), 'manager'::app_role)))));
CREATE POLICY "Feriados visiveis por organizacao" ON public.business_holidays AS PERMISSIVE FOR SELECT TO public
  USING ((is_super_admin(auth.uid()) OR user_belongs_to_organization(auth.uid(), organization_id)));
CREATE POLICY "Admins gerenciam horarios" ON public.business_hours AS PERMISSIVE FOR ALL TO public
  USING ((is_super_admin(auth.uid()) OR (user_belongs_to_organization(auth.uid(), organization_id) AND (has_role(auth.uid(), 'admin'::app_role) OR has_role(auth.uid(), 'manager'::app_role)))))
  WITH CHECK ((is_super_admin(auth.uid()) OR (user_belongs_to_organization(auth.uid(), organization_id) AND (has_role(auth.uid(), 'admin'::app_role) OR has_role(auth.uid(), 'manager'::app_role)))));
CREATE POLICY "Horarios visiveis por organizacao" ON public.business_hours AS PERMISSIVE FOR SELECT TO public
  USING ((is_super_admin(auth.uid()) OR user_belongs_to_organization(auth.uid(), organization_id)));
CREATE POLICY "Admins and managers can manage cadence templates" ON public.cadence_templates AS PERMISSIVE FOR ALL TO authenticated
  USING (((EXISTS ( SELECT 1
   FROM products p
  WHERE ((p.id = cadence_templates.product_id) AND (p.organization_id = get_user_organization(auth.uid()))))) AND (has_role(auth.uid(), 'admin'::app_role) OR has_role(auth.uid(), 'manager'::app_role))));
CREATE POLICY "Users can view cadence templates" ON public.cadence_templates AS PERMISSIVE FOR SELECT TO authenticated
  USING ((EXISTS ( SELECT 1
   FROM products p
  WHERE ((p.id = cadence_templates.product_id) AND (p.organization_id = get_user_organization(auth.uid()))))));
CREATE POLICY "Org admins manage their cakto credentials" ON public.cakto_credentials AS PERMISSIVE FOR ALL TO public
  USING (((scope = 'organization'::text) AND (organization_id = get_user_organization(auth.uid())) AND (has_role(auth.uid(), 'admin'::app_role) OR has_role(auth.uid(), 'manager'::app_role))))
  WITH CHECK (((scope = 'organization'::text) AND (organization_id = get_user_organization(auth.uid())) AND (has_role(auth.uid(), 'admin'::app_role) OR has_role(auth.uid(), 'manager'::app_role))));
CREATE POLICY "Org admins view their cakto credentials" ON public.cakto_credentials AS PERMISSIVE FOR SELECT TO public
  USING (((scope = 'organization'::text) AND (organization_id = get_user_organization(auth.uid())) AND (has_role(auth.uid(), 'admin'::app_role) OR has_role(auth.uid(), 'manager'::app_role) OR is_super_admin(auth.uid()))));
CREATE POLICY "Super admins manage platform cakto credentials" ON public.cakto_credentials AS PERMISSIVE FOR ALL TO public
  USING (((scope = 'platform'::text) AND is_super_admin(auth.uid())))
  WITH CHECK (((scope = 'platform'::text) AND is_super_admin(auth.uid())));
CREATE POLICY "Org admins manage their cakto orders" ON public.cakto_orders AS PERMISSIVE FOR ALL TO public
  USING (((scope = 'organization'::text) AND (organization_id = get_user_organization(auth.uid())) AND (has_role(auth.uid(), 'admin'::app_role) OR has_role(auth.uid(), 'manager'::app_role))))
  WITH CHECK (((scope = 'organization'::text) AND (organization_id = get_user_organization(auth.uid())) AND (has_role(auth.uid(), 'admin'::app_role) OR has_role(auth.uid(), 'manager'::app_role))));
CREATE POLICY "Org members view their cakto orders" ON public.cakto_orders AS PERMISSIVE FOR SELECT TO public
  USING (((scope = 'organization'::text) AND (organization_id = get_user_organization(auth.uid())) AND (has_role(auth.uid(), 'admin'::app_role) OR has_role(auth.uid(), 'manager'::app_role) OR is_super_admin(auth.uid()))));
CREATE POLICY "Super admins manage platform cakto orders" ON public.cakto_orders AS PERMISSIVE FOR ALL TO public
  USING (((scope = 'platform'::text) AND is_super_admin(auth.uid())))
  WITH CHECK (((scope = 'platform'::text) AND is_super_admin(auth.uid())));
CREATE POLICY "Super admins view platform cakto orders" ON public.cakto_orders AS PERMISSIVE FOR SELECT TO public
  USING (((scope = 'platform'::text) AND is_super_admin(auth.uid())));
CREATE POLICY "Admin org pode editar config recuperação" ON public.cakto_recovery_config AS PERMISSIVE FOR ALL TO authenticated
  USING ((user_belongs_to_organization(auth.uid(), organization_id) AND (has_role(auth.uid(), 'admin'::app_role) OR is_super_admin(auth.uid()))))
  WITH CHECK ((user_belongs_to_organization(auth.uid(), organization_id) AND (has_role(auth.uid(), 'admin'::app_role) OR is_super_admin(auth.uid()))));
CREATE POLICY "Admin org pode ver config recuperação" ON public.cakto_recovery_config AS PERMISSIVE FOR SELECT TO authenticated
  USING ((user_belongs_to_organization(auth.uid(), organization_id) AND (has_role(auth.uid(), 'admin'::app_role) OR is_super_admin(auth.uid()))));
CREATE POLICY "Admin org pode ver histórico recuperação" ON public.cakto_recovery_dispatches AS PERMISSIVE FOR SELECT TO authenticated
  USING ((user_belongs_to_organization(auth.uid(), organization_id) AND (has_role(auth.uid(), 'admin'::app_role) OR is_super_admin(auth.uid()))));
CREATE POLICY "Service role insere disparos" ON public.cakto_recovery_dispatches AS PERMISSIVE FOR INSERT TO service_role
  WITH CHECK (true);
CREATE POLICY "Admins can delete all org events" ON public.calendar_events AS PERMISSIVE FOR DELETE TO public
  USING (((organization_id = get_user_organization(auth.uid())) AND has_role(auth.uid(), 'admin'::app_role)));
CREATE POLICY "Admins can update all org events" ON public.calendar_events AS PERMISSIVE FOR UPDATE TO public
  USING (((organization_id = get_user_organization(auth.uid())) AND has_role(auth.uid(), 'admin'::app_role)));
CREATE POLICY "Admins can view all org events" ON public.calendar_events AS PERMISSIVE FOR SELECT TO public
  USING (((organization_id = get_user_organization(auth.uid())) AND has_role(auth.uid(), 'admin'::app_role)));
CREATE POLICY "Managers can view all org events" ON public.calendar_events AS PERMISSIVE FOR SELECT TO public
  USING (((organization_id = get_user_organization(auth.uid())) AND has_role(auth.uid(), 'manager'::app_role)));
CREATE POLICY "Users can create own events" ON public.calendar_events AS PERMISSIVE FOR INSERT TO public
  WITH CHECK ((auth.uid() = user_id));
CREATE POLICY "Users can delete own events" ON public.calendar_events AS PERMISSIVE FOR DELETE TO public
  USING ((auth.uid() = user_id));
CREATE POLICY "Users can update own events" ON public.calendar_events AS PERMISSIVE FOR UPDATE TO public
  USING ((auth.uid() = user_id));
CREATE POLICY "Users can view own events" ON public.calendar_events AS PERMISSIVE FOR SELECT TO public
  USING ((auth.uid() = user_id));
CREATE POLICY "Admins can delete funnels" ON public.capture_funnels AS PERMISSIVE FOR DELETE TO authenticated
  USING ((((organization_id = get_user_organization(auth.uid())) AND has_role(auth.uid(), 'admin'::app_role)) OR is_super_admin(auth.uid())));
CREATE POLICY "Admins can insert funnels" ON public.capture_funnels AS PERMISSIVE FOR INSERT TO authenticated
  WITH CHECK ((((organization_id = get_user_organization(auth.uid())) AND has_role(auth.uid(), 'admin'::app_role)) OR is_super_admin(auth.uid())));
CREATE POLICY "Admins can update funnels" ON public.capture_funnels AS PERMISSIVE FOR UPDATE TO authenticated
  USING ((((organization_id = get_user_organization(auth.uid())) AND has_role(auth.uid(), 'admin'::app_role)) OR is_super_admin(auth.uid())));
CREATE POLICY "Public can view active funnels by slug" ON public.capture_funnels AS PERMISSIVE FOR SELECT TO anon
  USING ((status = 'active'::text));
CREATE POLICY "Users can view funnels of their organization" ON public.capture_funnels AS PERMISSIVE FOR SELECT TO authenticated
  USING (((organization_id = get_user_organization(auth.uid())) OR is_super_admin(auth.uid())));
CREATE POLICY "Admins can manage sync logs" ON public.catalog_sync_logs AS PERMISSIVE FOR ALL TO public
  USING (((user_belongs_to_organization(auth.uid(), organization_id) AND has_role(auth.uid(), 'admin'::app_role)) OR is_super_admin(auth.uid())))
  WITH CHECK (((user_belongs_to_organization(auth.uid(), organization_id) AND has_role(auth.uid(), 'admin'::app_role)) OR is_super_admin(auth.uid())));
CREATE POLICY "Members can view sync logs" ON public.catalog_sync_logs AS PERMISSIVE FOR SELECT TO public
  USING ((user_belongs_to_organization(auth.uid(), organization_id) OR is_super_admin(auth.uid())));
CREATE POLICY "Admins can manage flows" ON public.chat_flows AS PERMISSIVE FOR ALL TO public
  USING (((organization_id IN ( SELECT profiles.organization_id
   FROM profiles
  WHERE (profiles.id = auth.uid()))) AND (has_role(auth.uid(), 'admin'::app_role) OR has_role(auth.uid(), 'manager'::app_role))));
CREATE POLICY "Users can view flows from their organization" ON public.chat_flows AS PERMISSIVE FOR SELECT TO public
  USING ((organization_id IN ( SELECT profiles.organization_id
   FROM profiles
  WHERE (profiles.id = auth.uid()))));
CREATE POLICY "Admins and managers can manage commission rules" ON public.commission_rules AS PERMISSIVE FOR ALL TO public
  USING (((organization_id = get_user_organization(auth.uid())) AND (has_role(auth.uid(), 'admin'::app_role) OR has_role(auth.uid(), 'manager'::app_role))));
CREATE POLICY "Users can view commission rules of their org" ON public.commission_rules AS PERMISSIVE FOR SELECT TO public
  USING ((organization_id = get_user_organization(auth.uid())));
CREATE POLICY "Admins and managers can update commissions" ON public.commissions AS PERMISSIVE FOR UPDATE TO public
  USING (((organization_id = get_user_organization(auth.uid())) AND (has_role(auth.uid(), 'admin'::app_role) OR has_role(auth.uid(), 'manager'::app_role))));
CREATE POLICY "System can insert commissions" ON public.commissions AS PERMISSIVE FOR INSERT TO public
  WITH CHECK ((organization_id = get_user_organization(auth.uid())));
CREATE POLICY "Users can view their commissions" ON public.commissions AS PERMISSIVE FOR SELECT TO public
  USING (((organization_id = get_user_organization(auth.uid())) AND ((user_id = auth.uid()) OR has_role(auth.uid(), 'admin'::app_role) OR has_role(auth.uid(), 'manager'::app_role))));
CREATE POLICY "Users can create notes for conversations they have access to" ON public.conversation_notes AS PERMISSIVE FOR INSERT TO public
  WITH CHECK (((conversation_id IN ( SELECT wc.id
   FROM (webchat_conversations wc
     JOIN webchat_widgets ww ON ((wc.widget_id = ww.id)))
  WHERE (ww.organization_id IN ( SELECT profiles.organization_id
           FROM profiles
          WHERE (profiles.id = auth.uid()))))) AND (user_id = auth.uid())));
CREATE POLICY "Users can view notes for conversations they have access to" ON public.conversation_notes AS PERMISSIVE FOR SELECT TO public
  USING ((conversation_id IN ( SELECT wc.id
   FROM (webchat_conversations wc
     JOIN webchat_widgets ww ON ((wc.widget_id = ww.id)))
  WHERE (ww.organization_id IN ( SELECT profiles.organization_id
           FROM profiles
          WHERE (profiles.id = auth.uid()))))));
CREATE POLICY "Users can create transfers for conversations they have access t" ON public.conversation_transfers AS PERMISSIVE FOR INSERT TO public
  WITH CHECK (((conversation_id IN ( SELECT wc.id
   FROM (webchat_conversations wc
     JOIN webchat_widgets ww ON ((wc.widget_id = ww.id)))
  WHERE (ww.organization_id IN ( SELECT profiles.organization_id
           FROM profiles
          WHERE (profiles.id = auth.uid()))))) AND (created_by = auth.uid())));
CREATE POLICY "Users can view transfers for conversations they have access to" ON public.conversation_transfers AS PERMISSIVE FOR SELECT TO public
  USING ((conversation_id IN ( SELECT wc.id
   FROM (webchat_conversations wc
     JOIN webchat_widgets ww ON ((wc.widget_id = ww.id)))
  WHERE (ww.organization_id IN ( SELECT profiles.organization_id
           FROM profiles
          WHERE (profiles.id = auth.uid()))))));
CREATE POLICY "Admins/managers can delete custom fields" ON public.custom_fields AS PERMISSIVE FOR DELETE TO public
  USING (((organization_id = get_user_organization(auth.uid())) AND (has_role(auth.uid(), 'admin'::app_role) OR has_role(auth.uid(), 'manager'::app_role))));
CREATE POLICY "Admins/managers can insert custom fields" ON public.custom_fields AS PERMISSIVE FOR INSERT TO public
  WITH CHECK (((organization_id = get_user_organization(auth.uid())) AND (has_role(auth.uid(), 'admin'::app_role) OR has_role(auth.uid(), 'manager'::app_role))));
CREATE POLICY "Admins/managers can update custom fields" ON public.custom_fields AS PERMISSIVE FOR UPDATE TO public
  USING (((organization_id = get_user_organization(auth.uid())) AND (has_role(auth.uid(), 'admin'::app_role) OR has_role(auth.uid(), 'manager'::app_role))));
CREATE POLICY "Users can view custom fields of their org" ON public.custom_fields AS PERMISSIVE FOR SELECT TO public
  USING ((organization_id = get_user_organization(auth.uid())));
CREATE POLICY "Admins and managers can update deals" ON public.deals AS PERMISSIVE FOR UPDATE TO public
  USING (((organization_id = get_user_organization(auth.uid())) AND (has_role(auth.uid(), 'admin'::app_role) OR has_role(auth.uid(), 'manager'::app_role))));
CREATE POLICY "Users can insert deals" ON public.deals AS PERMISSIVE FOR INSERT TO public
  WITH CHECK ((organization_id = get_user_organization(auth.uid())));
CREATE POLICY "Users can view deals in their org" ON public.deals AS PERMISSIVE FOR SELECT TO public
  USING (((organization_id = get_user_organization(auth.uid())) AND ((seller_id = auth.uid()) OR has_role(auth.uid(), 'admin'::app_role) OR has_role(auth.uid(), 'manager'::app_role))));
CREATE POLICY "Admins can manage distribution config" ON public.distribution_config AS PERMISSIVE FOR ALL TO authenticated
  USING ((user_belongs_to_organization(auth.uid(), organization_id) AND (has_role(auth.uid(), 'admin'::app_role) OR has_role(auth.uid(), 'manager'::app_role))));
CREATE POLICY "Users can view distribution config in org" ON public.distribution_config AS PERMISSIVE FOR SELECT TO authenticated
  USING (user_belongs_to_organization(auth.uid(), organization_id));
CREATE POLICY "Service role can insert send log" ON public.email_send_log AS PERMISSIVE FOR INSERT TO public
  WITH CHECK ((auth.role() = 'service_role'::text));
CREATE POLICY "Service role can read send log" ON public.email_send_log AS PERMISSIVE FOR SELECT TO public
  USING ((auth.role() = 'service_role'::text));
CREATE POLICY "Service role can update send log" ON public.email_send_log AS PERMISSIVE FOR UPDATE TO public
  USING ((auth.role() = 'service_role'::text))
  WITH CHECK ((auth.role() = 'service_role'::text));
CREATE POLICY "Service role can manage send state" ON public.email_send_state AS PERMISSIVE FOR ALL TO public
  USING ((auth.role() = 'service_role'::text))
  WITH CHECK ((auth.role() = 'service_role'::text));
CREATE POLICY "Admins can manage email templates" ON public.email_templates AS PERMISSIVE FOR ALL TO authenticated
  USING ((user_belongs_to_organization(auth.uid(), organization_id) AND has_role(auth.uid(), 'admin'::app_role)))
  WITH CHECK ((user_belongs_to_organization(auth.uid(), organization_id) AND has_role(auth.uid(), 'admin'::app_role)));
CREATE POLICY "Users can view their org email templates" ON public.email_templates AS PERMISSIVE FOR SELECT TO public
  USING (user_belongs_to_organization(organization_id, auth.uid()));
CREATE POLICY "Service role can insert tokens" ON public.email_unsubscribe_tokens AS PERMISSIVE FOR INSERT TO public
  WITH CHECK ((auth.role() = 'service_role'::text));
CREATE POLICY "Service role can mark tokens as used" ON public.email_unsubscribe_tokens AS PERMISSIVE FOR UPDATE TO public
  USING ((auth.role() = 'service_role'::text))
  WITH CHECK ((auth.role() = 'service_role'::text));
CREATE POLICY "Service role can read tokens" ON public.email_unsubscribe_tokens AS PERMISSIVE FOR SELECT TO public
  USING ((auth.role() = 'service_role'::text));
CREATE POLICY "Admins and managers can update evolution instances" ON public.evolution_instances AS PERMISSIVE FOR UPDATE TO authenticated
  USING ((is_super_admin(auth.uid()) OR (user_belongs_to_organization(auth.uid(), organization_id) AND (has_role(auth.uid(), 'admin'::app_role) OR has_role(auth.uid(), 'manager'::app_role)))));
CREATE POLICY "Admins and managers can view evolution instances" ON public.evolution_instances AS PERMISSIVE FOR SELECT TO authenticated
  USING ((is_super_admin(auth.uid()) OR (user_belongs_to_organization(auth.uid(), organization_id) AND (has_role(auth.uid(), 'admin'::app_role) OR has_role(auth.uid(), 'manager'::app_role)))));
CREATE POLICY "Only super admin can delete evolution instances" ON public.evolution_instances AS PERMISSIVE FOR DELETE TO public
  USING (is_super_admin(auth.uid()));
CREATE POLICY "Only super admin can insert evolution instances" ON public.evolution_instances AS PERMISSIVE FOR INSERT TO public
  WITH CHECK (is_super_admin(auth.uid()));
CREATE POLICY "Admins can delete integrations" ON public.facebook_lead_integrations AS PERMISSIVE FOR DELETE TO public
  USING (((organization_id = get_user_organization(auth.uid())) AND (has_role(auth.uid(), 'admin'::app_role) OR is_super_admin(auth.uid()))));
CREATE POLICY "Admins can insert integrations" ON public.facebook_lead_integrations AS PERMISSIVE FOR INSERT TO public
  WITH CHECK (((organization_id = get_user_organization(auth.uid())) AND (has_role(auth.uid(), 'admin'::app_role) OR is_super_admin(auth.uid()))));
CREATE POLICY "Admins can update integrations" ON public.facebook_lead_integrations AS PERMISSIVE FOR UPDATE TO public
  USING (((organization_id = get_user_organization(auth.uid())) AND (has_role(auth.uid(), 'admin'::app_role) OR is_super_admin(auth.uid()))));
CREATE POLICY "Admins/managers view org integrations" ON public.facebook_lead_integrations AS PERMISSIVE FOR SELECT TO public
  USING (((organization_id = get_user_organization(auth.uid())) AND (has_role(auth.uid(), 'admin'::app_role) OR has_role(auth.uid(), 'manager'::app_role) OR is_super_admin(auth.uid()))));
CREATE POLICY "Users can view their org logs" ON public.facebook_lead_logs AS PERMISSIVE FOR SELECT TO public
  USING ((EXISTS ( SELECT 1
   FROM facebook_lead_integrations fi
  WHERE ((fi.id = facebook_lead_logs.integration_id) AND ((fi.organization_id = get_user_organization(auth.uid())) OR is_super_admin(auth.uid()))))));
CREATE POLICY "Anyone can view blocks of active forms" ON public.form_blocks AS PERMISSIVE FOR SELECT TO public
  USING ((form_id IN ( SELECT forms.id
   FROM forms
  WHERE (forms.status = 'active'::text))));
CREATE POLICY "Users can delete blocks in their org forms" ON public.form_blocks AS PERMISSIVE FOR DELETE TO public
  USING ((form_id IN ( SELECT f.id
   FROM (forms f
     JOIN profiles p ON ((p.organization_id = f.organization_id)))
  WHERE (p.id = auth.uid()))));
CREATE POLICY "Users can insert blocks in their org forms" ON public.form_blocks AS PERMISSIVE FOR INSERT TO public
  WITH CHECK ((form_id IN ( SELECT f.id
   FROM (forms f
     JOIN profiles p ON ((p.organization_id = f.organization_id)))
  WHERE (p.id = auth.uid()))));
CREATE POLICY "Users can update blocks in their org forms" ON public.form_blocks AS PERMISSIVE FOR UPDATE TO public
  USING ((form_id IN ( SELECT f.id
   FROM (forms f
     JOIN profiles p ON ((p.organization_id = f.organization_id)))
  WHERE (p.id = auth.uid()))));
CREATE POLICY "Users can view blocks from their org forms" ON public.form_blocks AS PERMISSIVE FOR SELECT TO public
  USING ((form_id IN ( SELECT f.id
   FROM (forms f
     JOIN profiles p ON ((p.organization_id = f.organization_id)))
  WHERE (p.id = auth.uid()))));
CREATE POLICY "Anyone can submit to active forms" ON public.form_submissions AS PERMISSIVE FOR INSERT TO public
  WITH CHECK ((form_id IN ( SELECT forms.id
   FROM forms
  WHERE (forms.status = 'active'::text))));
CREATE POLICY "Users can view submissions from their org" ON public.form_submissions AS PERMISSIVE FOR SELECT TO public
  USING ((form_id IN ( SELECT f.id
   FROM (forms f
     JOIN profiles p ON ((p.organization_id = f.organization_id)))
  WHERE (p.id = auth.uid()))));
CREATE POLICY "Users can delete templates in their org" ON public.form_templates AS PERMISSIVE FOR DELETE TO public
  USING ((organization_id IN ( SELECT profiles.organization_id
   FROM profiles
  WHERE (profiles.id = auth.uid()))));
CREATE POLICY "Users can insert templates in their org" ON public.form_templates AS PERMISSIVE FOR INSERT TO public
  WITH CHECK ((organization_id IN ( SELECT profiles.organization_id
   FROM profiles
  WHERE (profiles.id = auth.uid()))));
CREATE POLICY "Users can update templates in their org" ON public.form_templates AS PERMISSIVE FOR UPDATE TO public
  USING ((organization_id IN ( SELECT profiles.organization_id
   FROM profiles
  WHERE (profiles.id = auth.uid()))));
CREATE POLICY "Users can view public and org templates" ON public.form_templates AS PERMISSIVE FOR SELECT TO public
  USING (((is_public = true) OR (is_system = true) OR (organization_id IN ( SELECT profiles.organization_id
   FROM profiles
  WHERE (profiles.id = auth.uid())))));
CREATE POLICY "Anyone can view active forms by slug" ON public.forms AS PERMISSIVE FOR SELECT TO public
  USING ((status = 'active'::text));
CREATE POLICY "Users can delete forms in their organization" ON public.forms AS PERMISSIVE FOR DELETE TO public
  USING ((organization_id IN ( SELECT profiles.organization_id
   FROM profiles
  WHERE (profiles.id = auth.uid()))));
CREATE POLICY "Users can insert forms in their organization" ON public.forms AS PERMISSIVE FOR INSERT TO public
  WITH CHECK ((organization_id IN ( SELECT profiles.organization_id
   FROM profiles
  WHERE (profiles.id = auth.uid()))));
CREATE POLICY "Users can update forms in their organization" ON public.forms AS PERMISSIVE FOR UPDATE TO public
  USING ((organization_id IN ( SELECT profiles.organization_id
   FROM profiles
  WHERE (profiles.id = auth.uid()))));
CREATE POLICY "Users can view forms from their organization" ON public.forms AS PERMISSIVE FOR SELECT TO public
  USING ((organization_id IN ( SELECT profiles.organization_id
   FROM profiles
  WHERE (profiles.id = auth.uid()))));
CREATE POLICY "Anon can insert analytics" ON public.funnel_analytics AS PERMISSIVE FOR INSERT TO anon
  WITH CHECK (true);
CREATE POLICY "Anon can update analytics" ON public.funnel_analytics AS PERMISSIVE FOR UPDATE TO anon
  USING (true);
CREATE POLICY "System can manage analytics" ON public.funnel_analytics AS PERMISSIVE FOR ALL TO authenticated
  USING ((EXISTS ( SELECT 1
   FROM capture_funnels cf
  WHERE ((cf.id = funnel_analytics.funnel_id) AND ((cf.organization_id = get_user_organization(auth.uid())) OR is_super_admin(auth.uid()))))));
CREATE POLICY "Users can view analytics of their funnels" ON public.funnel_analytics AS PERMISSIVE FOR SELECT TO authenticated
  USING ((EXISTS ( SELECT 1
   FROM capture_funnels cf
  WHERE ((cf.id = funnel_analytics.funnel_id) AND ((cf.organization_id = get_user_organization(auth.uid())) OR is_super_admin(auth.uid()))))));
CREATE POLICY "Org admins can view webhook logs" ON public.funnel_webhook_logs AS PERMISSIVE FOR SELECT TO public
  USING ((is_super_admin(auth.uid()) OR user_belongs_to_organization(auth.uid(), organization_id)));
CREATE POLICY "Service role can insert webhook logs" ON public.funnel_webhook_logs AS PERMISSIVE FOR INSERT TO public
  WITH CHECK (true);
CREATE POLICY "Users can manage own connection" ON public.google_calendar_connections AS PERMISSIVE FOR ALL TO public
  USING ((auth.uid() = user_id));
CREATE POLICY "Users create their own feedback" ON public.help_article_feedback AS PERMISSIVE FOR INSERT TO authenticated
  WITH CHECK ((user_id = auth.uid()));
CREATE POLICY "Users delete their own feedback" ON public.help_article_feedback AS PERMISSIVE FOR DELETE TO authenticated
  USING ((user_id = auth.uid()));
CREATE POLICY "Users update their own feedback" ON public.help_article_feedback AS PERMISSIVE FOR UPDATE TO authenticated
  USING ((user_id = auth.uid()));
CREATE POLICY "Users view all feedback" ON public.help_article_feedback AS PERMISSIVE FOR SELECT TO authenticated
  USING (true);
CREATE POLICY "Anyone authenticated can view published help articles" ON public.help_articles AS PERMISSIVE FOR SELECT TO authenticated
  USING (((is_published = true) OR is_super_admin(auth.uid())));
CREATE POLICY "Super admin manages help articles" ON public.help_articles AS PERMISSIVE FOR ALL TO authenticated
  USING (is_super_admin(auth.uid()))
  WITH CHECK (is_super_admin(auth.uid()));
CREATE POLICY "Anyone authenticated can view active help categories" ON public.help_categories AS PERMISSIVE FOR SELECT TO authenticated
  USING (((is_active = true) OR is_super_admin(auth.uid())));
CREATE POLICY "Super admin manages help categories" ON public.help_categories AS PERMISSIVE FOR ALL TO authenticated
  USING (is_super_admin(auth.uid()))
  WITH CHECK (is_super_admin(auth.uid()));
CREATE POLICY "Admins manage hotmart credentials of their org" ON public.hotmart_credentials AS PERMISSIVE FOR ALL TO authenticated
  USING (((organization_id = get_user_organization(auth.uid())) AND has_role(auth.uid(), 'admin'::app_role)))
  WITH CHECK (((organization_id = get_user_organization(auth.uid())) AND has_role(auth.uid(), 'admin'::app_role)));
CREATE POLICY "Super admins manage all hotmart credentials" ON public.hotmart_credentials AS PERMISSIVE FOR ALL TO authenticated
  USING (is_super_admin(auth.uid()))
  WITH CHECK (is_super_admin(auth.uid()));
CREATE POLICY "Admins manage hotmart orders" ON public.hotmart_orders AS PERMISSIVE FOR ALL TO authenticated
  USING (((organization_id = get_user_organization(auth.uid())) AND has_role(auth.uid(), 'admin'::app_role)))
  WITH CHECK (((organization_id = get_user_organization(auth.uid())) AND has_role(auth.uid(), 'admin'::app_role)));
CREATE POLICY "Org members view hotmart orders" ON public.hotmart_orders AS PERMISSIVE FOR SELECT TO authenticated
  USING ((organization_id = get_user_organization(auth.uid())));
CREATE POLICY "Super admins manage all hotmart orders" ON public.hotmart_orders AS PERMISSIVE FOR ALL TO authenticated
  USING (is_super_admin(auth.uid()))
  WITH CHECK (is_super_admin(auth.uid()));
CREATE POLICY "Admins manage hotmart product mapping" ON public.hotmart_product_mapping AS PERMISSIVE FOR ALL TO authenticated
  USING (((organization_id = get_user_organization(auth.uid())) AND has_role(auth.uid(), 'admin'::app_role)))
  WITH CHECK (((organization_id = get_user_organization(auth.uid())) AND has_role(auth.uid(), 'admin'::app_role)));
CREATE POLICY "Org members view hotmart product mapping" ON public.hotmart_product_mapping AS PERMISSIVE FOR SELECT TO authenticated
  USING ((organization_id = get_user_organization(auth.uid())));
CREATE POLICY "Super admins manage all hotmart product mapping" ON public.hotmart_product_mapping AS PERMISSIVE FOR ALL TO authenticated
  USING (is_super_admin(auth.uid()))
  WITH CHECK (is_super_admin(auth.uid()));
CREATE POLICY "Admins can manage integration settings" ON public.integration_settings AS PERMISSIVE FOR ALL TO public
  USING ((user_belongs_to_organization(auth.uid(), organization_id) AND has_role(auth.uid(), 'admin'::app_role)))
  WITH CHECK ((user_belongs_to_organization(auth.uid(), organization_id) AND has_role(auth.uid(), 'admin'::app_role)));
CREATE POLICY "Users can view their org integration settings" ON public.integration_settings AS PERMISSIVE FOR SELECT TO public
  USING (user_belongs_to_organization(auth.uid(), organization_id));
CREATE POLICY "Users can insert interactions" ON public.interactions AS PERMISSIVE FOR INSERT TO authenticated
  WITH CHECK ((user_id = auth.uid()));
CREATE POLICY "Users can view interactions" ON public.interactions AS PERMISSIVE FOR SELECT TO authenticated
  USING ((EXISTS ( SELECT 1
   FROM leads l
  WHERE ((l.id = interactions.lead_id) AND (l.organization_id = get_user_organization(auth.uid())) AND ((l.assigned_to = auth.uid()) OR has_role(auth.uid(), 'admin'::app_role) OR has_role(auth.uid(), 'manager'::app_role))))));
CREATE POLICY "Users can insert notes" ON public.lead_notes AS PERMISSIVE FOR INSERT TO public
  WITH CHECK ((author_id = auth.uid()));
CREATE POLICY "Users can view notes from same org" ON public.lead_notes AS PERMISSIVE FOR SELECT TO public
  USING ((EXISTS ( SELECT 1
   FROM (leads l
     JOIN profiles p ON ((p.organization_id = l.organization_id)))
  WHERE ((l.id = lead_notes.lead_id) AND (p.id = auth.uid())))));
CREATE POLICY "Admins can view all queue in org" ON public.lead_queue AS PERMISSIVE FOR SELECT TO authenticated
  USING ((user_belongs_to_organization(auth.uid(), organization_id) AND (has_role(auth.uid(), 'admin'::app_role) OR has_role(auth.uid(), 'manager'::app_role) OR (squad_id IN ( SELECT squad_members.squad_id
   FROM squad_members
  WHERE (squad_members.user_id = auth.uid()))))));
CREATE POLICY "Service role can manage queue" ON public.lead_queue AS PERMISSIVE FOR ALL TO authenticated
  USING (has_role(auth.uid(), 'admin'::app_role));
CREATE POLICY "Squad members can view their squad queue" ON public.lead_queue AS PERMISSIVE FOR SELECT TO public
  USING ((squad_id IN ( SELECT squad_members.squad_id
   FROM squad_members
  WHERE (squad_members.user_id = auth.uid()))));
CREATE POLICY "Org members can insert lead memory" ON public.lead_semantic_memory AS PERMISSIVE FOR INSERT TO authenticated
  WITH CHECK (user_belongs_to_organization(auth.uid(), organization_id));
CREATE POLICY "Org members can read own lead memory" ON public.lead_semantic_memory AS PERMISSIVE FOR SELECT TO authenticated
  USING (user_belongs_to_organization(auth.uid(), organization_id));
CREATE POLICY "Service role full access on lead memory" ON public.lead_semantic_memory AS PERMISSIVE FOR ALL TO service_role
  USING (true)
  WITH CHECK (true);
CREATE POLICY "Users can insert lead history" ON public.lead_stage_history AS PERMISSIVE FOR INSERT TO authenticated
  WITH CHECK ((EXISTS ( SELECT 1
   FROM leads l
  WHERE ((l.id = lead_stage_history.lead_id) AND (l.organization_id = get_user_organization(auth.uid())) AND ((l.assigned_to = auth.uid()) OR has_role(auth.uid(), 'admin'::app_role) OR has_role(auth.uid(), 'manager'::app_role) OR ((l.squad_id IS NOT NULL) AND (l.squad_id IN ( SELECT squad_members.squad_id
           FROM squad_members
          WHERE (squad_members.user_id = auth.uid())))))))));
CREATE POLICY "Users can view lead history" ON public.lead_stage_history AS PERMISSIVE FOR SELECT TO authenticated
  USING ((EXISTS ( SELECT 1
   FROM leads l
  WHERE ((l.id = lead_stage_history.lead_id) AND (l.organization_id = get_user_organization(auth.uid())) AND ((l.assigned_to = auth.uid()) OR has_role(auth.uid(), 'admin'::app_role) OR has_role(auth.uid(), 'manager'::app_role))))));
CREATE POLICY "Atribuicoes visiveis por organizacao" ON public.lead_tag_assignments AS PERMISSIVE FOR SELECT TO public
  USING ((is_super_admin(auth.uid()) OR (EXISTS ( SELECT 1
   FROM leads l
  WHERE ((l.id = lead_tag_assignments.lead_id) AND user_belongs_to_organization(auth.uid(), l.organization_id))))));
CREATE POLICY "Membros da organizacao podem atribuir tags" ON public.lead_tag_assignments AS PERMISSIVE FOR ALL TO public
  USING ((is_super_admin(auth.uid()) OR (EXISTS ( SELECT 1
   FROM leads l
  WHERE ((l.id = lead_tag_assignments.lead_id) AND user_belongs_to_organization(auth.uid(), l.organization_id))))))
  WITH CHECK ((is_super_admin(auth.uid()) OR (EXISTS ( SELECT 1
   FROM leads l
  WHERE ((l.id = lead_tag_assignments.lead_id) AND user_belongs_to_organization(auth.uid(), l.organization_id))))));
CREATE POLICY "Admins gerenciam tags" ON public.lead_tags AS PERMISSIVE FOR ALL TO public
  USING ((is_super_admin(auth.uid()) OR (user_belongs_to_organization(auth.uid(), organization_id) AND (has_role(auth.uid(), 'admin'::app_role) OR has_role(auth.uid(), 'manager'::app_role)))))
  WITH CHECK ((is_super_admin(auth.uid()) OR (user_belongs_to_organization(auth.uid(), organization_id) AND (has_role(auth.uid(), 'admin'::app_role) OR has_role(auth.uid(), 'manager'::app_role)))));
CREATE POLICY "Tags visiveis para a organizacao" ON public.lead_tags AS PERMISSIVE FOR SELECT TO public
  USING ((is_super_admin(auth.uid()) OR user_belongs_to_organization(auth.uid(), organization_id)));
CREATE POLICY "Users can create transfer history" ON public.lead_transfer_history AS PERMISSIVE FOR INSERT TO public
  WITH CHECK ((EXISTS ( SELECT 1
   FROM (leads l
     JOIN profiles p ON ((p.organization_id = l.organization_id)))
  WHERE ((l.id = lead_transfer_history.lead_id) AND (p.id = auth.uid())))));
CREATE POLICY "Users can view transfer history for leads in their org" ON public.lead_transfer_history AS PERMISSIVE FOR SELECT TO public
  USING ((EXISTS ( SELECT 1
   FROM (leads l
     JOIN profiles p ON ((p.organization_id = l.organization_id)))
  WHERE ((l.id = lead_transfer_history.lead_id) AND (p.id = auth.uid())))));
CREATE POLICY "Admins and managers can delete leads in their org" ON public.leads AS PERMISSIVE FOR DELETE TO public
  USING (((organization_id = get_user_organization(auth.uid())) AND (has_role(auth.uid(), 'admin'::app_role) OR has_role(auth.uid(), 'manager'::app_role))));
CREATE POLICY "Squad members can view squad leads" ON public.leads AS PERMISSIVE FOR SELECT TO authenticated
  USING (((organization_id = get_user_organization(auth.uid())) AND (squad_id IN ( SELECT squad_members.squad_id
   FROM squad_members
  WHERE (squad_members.user_id = auth.uid())))));
CREATE POLICY "Users can insert leads in their org" ON public.leads AS PERMISSIVE FOR INSERT TO authenticated
  WITH CHECK ((organization_id = get_user_organization(auth.uid())));
CREATE POLICY "Users can update leads in their org" ON public.leads AS PERMISSIVE FOR UPDATE TO authenticated
  USING (((organization_id = get_user_organization(auth.uid())) AND (has_role(auth.uid(), 'admin'::app_role) OR has_role(auth.uid(), 'manager'::app_role) OR (assigned_to = auth.uid()) OR ((squad_id IS NOT NULL) AND (squad_id IN ( SELECT squad_members.squad_id
   FROM squad_members
  WHERE (squad_members.user_id = auth.uid())))))));
CREATE POLICY "Users can view leads" ON public.leads AS PERMISSIVE FOR SELECT TO authenticated
  USING (((organization_id = get_user_organization(auth.uid())) AND ((assigned_to = auth.uid()) OR has_role(auth.uid(), 'admin'::app_role) OR has_role(auth.uid(), 'manager'::app_role))));
CREATE POLICY "Admins can manage campaigns" ON public.mass_email_campaigns AS PERMISSIVE FOR ALL TO public
  USING ((user_belongs_to_organization(organization_id, auth.uid()) AND (has_role(auth.uid(), 'admin'::app_role) OR has_role(auth.uid(), 'manager'::app_role))));
CREATE POLICY "Users can view their org campaigns" ON public.mass_email_campaigns AS PERMISSIVE FOR SELECT TO public
  USING (user_belongs_to_organization(organization_id, auth.uid()));
CREATE POLICY "Admins can manage recipients" ON public.mass_email_recipients AS PERMISSIVE FOR ALL TO public
  USING ((EXISTS ( SELECT 1
   FROM mass_email_campaigns c
  WHERE ((c.id = mass_email_recipients.campaign_id) AND user_belongs_to_organization(c.organization_id, auth.uid()) AND (has_role(auth.uid(), 'admin'::app_role) OR has_role(auth.uid(), 'manager'::app_role))))));
CREATE POLICY "Users can view their org recipients" ON public.mass_email_recipients AS PERMISSIVE FOR SELECT TO public
  USING ((EXISTS ( SELECT 1
   FROM mass_email_campaigns c
  WHERE ((c.id = mass_email_recipients.campaign_id) AND user_belongs_to_organization(c.organization_id, auth.uid())))));
CREATE POLICY "Admins and managers can manage materials" ON public.materials AS PERMISSIVE FOR ALL TO authenticated
  USING (((organization_id = get_user_organization(auth.uid())) AND (has_role(auth.uid(), 'admin'::app_role) OR has_role(auth.uid(), 'manager'::app_role))));
CREATE POLICY "Users can view materials" ON public.materials AS PERMISSIVE FOR SELECT TO authenticated
  USING (((organization_id = get_user_organization(auth.uid())) OR (EXISTS ( SELECT 1
   FROM products p
  WHERE ((p.id = materials.product_id) AND (p.organization_id = get_user_organization(auth.uid())))))));
CREATE POLICY "Agents can delete their own reactions" ON public.message_reactions AS PERMISSIVE FOR DELETE TO public
  USING (((reactor_type = 'agent'::text) AND (user_id = auth.uid())));
CREATE POLICY "Agents can insert their own reactions" ON public.message_reactions AS PERMISSIVE FOR INSERT TO public
  WITH CHECK (((reactor_type = 'agent'::text) AND (user_id = auth.uid()) AND (EXISTS ( SELECT 1
   FROM (webchat_conversations c
     JOIN profiles p ON ((p.organization_id = c.organization_id)))
  WHERE ((c.id = message_reactions.conversation_id) AND (p.id = auth.uid()))))));
CREATE POLICY "Org members can view reactions" ON public.message_reactions AS PERMISSIVE FOR SELECT TO public
  USING ((EXISTS ( SELECT 1
   FROM (webchat_conversations c
     JOIN profiles p ON ((p.organization_id = c.organization_id)))
  WHERE ((c.id = message_reactions.conversation_id) AND (p.id = auth.uid())))));
CREATE POLICY "System can insert notification logs" ON public.notification_logs AS PERMISSIVE FOR INSERT TO public
  WITH CHECK ((organization_id = get_user_organization(auth.uid())));
CREATE POLICY "Users can view their notification logs" ON public.notification_logs AS PERMISSIVE FOR SELECT TO public
  USING ((organization_id = get_user_organization(auth.uid())));
CREATE POLICY "Authenticated users can insert notifications" ON public.notifications AS PERMISSIVE FOR INSERT TO authenticated
  WITH CHECK ((user_id IS NOT NULL));
CREATE POLICY "Users can delete their own notifications" ON public.notifications AS PERMISSIVE FOR DELETE TO public
  USING ((user_id = auth.uid()));
CREATE POLICY "Users can update their notifications" ON public.notifications AS PERMISSIVE FOR UPDATE TO authenticated
  USING ((user_id = auth.uid()));
CREATE POLICY "Users can view their notifications" ON public.notifications AS PERMISSIVE FOR SELECT TO authenticated
  USING ((user_id = auth.uid()));
CREATE POLICY "Admins and managers can manage objections" ON public.objections AS PERMISSIVE FOR ALL TO authenticated
  USING (((organization_id = get_user_organization(auth.uid())) AND (has_role(auth.uid(), 'admin'::app_role) OR has_role(auth.uid(), 'manager'::app_role))));
CREATE POLICY "Users can view objections" ON public.objections AS PERMISSIVE FOR SELECT TO authenticated
  USING (((organization_id = get_user_organization(auth.uid())) OR (EXISTS ( SELECT 1
   FROM products p
  WHERE ((p.id = objections.product_id) AND (p.organization_id = get_user_organization(auth.uid())))))));
CREATE POLICY "org members can view orchestration logs" ON public.orchestration_logs AS PERMISSIVE FOR SELECT TO authenticated
  USING (user_belongs_to_organization(auth.uid(), organization_id));
CREATE POLICY "Org admins can delete AI credentials" ON public.org_ai_credentials AS PERMISSIVE FOR DELETE TO authenticated
  USING (((organization_id = get_user_organization(auth.uid())) AND (has_role(auth.uid(), 'admin'::app_role) OR has_role(auth.uid(), 'super_admin'::app_role))));
CREATE POLICY "Org admins can insert AI credentials" ON public.org_ai_credentials AS PERMISSIVE FOR INSERT TO authenticated
  WITH CHECK (((organization_id = get_user_organization(auth.uid())) AND (has_role(auth.uid(), 'admin'::app_role) OR has_role(auth.uid(), 'super_admin'::app_role))));
CREATE POLICY "Org admins can update AI credentials" ON public.org_ai_credentials AS PERMISSIVE FOR UPDATE TO authenticated
  USING (((organization_id = get_user_organization(auth.uid())) AND (has_role(auth.uid(), 'admin'::app_role) OR has_role(auth.uid(), 'super_admin'::app_role))));
CREATE POLICY "Org admins can view their AI credentials status" ON public.org_ai_credentials AS PERMISSIVE FOR SELECT TO authenticated
  USING (((organization_id = get_user_organization(auth.uid())) AND (has_role(auth.uid(), 'admin'::app_role) OR has_role(auth.uid(), 'super_admin'::app_role))));
CREATE POLICY "Org admins can delete AI routing" ON public.org_ai_routing AS PERMISSIVE FOR DELETE TO authenticated
  USING (((organization_id = get_user_organization(auth.uid())) AND (has_role(auth.uid(), 'admin'::app_role) OR has_role(auth.uid(), 'super_admin'::app_role))));
CREATE POLICY "Org admins can insert AI routing" ON public.org_ai_routing AS PERMISSIVE FOR INSERT TO authenticated
  WITH CHECK (((organization_id = get_user_organization(auth.uid())) AND (has_role(auth.uid(), 'admin'::app_role) OR has_role(auth.uid(), 'super_admin'::app_role))));
CREATE POLICY "Org admins can update AI routing" ON public.org_ai_routing AS PERMISSIVE FOR UPDATE TO authenticated
  USING (((organization_id = get_user_organization(auth.uid())) AND (has_role(auth.uid(), 'admin'::app_role) OR has_role(auth.uid(), 'super_admin'::app_role))));
CREATE POLICY "Org members can view AI routing" ON public.org_ai_routing AS PERMISSIVE FOR SELECT TO authenticated
  USING ((organization_id = get_user_organization(auth.uid())));
CREATE POLICY "org admins can delete orchestrator config" ON public.organization_orchestrator_config AS PERMISSIVE FOR DELETE TO authenticated
  USING ((user_belongs_to_organization(auth.uid(), organization_id) AND (has_role(auth.uid(), 'admin'::app_role) OR is_super_admin(auth.uid()))));
CREATE POLICY "org admins can insert orchestrator config" ON public.organization_orchestrator_config AS PERMISSIVE FOR INSERT TO authenticated
  WITH CHECK ((user_belongs_to_organization(auth.uid(), organization_id) AND (has_role(auth.uid(), 'admin'::app_role) OR is_super_admin(auth.uid()))));
CREATE POLICY "org admins can update orchestrator config" ON public.organization_orchestrator_config AS PERMISSIVE FOR UPDATE TO authenticated
  USING ((user_belongs_to_organization(auth.uid(), organization_id) AND (has_role(auth.uid(), 'admin'::app_role) OR is_super_admin(auth.uid()))));
CREATE POLICY "org members can view orchestrator config" ON public.organization_orchestrator_config AS PERMISSIVE FOR SELECT TO authenticated
  USING (user_belongs_to_organization(auth.uid(), organization_id));
CREATE POLICY "Admins can update their organization" ON public.organizations AS PERMISSIVE FOR UPDATE TO authenticated
  USING (((id = get_user_organization(auth.uid())) AND has_role(auth.uid(), 'admin'::app_role)));
CREATE POLICY "Super admins can manage all organizations" ON public.organizations AS PERMISSIVE FOR ALL TO public
  USING (is_super_admin(auth.uid()))
  WITH CHECK (is_super_admin(auth.uid()));
CREATE POLICY "Users can view their organization" ON public.organizations AS PERMISSIVE FOR SELECT TO authenticated
  USING ((id = get_user_organization(auth.uid())));
CREATE POLICY "Org members can create payment links" ON public.payment_links AS PERMISSIVE FOR INSERT TO authenticated
  WITH CHECK (((organization_id = get_user_organization(auth.uid())) AND (created_by = auth.uid())));
CREATE POLICY "Org members can delete payment links" ON public.payment_links AS PERMISSIVE FOR DELETE TO authenticated
  USING ((organization_id = get_user_organization(auth.uid())));
CREATE POLICY "Org members can update payment links" ON public.payment_links AS PERMISSIVE FOR UPDATE TO authenticated
  USING ((organization_id = get_user_organization(auth.uid())));
CREATE POLICY "Org members can view payment links" ON public.payment_links AS PERMISSIVE FOR SELECT TO authenticated
  USING ((organization_id = get_user_organization(auth.uid())));
CREATE POLICY "Admins and managers can manage stages" ON public.pipeline_stages AS PERMISSIVE FOR ALL TO authenticated
  USING (((EXISTS ( SELECT 1
   FROM products p
  WHERE ((p.id = pipeline_stages.product_id) AND (p.organization_id = get_user_organization(auth.uid()))))) AND (has_role(auth.uid(), 'admin'::app_role) OR has_role(auth.uid(), 'manager'::app_role))));
CREATE POLICY "Users can view stages of their org products" ON public.pipeline_stages AS PERMISSIVE FOR SELECT TO authenticated
  USING ((EXISTS ( SELECT 1
   FROM products p
  WHERE ((p.id = pipeline_stages.product_id) AND (p.organization_id = get_user_organization(auth.uid()))))));
CREATE POLICY "Super admins can manage audit logs" ON public.platform_audit_logs AS PERMISSIVE FOR ALL TO public
  USING (is_super_admin(auth.uid()));
CREATE POLICY "Super admins can manage email settings" ON public.platform_email_settings AS PERMISSIVE FOR ALL TO public
  USING (is_super_admin(auth.uid()));
CREATE POLICY "Authenticated can view active platform templates" ON public.platform_email_templates AS PERMISSIVE FOR SELECT TO authenticated
  USING ((is_active = true));
CREATE POLICY "Super admins manage platform email templates" ON public.platform_email_templates AS PERMISSIVE FOR ALL TO authenticated
  USING (has_role(auth.uid(), 'super_admin'::app_role))
  WITH CHECK (has_role(auth.uid(), 'super_admin'::app_role));
CREATE POLICY "Anyone authenticated can view active plans" ON public.platform_plans AS PERMISSIVE FOR SELECT TO authenticated
  USING (true);
CREATE POLICY "Super admins can delete plans" ON public.platform_plans AS PERMISSIVE FOR DELETE TO authenticated
  USING (is_super_admin(auth.uid()));
CREATE POLICY "Super admins can insert plans" ON public.platform_plans AS PERMISSIVE FOR INSERT TO authenticated
  WITH CHECK (is_super_admin(auth.uid()));
CREATE POLICY "Super admins can update plans" ON public.platform_plans AS PERMISSIVE FOR UPDATE TO authenticated
  USING (is_super_admin(auth.uid()));
CREATE POLICY "Users delete their own release reads" ON public.platform_release_reads AS PERMISSIVE FOR DELETE TO authenticated
  USING ((user_id = auth.uid()));
CREATE POLICY "Users mark releases as read" ON public.platform_release_reads AS PERMISSIVE FOR INSERT TO authenticated
  WITH CHECK ((user_id = auth.uid()));
CREATE POLICY "Users view their own release reads" ON public.platform_release_reads AS PERMISSIVE FOR SELECT TO authenticated
  USING ((user_id = auth.uid()));
CREATE POLICY "Anyone authenticated can view published releases" ON public.platform_releases AS PERMISSIVE FOR SELECT TO authenticated
  USING (((is_published = true) OR is_super_admin(auth.uid())));
CREATE POLICY "Super admin manages releases" ON public.platform_releases AS PERMISSIVE FOR ALL TO authenticated
  USING (is_super_admin(auth.uid()))
  WITH CHECK (is_super_admin(auth.uid()));
CREATE POLICY "Super admins can manage platform settings" ON public.platform_settings AS PERMISSIVE FOR ALL TO public
  USING (is_super_admin(auth.uid()));
CREATE POLICY "Acoes pos-venda visiveis pela organizacao" ON public.post_sale_event_actions AS PERMISSIVE FOR SELECT TO public
  USING ((is_super_admin(auth.uid()) OR user_belongs_to_organization(auth.uid(), organization_id)));
CREATE POLICY "Admins gerenciam acoes pos-venda" ON public.post_sale_event_actions AS PERMISSIVE FOR ALL TO public
  USING ((is_super_admin(auth.uid()) OR (user_belongs_to_organization(auth.uid(), organization_id) AND (has_role(auth.uid(), 'admin'::app_role) OR has_role(auth.uid(), 'manager'::app_role)))))
  WITH CHECK ((is_super_admin(auth.uid()) OR (user_belongs_to_organization(auth.uid(), organization_id) AND (has_role(auth.uid(), 'admin'::app_role) OR has_role(auth.uid(), 'manager'::app_role)))));
CREATE POLICY "Logs visiveis pela organizacao" ON public.post_sale_event_logs AS PERMISSIVE FOR SELECT TO public
  USING ((is_super_admin(auth.uid()) OR user_belongs_to_organization(auth.uid(), organization_id)));
CREATE POLICY "Users can delete agents in their organization" ON public.product_agents AS PERMISSIVE FOR DELETE TO public
  USING ((organization_id = get_user_organization(auth.uid())));
CREATE POLICY "Users can insert agents in their organization" ON public.product_agents AS PERMISSIVE FOR INSERT TO public
  WITH CHECK ((organization_id = get_user_organization(auth.uid())));
CREATE POLICY "Users can update agents in their organization" ON public.product_agents AS PERMISSIVE FOR UPDATE TO public
  USING ((organization_id = get_user_organization(auth.uid())));
CREATE POLICY "Users can view agents in their organization" ON public.product_agents AS PERMISSIVE FOR SELECT TO public
  USING ((organization_id = get_user_organization(auth.uid())));
CREATE POLICY "Admins can delete catalog items" ON public.product_catalog_items AS PERMISSIVE FOR DELETE TO public
  USING (((user_belongs_to_organization(auth.uid(), organization_id) AND has_role(auth.uid(), 'admin'::app_role)) OR is_super_admin(auth.uid())));
CREATE POLICY "Admins can insert catalog items" ON public.product_catalog_items AS PERMISSIVE FOR INSERT TO public
  WITH CHECK (((user_belongs_to_organization(auth.uid(), organization_id) AND has_role(auth.uid(), 'admin'::app_role)) OR is_super_admin(auth.uid())));
CREATE POLICY "Admins can update catalog items" ON public.product_catalog_items AS PERMISSIVE FOR UPDATE TO public
  USING (((user_belongs_to_organization(auth.uid(), organization_id) AND has_role(auth.uid(), 'admin'::app_role)) OR is_super_admin(auth.uid())));
CREATE POLICY "Members can view catalog items" ON public.product_catalog_items AS PERMISSIVE FOR SELECT TO public
  USING ((user_belongs_to_organization(auth.uid(), organization_id) OR is_super_admin(auth.uid())));
CREATE POLICY "Admins can delete CTAs" ON public.product_ctas AS PERMISSIVE FOR DELETE TO public
  USING ((user_belongs_to_organization(auth.uid(), organization_id) AND has_role(auth.uid(), 'admin'::app_role)));
CREATE POLICY "Admins can insert CTAs" ON public.product_ctas AS PERMISSIVE FOR INSERT TO public
  WITH CHECK ((user_belongs_to_organization(auth.uid(), organization_id) AND has_role(auth.uid(), 'admin'::app_role)));
CREATE POLICY "Admins can update CTAs" ON public.product_ctas AS PERMISSIVE FOR UPDATE TO public
  USING ((user_belongs_to_organization(auth.uid(), organization_id) AND has_role(auth.uid(), 'admin'::app_role)));
CREATE POLICY "Users can view CTAs from their organization" ON public.product_ctas AS PERMISSIVE FOR SELECT TO public
  USING (user_belongs_to_organization(auth.uid(), organization_id));
CREATE POLICY "Users can create knowledge sources for their org" ON public.product_knowledge_sources AS PERMISSIVE FOR INSERT TO public
  WITH CHECK ((organization_id IN ( SELECT profiles.organization_id
   FROM profiles
  WHERE (profiles.id = auth.uid()))));
CREATE POLICY "Users can delete their org knowledge sources" ON public.product_knowledge_sources AS PERMISSIVE FOR DELETE TO public
  USING ((organization_id IN ( SELECT profiles.organization_id
   FROM profiles
  WHERE (profiles.id = auth.uid()))));
CREATE POLICY "Users can update their org knowledge sources" ON public.product_knowledge_sources AS PERMISSIVE FOR UPDATE TO public
  USING ((organization_id IN ( SELECT profiles.organization_id
   FROM profiles
  WHERE (profiles.id = auth.uid()))));
CREATE POLICY "Users can view their org knowledge sources" ON public.product_knowledge_sources AS PERMISSIVE FOR SELECT TO public
  USING ((organization_id IN ( SELECT profiles.organization_id
   FROM profiles
  WHERE (profiles.id = auth.uid()))));
CREATE POLICY "Org members can delete offers" ON public.product_offers AS PERMISSIVE FOR DELETE TO public
  USING (user_belongs_to_organization(auth.uid(), organization_id));
CREATE POLICY "Org members can insert offers" ON public.product_offers AS PERMISSIVE FOR INSERT TO public
  WITH CHECK (user_belongs_to_organization(auth.uid(), organization_id));
CREATE POLICY "Org members can update offers" ON public.product_offers AS PERMISSIVE FOR UPDATE TO public
  USING (user_belongs_to_organization(auth.uid(), organization_id));
CREATE POLICY "Org members can view offers" ON public.product_offers AS PERMISSIVE FOR SELECT TO public
  USING (user_belongs_to_organization(auth.uid(), organization_id));
CREATE POLICY "Users can create their own onboarding state" ON public.product_onboarding_state AS PERMISSIVE FOR INSERT TO public
  WITH CHECK ((user_id = auth.uid()));
CREATE POLICY "Users can delete their own onboarding state" ON public.product_onboarding_state AS PERMISSIVE FOR DELETE TO public
  USING ((user_id = auth.uid()));
CREATE POLICY "Users can update their own onboarding state" ON public.product_onboarding_state AS PERMISSIVE FOR UPDATE TO public
  USING ((user_id = auth.uid()));
CREATE POLICY "Users can view their own onboarding state" ON public.product_onboarding_state AS PERMISSIVE FOR SELECT TO public
  USING ((user_id = auth.uid()));
CREATE POLICY "Org members can delete suites" ON public.product_suites AS PERMISSIVE FOR DELETE TO public
  USING (user_belongs_to_organization(auth.uid(), organization_id));
CREATE POLICY "Org members can insert suites" ON public.product_suites AS PERMISSIVE FOR INSERT TO public
  WITH CHECK (user_belongs_to_organization(auth.uid(), organization_id));
CREATE POLICY "Org members can update suites" ON public.product_suites AS PERMISSIVE FOR UPDATE TO public
  USING (user_belongs_to_organization(auth.uid(), organization_id));
CREATE POLICY "Org members can view suites" ON public.product_suites AS PERMISSIVE FOR SELECT TO public
  USING (user_belongs_to_organization(auth.uid(), organization_id));
CREATE POLICY "Admins and managers can manage training videos" ON public.product_training_videos AS PERMISSIVE FOR ALL TO public
  USING (((organization_id IN ( SELECT profiles.organization_id
   FROM profiles
  WHERE (profiles.id = auth.uid()))) AND (has_role(auth.uid(), 'admin'::app_role) OR has_role(auth.uid(), 'manager'::app_role))));
CREATE POLICY "Users can view training videos from their organization" ON public.product_training_videos AS PERMISSIVE FOR SELECT TO public
  USING ((organization_id IN ( SELECT profiles.organization_id
   FROM profiles
  WHERE (profiles.id = auth.uid()))));
CREATE POLICY "Admins and managers can insert products" ON public.products AS PERMISSIVE FOR INSERT TO authenticated
  WITH CHECK (((organization_id = get_user_organization(auth.uid())) AND (has_role(auth.uid(), 'admin'::app_role) OR has_role(auth.uid(), 'manager'::app_role))));
CREATE POLICY "Admins and managers can update products" ON public.products AS PERMISSIVE FOR UPDATE TO authenticated
  USING (((organization_id = get_user_organization(auth.uid())) AND (has_role(auth.uid(), 'admin'::app_role) OR has_role(auth.uid(), 'manager'::app_role))));
CREATE POLICY "Admins can delete products" ON public.products AS PERMISSIVE FOR DELETE TO authenticated
  USING (((organization_id = get_user_organization(auth.uid())) AND has_role(auth.uid(), 'admin'::app_role)));
CREATE POLICY "Users can view products in their org" ON public.products AS PERMISSIVE FOR SELECT TO authenticated
  USING ((organization_id = get_user_organization(auth.uid())));
CREATE POLICY "Super admins can update all profiles" ON public.profiles AS PERMISSIVE FOR UPDATE TO authenticated
  USING (is_super_admin(auth.uid()))
  WITH CHECK (is_super_admin(auth.uid()));
CREATE POLICY "Super admins can view all profiles" ON public.profiles AS PERMISSIVE FOR SELECT TO public
  USING (is_super_admin(auth.uid()));
CREATE POLICY "Users can insert their own profile" ON public.profiles AS PERMISSIVE FOR INSERT TO authenticated
  WITH CHECK ((id = auth.uid()));
CREATE POLICY "Users can update their own profile" ON public.profiles AS PERMISSIVE FOR UPDATE TO authenticated
  USING ((id = auth.uid()));
CREATE POLICY "Users can view profiles in their org" ON public.profiles AS PERMISSIVE FOR SELECT TO authenticated
  USING ((organization_id = get_user_organization(auth.uid())));
CREATE POLICY "Users can create quick replies for their organization" ON public.quick_replies AS PERMISSIVE FOR INSERT TO public
  WITH CHECK ((organization_id IN ( SELECT profiles.organization_id
   FROM profiles
  WHERE (profiles.id = auth.uid()))));
CREATE POLICY "Users can delete quick replies from their organization" ON public.quick_replies AS PERMISSIVE FOR DELETE TO public
  USING ((organization_id IN ( SELECT profiles.organization_id
   FROM profiles
  WHERE (profiles.id = auth.uid()))));
CREATE POLICY "Users can update quick replies from their organization" ON public.quick_replies AS PERMISSIVE FOR UPDATE TO public
  USING ((organization_id IN ( SELECT profiles.organization_id
   FROM profiles
  WHERE (profiles.id = auth.uid()))));
CREATE POLICY "Users can view quick replies from their organization" ON public.quick_replies AS PERMISSIVE FOR SELECT TO public
  USING ((organization_id IN ( SELECT profiles.organization_id
   FROM profiles
  WHERE (profiles.id = auth.uid()))));
CREATE POLICY "Admins and managers can insert goals" ON public.sales_goals AS PERMISSIVE FOR INSERT TO public
  WITH CHECK (((organization_id = get_user_organization(auth.uid())) AND (has_role(auth.uid(), 'admin'::app_role) OR has_role(auth.uid(), 'manager'::app_role))));
CREATE POLICY "Admins and managers can update goals" ON public.sales_goals AS PERMISSIVE FOR UPDATE TO public
  USING (((organization_id = get_user_organization(auth.uid())) AND (has_role(auth.uid(), 'admin'::app_role) OR has_role(auth.uid(), 'manager'::app_role))));
CREATE POLICY "Admins can delete goals" ON public.sales_goals AS PERMISSIVE FOR DELETE TO public
  USING (((organization_id = get_user_organization(auth.uid())) AND has_role(auth.uid(), 'admin'::app_role)));
CREATE POLICY "Users can view goals in their org" ON public.sales_goals AS PERMISSIVE FOR SELECT TO public
  USING (((organization_id = get_user_organization(auth.uid())) AND ((user_id = auth.uid()) OR has_role(auth.uid(), 'admin'::app_role) OR has_role(auth.uid(), 'manager'::app_role))));
CREATE POLICY "Anyone can insert sales leads" ON public.sales_leads AS PERMISSIVE FOR INSERT TO public
  WITH CHECK (true);
CREATE POLICY "Super admins manage sales leads" ON public.sales_leads AS PERMISSIVE FOR ALL TO public
  USING (is_super_admin(auth.uid()));
CREATE POLICY "Admins and managers can manage squads" ON public.sales_squads AS PERMISSIVE FOR ALL TO public
  USING (((organization_id = get_user_organization(auth.uid())) AND (has_role(auth.uid(), 'admin'::app_role) OR has_role(auth.uid(), 'manager'::app_role))));
CREATE POLICY "Users can view squads in their org" ON public.sales_squads AS PERMISSIVE FOR SELECT TO public
  USING ((organization_id = get_user_organization(auth.uid())));
CREATE POLICY "Admins can manage org sankhya mappings" ON public.sankhya_mappings AS PERMISSIVE FOR ALL TO public
  USING (((organization_id = get_user_organization(auth.uid())) AND has_role(auth.uid(), 'admin'::app_role)));
CREATE POLICY "Users can view org sankhya mappings" ON public.sankhya_mappings AS PERMISSIVE FOR SELECT TO public
  USING ((organization_id = get_user_organization(auth.uid())));
CREATE POLICY "System can insert sync logs" ON public.sankhya_sync_logs AS PERMISSIVE FOR INSERT TO public
  WITH CHECK ((organization_id = get_user_organization(auth.uid())));
CREATE POLICY "System can update sync logs" ON public.sankhya_sync_logs AS PERMISSIVE FOR UPDATE TO public
  USING ((organization_id = get_user_organization(auth.uid())));
CREATE POLICY "Users can view org sync logs" ON public.sankhya_sync_logs AS PERMISSIVE FOR SELECT TO public
  USING ((organization_id = get_user_organization(auth.uid())));
CREATE POLICY "Users can manage own scheduled messages" ON public.scheduled_messages AS PERMISSIVE FOR ALL TO public
  USING ((created_by = auth.uid()));
CREATE POLICY "Admins/managers manage sector members - delete" ON public.sector_members AS PERMISSIVE FOR DELETE TO public
  USING ((user_in_sector_organization(auth.uid(), sector_id) AND (has_role(auth.uid(), 'admin'::app_role) OR has_role(auth.uid(), 'manager'::app_role) OR is_super_admin(auth.uid()))));
CREATE POLICY "Admins/managers manage sector members - insert" ON public.sector_members AS PERMISSIVE FOR INSERT TO public
  WITH CHECK ((user_in_sector_organization(auth.uid(), sector_id) AND (has_role(auth.uid(), 'admin'::app_role) OR has_role(auth.uid(), 'manager'::app_role) OR is_super_admin(auth.uid()))));
CREATE POLICY "View sector members in same org" ON public.sector_members AS PERMISSIVE FOR SELECT TO public
  USING ((user_in_sector_organization(auth.uid(), sector_id) OR is_super_admin(auth.uid())));
CREATE POLICY "Admins can delete sectors" ON public.sectors AS PERMISSIVE FOR DELETE TO public
  USING (((organization_id = get_user_organization(auth.uid())) AND (has_role(auth.uid(), 'admin'::app_role) OR is_super_admin(auth.uid()))));
CREATE POLICY "Admins/managers can insert sectors" ON public.sectors AS PERMISSIVE FOR INSERT TO public
  WITH CHECK (((organization_id = get_user_organization(auth.uid())) AND (has_role(auth.uid(), 'admin'::app_role) OR has_role(auth.uid(), 'manager'::app_role) OR is_super_admin(auth.uid()))));
CREATE POLICY "Admins/managers can update sectors" ON public.sectors AS PERMISSIVE FOR UPDATE TO public
  USING (((organization_id = get_user_organization(auth.uid())) AND (has_role(auth.uid(), 'admin'::app_role) OR has_role(auth.uid(), 'manager'::app_role) OR is_super_admin(auth.uid()))));
CREATE POLICY "Org members can view their sectors" ON public.sectors AS PERMISSIVE FOR SELECT TO public
  USING (((organization_id = get_user_organization(auth.uid())) OR is_super_admin(auth.uid())));
CREATE POLICY "Admins and managers can manage squad members" ON public.squad_members AS PERMISSIVE FOR ALL TO public
  USING (((EXISTS ( SELECT 1
   FROM sales_squads s
  WHERE ((s.id = squad_members.squad_id) AND (s.organization_id = get_user_organization(auth.uid()))))) AND (has_role(auth.uid(), 'admin'::app_role) OR has_role(auth.uid(), 'manager'::app_role))));
CREATE POLICY "Users can view squad members in their org" ON public.squad_members AS PERMISSIVE FOR SELECT TO public
  USING ((EXISTS ( SELECT 1
   FROM sales_squads s
  WHERE ((s.id = squad_members.squad_id) AND (s.organization_id = get_user_organization(auth.uid()))))));
CREATE POLICY "Admins and managers can manage stage values" ON public.stage_values AS PERMISSIVE FOR ALL TO public
  USING (((EXISTS ( SELECT 1
   FROM products p
  WHERE ((p.id = stage_values.product_id) AND (p.organization_id = get_user_organization(auth.uid()))))) AND (has_role(auth.uid(), 'admin'::app_role) OR has_role(auth.uid(), 'manager'::app_role))));
CREATE POLICY "Users can view stage values of their org products" ON public.stage_values AS PERMISSIVE FOR SELECT TO public
  USING ((EXISTS ( SELECT 1
   FROM products p
  WHERE ((p.id = stage_values.product_id) AND (p.organization_id = get_user_organization(auth.uid()))))));
CREATE POLICY "Org admins can view own subscription" ON public.subscriptions AS PERMISSIVE FOR SELECT TO public
  USING ((organization_id = get_user_organization(auth.uid())));
CREATE POLICY "Super admins can manage all subscriptions" ON public.subscriptions AS PERMISSIVE FOR ALL TO public
  USING (is_super_admin(auth.uid()));
CREATE POLICY "Mensagens podem ser criadas por envolvidos" ON public.support_messages AS PERMISSIVE FOR INSERT TO public
  WITH CHECK (((author_id = auth.uid()) AND (is_super_admin(auth.uid()) OR (EXISTS ( SELECT 1
   FROM support_tickets t
  WHERE ((t.id = support_messages.ticket_id) AND user_belongs_to_organization(auth.uid(), t.organization_id)))))));
CREATE POLICY "Mensagens visiveis para envolvidos" ON public.support_messages AS PERMISSIVE FOR SELECT TO public
  USING ((is_super_admin(auth.uid()) OR (EXISTS ( SELECT 1
   FROM support_tickets t
  WHERE ((t.id = support_messages.ticket_id) AND user_belongs_to_organization(auth.uid(), t.organization_id))))));
CREATE POLICY "Membros podem criar tickets" ON public.support_tickets AS PERMISSIVE FOR INSERT TO public
  WITH CHECK ((user_belongs_to_organization(auth.uid(), organization_id) AND (created_by = auth.uid())));
CREATE POLICY "Super admins podem deletar tickets" ON public.support_tickets AS PERMISSIVE FOR DELETE TO public
  USING (is_super_admin(auth.uid()));
CREATE POLICY "Tickets editaveis por dono ou super admin" ON public.support_tickets AS PERMISSIVE FOR UPDATE TO public
  USING ((is_super_admin(auth.uid()) OR user_belongs_to_organization(auth.uid(), organization_id)))
  WITH CHECK ((is_super_admin(auth.uid()) OR user_belongs_to_organization(auth.uid(), organization_id)));
CREATE POLICY "Tickets visiveis para a organizacao ou super admin" ON public.support_tickets AS PERMISSIVE FOR SELECT TO public
  USING ((is_super_admin(auth.uid()) OR user_belongs_to_organization(auth.uid(), organization_id)));
CREATE POLICY "Service role can insert suppressed emails" ON public.suppressed_emails AS PERMISSIVE FOR INSERT TO public
  WITH CHECK ((auth.role() = 'service_role'::text));
CREATE POLICY "Service role can read suppressed emails" ON public.suppressed_emails AS PERMISSIVE FOR SELECT TO public
  USING ((auth.role() = 'service_role'::text));
CREATE POLICY "Admins gerenciam automacoes de tag" ON public.tag_automations AS PERMISSIVE FOR ALL TO public
  USING ((is_super_admin(auth.uid()) OR (user_belongs_to_organization(auth.uid(), organization_id) AND (has_role(auth.uid(), 'admin'::app_role) OR has_role(auth.uid(), 'manager'::app_role)))))
  WITH CHECK ((is_super_admin(auth.uid()) OR (user_belongs_to_organization(auth.uid(), organization_id) AND (has_role(auth.uid(), 'admin'::app_role) OR has_role(auth.uid(), 'manager'::app_role)))));
CREATE POLICY "Automacoes visiveis por organizacao" ON public.tag_automations AS PERMISSIVE FOR SELECT TO public
  USING ((is_super_admin(auth.uid()) OR user_belongs_to_organization(auth.uid(), organization_id)));
CREATE POLICY "Admins and managers can manage all tasks" ON public.tasks AS PERMISSIVE FOR ALL TO authenticated
  USING ((has_role(auth.uid(), 'admin'::app_role) OR has_role(auth.uid(), 'manager'::app_role)));
CREATE POLICY "Users can manage their own tasks" ON public.tasks AS PERMISSIVE FOR ALL TO authenticated
  USING ((user_id = auth.uid()));
CREATE POLICY "Users can view their own tasks" ON public.tasks AS PERMISSIVE FOR SELECT TO authenticated
  USING (((user_id = auth.uid()) OR has_role(auth.uid(), 'admin'::app_role) OR has_role(auth.uid(), 'manager'::app_role)));
CREATE POLICY "Admins and managers can manage invitations" ON public.team_invitations AS PERMISSIVE FOR ALL TO public
  USING (((organization_id = get_user_organization(auth.uid())) AND (has_role(auth.uid(), 'admin'::app_role) OR has_role(auth.uid(), 'manager'::app_role))));
CREATE POLICY "Public can view pending invitations by token" ON public.team_invitations AS PERMISSIVE FOR SELECT TO anon, authenticated
  USING (((status = 'pending'::text) AND (expires_at > now()) AND (token IS NOT NULL) AND (token <> ''::text)));
CREATE POLICY "Super admins can manage all invitations" ON public.team_invitations AS PERMISSIVE FOR ALL TO authenticated
  USING (is_super_admin(auth.uid()))
  WITH CHECK (is_super_admin(auth.uid()));
CREATE POLICY "Anyone can view user availability" ON public.user_availability AS PERMISSIVE FOR SELECT TO public
  USING (true);
CREATE POLICY "Users can manage own availability" ON public.user_availability AS PERMISSIVE FOR ALL TO authenticated
  USING ((user_id = auth.uid()))
  WITH CHECK ((user_id = auth.uid()));
CREATE POLICY "System can insert badges" ON public.user_badges AS PERMISSIVE FOR INSERT TO public
  WITH CHECK ((EXISTS ( SELECT 1
   FROM profiles p
  WHERE ((p.id = user_badges.user_id) AND (p.organization_id = get_user_organization(auth.uid()))))));
CREATE POLICY "Users can view badges in their org" ON public.user_badges AS PERMISSIVE FOR SELECT TO public
  USING ((EXISTS ( SELECT 1
   FROM profiles p
  WHERE ((p.id = user_badges.user_id) AND (p.organization_id = get_user_organization(auth.uid()))))));
CREATE POLICY "Users delete their notification settings" ON public.user_notification_settings AS PERMISSIVE FOR DELETE TO public
  USING (((user_id = auth.uid()) OR is_super_admin(auth.uid())));
CREATE POLICY "Users insert their notification settings" ON public.user_notification_settings AS PERMISSIVE FOR INSERT TO public
  WITH CHECK (((user_id = auth.uid()) OR ((organization_id = get_user_organization(auth.uid())) AND (has_role(auth.uid(), 'admin'::app_role) OR has_role(auth.uid(), 'manager'::app_role) OR is_super_admin(auth.uid())))));
CREATE POLICY "Users update their notification settings" ON public.user_notification_settings AS PERMISSIVE FOR UPDATE TO public
  USING (((user_id = auth.uid()) OR ((organization_id = get_user_organization(auth.uid())) AND (has_role(auth.uid(), 'admin'::app_role) OR has_role(auth.uid(), 'manager'::app_role) OR is_super_admin(auth.uid())))));
CREATE POLICY "Users view their notification settings" ON public.user_notification_settings AS PERMISSIVE FOR SELECT TO public
  USING (((user_id = auth.uid()) OR ((organization_id = get_user_organization(auth.uid())) AND (has_role(auth.uid(), 'admin'::app_role) OR has_role(auth.uid(), 'manager'::app_role) OR is_super_admin(auth.uid())))));
CREATE POLICY "Admins can manage permissions" ON public.user_permissions AS PERMISSIVE FOR ALL TO authenticated
  USING (((organization_id = get_user_organization(auth.uid())) AND (has_role(auth.uid(), 'admin'::app_role) OR has_role(auth.uid(), 'manager'::app_role))))
  WITH CHECK (((organization_id = get_user_organization(auth.uid())) AND (has_role(auth.uid(), 'admin'::app_role) OR has_role(auth.uid(), 'manager'::app_role))));
CREATE POLICY "Super admins can manage all permissions" ON public.user_permissions AS PERMISSIVE FOR ALL TO authenticated
  USING (is_super_admin(auth.uid()))
  WITH CHECK (is_super_admin(auth.uid()));
CREATE POLICY "Users can view own permissions" ON public.user_permissions AS PERMISSIVE FOR SELECT TO authenticated
  USING ((user_id = auth.uid()));
CREATE POLICY "Admins and managers can manage assignments" ON public.user_product_assignments AS PERMISSIVE FOR ALL TO authenticated
  USING ((has_role(auth.uid(), 'admin'::app_role) OR has_role(auth.uid(), 'manager'::app_role)))
  WITH CHECK ((has_role(auth.uid(), 'admin'::app_role) OR has_role(auth.uid(), 'manager'::app_role)));
CREATE POLICY "Users can view their own assignments" ON public.user_product_assignments AS PERMISSIVE FOR SELECT TO authenticated
  USING (((user_id = auth.uid()) OR has_role(auth.uid(), 'admin'::app_role) OR has_role(auth.uid(), 'manager'::app_role)));
CREATE POLICY "Admins can delete roles" ON public.user_roles AS PERMISSIVE FOR DELETE TO authenticated
  USING (has_role(auth.uid(), 'admin'::app_role));
CREATE POLICY "Admins can insert roles" ON public.user_roles AS PERMISSIVE FOR INSERT TO authenticated
  WITH CHECK (has_role(auth.uid(), 'admin'::app_role));
CREATE POLICY "Super admins can delete all user roles" ON public.user_roles AS PERMISSIVE FOR DELETE TO authenticated
  USING (is_super_admin(auth.uid()));
CREATE POLICY "Super admins can insert all user roles" ON public.user_roles AS PERMISSIVE FOR INSERT TO authenticated
  WITH CHECK (is_super_admin(auth.uid()));
CREATE POLICY "Super admins can update all user roles" ON public.user_roles AS PERMISSIVE FOR UPDATE TO authenticated
  USING (is_super_admin(auth.uid()))
  WITH CHECK (is_super_admin(auth.uid()));
CREATE POLICY "Super admins can view all user roles" ON public.user_roles AS PERMISSIVE FOR SELECT TO public
  USING (is_super_admin(auth.uid()));
CREATE POLICY "Users can view roles in their org" ON public.user_roles AS PERMISSIVE FOR SELECT TO authenticated
  USING ((EXISTS ( SELECT 1
   FROM profiles p
  WHERE ((p.id = user_roles.user_id) AND (p.organization_id = get_user_organization(auth.uid()))))));
CREATE POLICY "Users can view their own roles" ON public.user_roles AS PERMISSIVE FOR SELECT TO public
  USING ((user_id = auth.uid()));
CREATE POLICY "Users can insert own status" ON public.user_status AS PERMISSIVE FOR INSERT TO authenticated
  WITH CHECK ((user_id = auth.uid()));
CREATE POLICY "Users can update own status" ON public.user_status AS PERMISSIVE FOR UPDATE TO authenticated
  USING ((user_id = auth.uid()));
CREATE POLICY "Users can view statuses in their org" ON public.user_status AS PERMISSIVE FOR SELECT TO authenticated
  USING (user_belongs_to_organization(auth.uid(), organization_id));
CREATE POLICY "Admins and managers can manage agent configs" ON public.webchat_agent_configs AS PERMISSIVE FOR ALL TO public
  USING (((organization_id = get_user_organization(auth.uid())) AND (has_role(auth.uid(), 'admin'::app_role) OR has_role(auth.uid(), 'manager'::app_role))));
CREATE POLICY "Users can view their org agent configs" ON public.webchat_agent_configs AS PERMISSIVE FOR SELECT TO public
  USING ((organization_id = get_user_organization(auth.uid())));
CREATE POLICY "Users can insert assignment events for their org" ON public.webchat_assignment_events AS PERMISSIVE FOR INSERT TO public
  WITH CHECK ((EXISTS ( SELECT 1
   FROM webchat_conversations c
  WHERE ((c.id = webchat_assignment_events.conversation_id) AND (c.organization_id = get_user_organization(auth.uid()))))));
CREATE POLICY "Users can view assignment events from their org" ON public.webchat_assignment_events AS PERMISSIVE FOR SELECT TO public
  USING ((EXISTS ( SELECT 1
   FROM webchat_conversations c
  WHERE ((c.id = webchat_assignment_events.conversation_id) AND (c.organization_id = get_user_organization(auth.uid()))))));
CREATE POLICY "Allow conversation inserts via valid widget" ON public.webchat_conversations AS PERMISSIVE FOR INSERT TO public
  WITH CHECK ((EXISTS ( SELECT 1
   FROM webchat_widgets w
  WHERE ((w.id = webchat_conversations.widget_id) AND (w.organization_id = webchat_conversations.organization_id) AND (w.is_active = true)))));
CREATE POLICY "Users can update their org conversations" ON public.webchat_conversations AS PERMISSIVE FOR UPDATE TO public
  USING ((organization_id = get_user_organization(auth.uid())));
CREATE POLICY "Users can view their org conversations" ON public.webchat_conversations AS PERMISSIVE FOR SELECT TO public
  USING ((organization_id = get_user_organization(auth.uid())));
CREATE POLICY "Users can insert messages to their org conversations" ON public.webchat_messages AS PERMISSIVE FOR INSERT TO public
  WITH CHECK ((EXISTS ( SELECT 1
   FROM webchat_conversations c
  WHERE (c.id = webchat_messages.conversation_id))));
CREATE POLICY "Users can view messages from their org conversations" ON public.webchat_messages AS PERMISSIVE FOR SELECT TO public
  USING ((EXISTS ( SELECT 1
   FROM webchat_conversations c
  WHERE ((c.id = webchat_messages.conversation_id) AND (c.organization_id = get_user_organization(auth.uid()))))));
CREATE POLICY "Admins and managers can manage webchat widgets" ON public.webchat_widgets AS PERMISSIVE FOR ALL TO public
  USING (((organization_id = get_user_organization(auth.uid())) AND (has_role(auth.uid(), 'admin'::app_role) OR has_role(auth.uid(), 'manager'::app_role))));
CREATE POLICY "Users can view their org webchat widgets" ON public.webchat_widgets AS PERMISSIVE FOR SELECT TO public
  USING ((organization_id = get_user_organization(auth.uid())));
CREATE POLICY "System can insert webhook logs" ON public.webhook_logs AS PERMISSIVE FOR INSERT TO public
  WITH CHECK (true);
CREATE POLICY "Users can view logs for webhooks in their organization" ON public.webhook_logs AS PERMISSIVE FOR SELECT TO public
  USING ((EXISTS ( SELECT 1
   FROM webhooks w
  WHERE ((w.id = webhook_logs.webhook_id) AND (w.organization_id = get_user_organization(auth.uid()))))));
CREATE POLICY "Users can manage samples for webhooks in their organization" ON public.webhook_sample_requests AS PERMISSIVE FOR ALL TO public
  USING ((EXISTS ( SELECT 1
   FROM webhooks w
  WHERE ((w.id = webhook_sample_requests.webhook_id) AND (w.organization_id = get_user_organization(auth.uid())) AND (has_role(auth.uid(), 'admin'::app_role) OR has_role(auth.uid(), 'manager'::app_role))))));
CREATE POLICY "Users can view samples for webhooks in their organization" ON public.webhook_sample_requests AS PERMISSIVE FOR SELECT TO public
  USING ((EXISTS ( SELECT 1
   FROM webhooks w
  WHERE ((w.id = webhook_sample_requests.webhook_id) AND (w.organization_id = get_user_organization(auth.uid()))))));
CREATE POLICY "Admins and managers can delete webhooks" ON public.webhooks AS PERMISSIVE FOR DELETE TO public
  USING (((organization_id = get_user_organization(auth.uid())) AND (has_role(auth.uid(), 'admin'::app_role) OR has_role(auth.uid(), 'manager'::app_role))));
CREATE POLICY "Admins and managers can insert webhooks" ON public.webhooks AS PERMISSIVE FOR INSERT TO public
  WITH CHECK (((organization_id = get_user_organization(auth.uid())) AND (has_role(auth.uid(), 'admin'::app_role) OR has_role(auth.uid(), 'manager'::app_role))));
CREATE POLICY "Admins and managers can update webhooks" ON public.webhooks AS PERMISSIVE FOR UPDATE TO public
  USING (((organization_id = get_user_organization(auth.uid())) AND (has_role(auth.uid(), 'admin'::app_role) OR has_role(auth.uid(), 'manager'::app_role))));
CREATE POLICY "Users can view webhooks in their organization" ON public.webhooks AS PERMISSIVE FOR SELECT TO public
  USING ((organization_id = get_user_organization(auth.uid())));

-- REALTIME PUBLICATION
ALTER PUBLICATION supabase_realtime ADD TABLE public.cakto_orders;
ALTER PUBLICATION supabase_realtime ADD TABLE public.conversation_notes;
ALTER PUBLICATION supabase_realtime ADD TABLE public.lead_queue;
ALTER PUBLICATION supabase_realtime ADD TABLE public.lead_tag_assignments;
ALTER PUBLICATION supabase_realtime ADD TABLE public.leads;
ALTER PUBLICATION supabase_realtime ADD TABLE public.message_reactions;
ALTER PUBLICATION supabase_realtime ADD TABLE public.scheduled_messages;
ALTER PUBLICATION supabase_realtime ADD TABLE public.support_messages;
ALTER PUBLICATION supabase_realtime ADD TABLE public.support_tickets;
ALTER PUBLICATION supabase_realtime ADD TABLE public.user_status;
ALTER PUBLICATION supabase_realtime ADD TABLE public.webchat_conversations;
ALTER PUBLICATION supabase_realtime ADD TABLE public.webchat_messages;
-- ============================================================
-- 07_seeds.sql
-- Essential seeds (platform_plans, help, forms, releases)
-- Idempotent: ON CONFLICT DO NOTHING on every insert
-- ============================================================

INSERT INTO public.form_templates VALUES ('a4b04b84-0cda-4210-be1b-c46532c7570b', NULL, 'Qualificação Rápida', 'Formulário simples para qualificar leads rapidamente', 'qualification', NULL, '[{"label": "Bem-vindo!", "block_type": "welcome_screen", "description": "Responda algumas perguntas rápidas para conhecermos melhor suas necessidades."}, {"label": "Qual é o seu nome?", "maps_to": "name", "required": true, "block_type": "text", "placeholder": "Digite seu nome completo"}, {"label": "Qual é o seu email?", "maps_to": "email", "required": true, "block_type": "email", "placeholder": "seu@email.com"}, {"label": "Qual é o seu telefone?", "maps_to": "phone", "required": true, "block_type": "phone", "placeholder": "(00) 00000-0000"}, {"label": "Qual é o nome da sua empresa?", "maps_to": "company", "required": false, "block_type": "text", "placeholder": "Nome da empresa"}, {"label": "Quantos funcionários sua empresa tem?", "options": [{"label": "1 a 10", "value": "1-10"}, {"label": "11 a 50", "value": "11-50"}, {"label": "51 a 200", "value": "51-200"}, {"label": "Mais de 200", "value": "200+"}], "required": true, "block_type": "select", "score_rules": [{"score": 10, "value": "200+"}, {"score": 7, "value": "51-200"}, {"score": 5, "value": "11-50"}]}, {"label": "Obrigado!", "block_type": "end_screen", "description": "Entraremos em contato em breve."}]', '{"primary_color": "#8B5CF6"}', '{}', true, true, 0, NULL, '2026-01-22 19:21:19.00488+00', '2026-01-22 19:21:19.00488+00') ON CONFLICT DO NOTHING;
INSERT INTO public.form_templates VALUES ('26c83065-73ea-417d-961f-1744d14aa453', NULL, 'Diagnóstico Completo', 'Formulário para entender profundamente as necessidades do lead', 'diagnostic', NULL, '[{"label": "Vamos fazer um diagnóstico", "block_type": "welcome_screen", "description": "Em poucos minutos, vamos entender sua situação atual e como podemos ajudar."}, {"label": "Qual é o seu nome?", "maps_to": "name", "required": true, "block_type": "text"}, {"label": "Seu melhor email", "maps_to": "email", "required": true, "block_type": "email"}, {"label": "WhatsApp para contato", "maps_to": "phone", "required": true, "block_type": "phone"}, {"label": "Empresa", "maps_to": "company", "required": true, "block_type": "text"}, {"label": "Seu cargo", "maps_to": "position", "required": false, "block_type": "text"}, {"label": "De 1 a 10, qual sua urgência em resolver esse problema?", "options": {"max": 10, "min": 1}, "required": true, "block_type": "scale", "score_rules": [{"min": 8, "score": 10}, {"min": 5, "score": 5}]}, {"label": "Descreva brevemente seu principal desafio", "maps_to": "notes", "required": true, "block_type": "textarea"}, {"label": "Você tem orçamento disponível para investir em uma solução?", "required": true, "block_type": "yes_no", "score_rules": [{"score": 15, "value": true}]}, {"label": "Diagnóstico recebido!", "block_type": "end_screen", "description": "Um especialista entrará em contato em até 24h."}]', '{"primary_color": "#6366F1"}', '{}', true, true, 0, NULL, '2026-01-22 19:21:19.00488+00', '2026-01-22 19:21:19.00488+00') ON CONFLICT DO NOTHING;
INSERT INTO public.form_templates VALUES ('a0d59d08-3b4a-47eb-b075-c1bd2d14b71c', NULL, 'Captação Simples', 'Formulário minimalista para captar leads rapidamente', 'general', NULL, '[{"label": "Nome", "maps_to": "name", "required": true, "block_type": "text"}, {"label": "Email", "maps_to": "email", "required": true, "block_type": "email"}, {"label": "Telefone", "maps_to": "phone", "required": false, "block_type": "phone"}, {"label": "Pronto!", "block_type": "end_screen", "description": "Você receberá novidades em breve."}]', '{"primary_color": "#10B981"}', '{}', true, true, 0, NULL, '2026-01-22 19:21:19.00488+00', '2026-01-22 19:21:19.00488+00') ON CONFLICT DO NOTHING;
INSERT INTO public.help_categories VALUES ('474be65b-20db-4290-ade4-c0cb5d5ad491', 'primeiros-passos', 'Primeiros passos', 'Tudo que você precisa para começar a usar a plataforma', 'Rocket', 'primary', 1, true, '2026-04-25 10:27:23.995403+00', '2026-04-25 10:27:23.995403+00', 'all') ON CONFLICT DO NOTHING;
INSERT INTO public.help_categories VALUES ('a961fff4-8c95-4b53-88d3-6e3c0945fc9a', 'vendas-pipeline', 'Vendas e Pipeline', 'Gestão de leads, kanban, deals e comissões', 'TrendingUp', 'green-500', 2, true, '2026-04-25 10:27:23.995403+00', '2026-04-25 10:27:23.995403+00', 'all') ON CONFLICT DO NOTHING;
INSERT INTO public.help_categories VALUES ('36efc791-7fa3-49f2-9305-919af68e7db7', 'atendimento-inbox', 'Atendimento e Inbox', 'WhatsApp, conversas, distribuição e tickets', 'MessageSquare', 'blue-500', 3, true, '2026-04-25 10:27:23.995403+00', '2026-04-25 10:27:23.995403+00', 'all') ON CONFLICT DO NOTHING;
INSERT INTO public.help_categories VALUES ('b4a910b5-cfd3-4a3d-a003-85ea8d7a7e73', 'ia-automacao', 'IA e Automação', 'Agentes, copiloto, cadência e automações', 'Sparkles', 'purple-500', 4, true, '2026-04-25 10:27:23.995403+00', '2026-04-25 10:27:23.995403+00', 'all') ON CONFLICT DO NOTHING;
INSERT INTO public.help_categories VALUES ('15e89367-dcca-43e0-a642-16bd2c6ba146', 'integracoes', 'Integrações', 'Conexões com sistemas externos e webhooks', 'Plug', 'orange-500', 5, true, '2026-04-25 10:27:23.995403+00', '2026-04-25 10:27:23.995403+00', 'all') ON CONFLICT DO NOTHING;
INSERT INTO public.help_categories VALUES ('832cc6a0-567d-45df-8c29-23d1e5e10215', 'administracao', 'Administração', 'Configurações, equipes, comissões e tudo o que o gestor precisa para operar.', 'Briefcase', '#a855f7', 6, true, '2026-04-25 10:48:32.992777+00', '2026-04-25 10:48:32.992777+00', 'all') ON CONFLICT DO NOTHING;
INSERT INTO public.help_categories VALUES ('11e3404f-6a4f-4ec6-a38d-17f52a78baee', 'super-admin', 'Super Admin', 'Controles globais da plataforma: organizações, planos, identidade visual e infraestrutura.', 'ShieldCheck', '#ef4444', 7, true, '2026-04-25 10:48:32.992777+00', '2026-04-25 10:48:32.992777+00', 'super_admin_only') ON CONFLICT DO NOTHING;
INSERT INTO public.platform_releases VALUES ('27bc24ff-14c8-4c2d-b09a-9f8048d8f325', '1.0', 'Central de Ajuda e Página de Atualizações', 'Agora você tem um espaço dedicado para tirar dúvidas e acompanhar tudo o que muda na plataforma.', '{feature}', NULL, '<h2>O que chegou</h2><p>Lançamos dois novos recursos:</p><ul><li><strong>Central de Ajuda</strong> (ícone de interrogação no topo): artigos organizados por categorias, com texto, imagens, links e vídeos.</li><li><strong>Novidades</strong> (ícone de estrelas no topo): timeline com tudo que muda na plataforma — novas features, melhorias e correções.</li></ul><h3>Como funciona</h3><p>O ícone de Novidades exibe um contador de itens não lidos. Cada release pode ser publicado também como artigo na Central de Ajuda, mantendo o conteúdo organizado por contexto.</p><p>Aproveite!</p>', NULL, true, '2026-04-25 10:32:24.326708+00', NULL, '2026-04-25 10:32:24.326708+00', '2026-04-25 10:32:24.326708+00') ON CONFLICT DO NOTHING;
INSERT INTO public.help_articles VALUES ('c7d484df-60e4-4e7e-a453-16b115ac2ca6', '474be65b-20db-4290-ade4-c0cb5d5ad491', 'bem-vindo-vendus', 'Bem-vindo à plataforma Vendus', 'Visão geral em 5 minutos sobre como navegar pelo CRM, gerenciar leads e usar a IA.', NULL, '<h2>Bem-vindo!</h2><p>A plataforma Vendus reúne em um só lugar a gestão de leads, atendimento por WhatsApp, agendamentos, IA copiloto e financeiro.</p><h3>O que você encontra aqui</h3><ul><li><strong>Pipeline e Kanban</strong> para mover leads pelas etapas de venda.</li><li><strong>Inbox</strong> para conversar com clientes via WhatsApp e chat do site.</li><li><strong>Agendamentos</strong> com integração ao Google Calendar.</li><li><strong>Agentes de IA</strong> que respondem dúvidas, qualificam leads e marcam reuniões.</li></ul><h3>Próximos passos</h3><ol><li>Configure seu perfil em <em>Configurações</em>.</li><li>Conecte seu WhatsApp em <em>Integrações</em>.</li><li>Crie seu primeiro funil de vendas.</li></ol><p>Tem dúvida? Use a busca aqui na Central de Ajuda ou clique no ícone de ajuda no topo de qualquer tela.</p>', NULL, '{}', true, 0, 1, 0, 0, NULL, NULL, '2026-04-25 10:32:24.326708+00', '2026-04-25 10:42:32.107628+00', '2026-04-25 10:32:24.326708+00') ON CONFLICT DO NOTHING;
INSERT INTO public.help_articles VALUES ('15813c3e-59f1-42ac-a074-92e1b749d3e9', '474be65b-20db-4290-ade4-c0cb5d5ad491', 'os-3-perfis-super-admin-admin-e-vendedor-quem-faz-o-que', 'Os 3 perfis: Super Admin, Admin e Vendedor — quem faz o quê', 'Entenda a hierarquia da plataforma e o que cada papel pode acessar.', NULL, '<h2>Três níveis, três responsabilidades</h2><p>Entenda a hierarquia da plataforma e o que cada papel pode acessar.</p>', NULL, '{}', true, 0, 1, 0, 1, NULL, NULL, '2026-04-25 10:32:24.326708+00', '2026-04-25 10:42:32.107628+00', '2026-04-25 10:32:24.326708+00') ON CONFLICT DO NOTHING;
INSERT INTO public.help_articles VALUES ('f6688856-7a77-4098-bf31-06a93549cb36', '832cc6a0-567d-45df-8c29-23d1e5e10215', 'cadencia-e-playbook-por-produto', 'Cadência e Playbook por produto', 'Sequência automática de toques + roteiro de venda.', NULL, '<h2>Cadência e Playbook por produto</h2><p><em>Sequência automática de toques + roteiro de venda.</em></p><p>Este artigo está sendo aprimorado.</p>', NULL, '{important}', true, 90, 0, 0, 0, NULL, NULL, '2026-04-25 10:50:42.949449+00', '2026-04-25 10:50:42.949449+00', '2026-04-25 10:50:42.949449+00') ON CONFLICT DO NOTHING;
INSERT INTO public.help_articles VALUES ('d09422a4-7fcd-4427-8de9-4d3b654bf484', '832cc6a0-567d-45df-8c29-23d1e5e10215', 'materiais-subindo-pdfs-videos-e-links-para-o-time', 'Materiais: subindo PDFs, vídeos e links para o time', 'Centralize todo o material de venda por produto.', NULL, '<h2>Materiais</h2><p><em>Centralize todo o material de venda por produto.</em></p><p>Este artigo está sendo aprimorado.</p>', NULL, '{important}', true, 100, 0, 0, 0, NULL, NULL, '2026-04-25 10:50:42.949449+00', '2026-04-25 10:50:42.949449+00', '2026-04-25 10:50:42.949449+00') ON CONFLICT DO NOTHING;
INSERT INTO public.help_articles VALUES ('f42f18ea-e72f-482a-9063-1444bfb76d5c', '832cc6a0-567d-45df-8c29-23d1e5e10215', 'objecoes-cadastrando-e-usando-o-assistente', 'Objeções: cadastrando e usando o assistente', 'Quebre objeções comuns com argumentos validados.', NULL, '<h2>Objeções</h2><p><em>Quebre objeções comuns com argumentos validados.</em></p><p>Este artigo está sendo aprimorado.</p>', NULL, '{important}', true, 110, 0, 0, 0, NULL, NULL, '2026-04-25 10:50:42.949449+00', '2026-04-25 10:50:42.949449+00', '2026-04-25 10:50:42.949449+00') ON CONFLICT DO NOTHING;
INSERT INTO public.help_articles VALUES ('00f5fc46-e2d4-40a5-a50c-4f8811b56906', '832cc6a0-567d-45df-8c29-23d1e5e10215', 'campos-personalizados-em-leads', 'Campos personalizados em leads', 'Adicione campos específicos do seu negócio.', NULL, '<h2>Campos personalizados</h2><p><em>Adicione campos específicos do seu negócio.</em></p><p>Este artigo está sendo aprimorado.</p>', NULL, '{important}', true, 120, 0, 0, 0, NULL, NULL, '2026-04-25 10:50:42.949449+00', '2026-04-25 10:50:42.949449+00', '2026-04-25 10:50:42.949449+00') ON CONFLICT DO NOTHING;
INSERT INTO public.help_articles VALUES ('033e8af3-5a4c-4bc3-aeba-3222df163f44', '832cc6a0-567d-45df-8c29-23d1e5e10215', 'notificacoes-automaticas-cron-gatilhos', 'Notificações automáticas (cron + gatilhos)', 'Configure alertas para o time sobre eventos importantes.', NULL, '<h2>Notificações automáticas</h2><p>Este artigo está sendo aprimorado.</p>', NULL, '{important}', true, 130, 0, 0, 0, NULL, NULL, '2026-04-25 10:50:42.949449+00', '2026-04-25 10:50:42.949449+00', '2026-04-25 10:50:42.949449+00') ON CONFLICT DO NOTHING;
INSERT INTO public.help_articles VALUES ('9825b86d-7ebd-4bc2-8aac-3eb32e3c458f', '832cc6a0-567d-45df-8c29-23d1e5e10215', 'relatorios-vendas-conversao-performance-por-squad', 'Relatórios: vendas, conversão, performance por squad', 'Como interpretar os relatórios do painel.', NULL, '<h2>Relatórios</h2><p>Este artigo está sendo aprimorado.</p>', NULL, '{advanced}', true, 140, 0, 0, 0, NULL, NULL, '2026-04-25 10:50:42.949449+00', '2026-04-25 10:50:42.949449+00', '2026-04-25 10:50:42.949449+00') ON CONFLICT DO NOTHING;
INSERT INTO public.help_articles VALUES ('b6470c0d-51e1-49f8-8272-2d42afccfaaf', '11e3404f-6a4f-4ec6-a38d-17f52a78baee', 'painel-super-admin-o-que-controlo-daqui', 'Painel Super Admin: o que controlo daqui', 'Visão geral dos seus poderes como dono da plataforma.', NULL, '<h2>O Painel Super Admin</h2><p>Daqui você opera a plataforma como produto SaaS: organizações, planos, cobrança, identidade visual White Label, servidores globais (Evolution Go, Resend, Firecrawl), Central de Ajuda, auditoria, saúde do sistema e leads comerciais.</p><h3>Como entrar</h3><p>No menu superior, clique em <strong>Super Admin</strong> (só aparece para usuários com role <em>super_admin</em>).</p>', NULL, '{essential}', true, 0, 0, 0, 0, NULL, NULL, '2026-04-25 10:50:42.949449+00', '2026-04-25 10:50:42.949449+00', '2026-04-25 10:50:42.949449+00') ON CONFLICT DO NOTHING;
INSERT INTO public.help_articles VALUES ('9d07f7e5-3d1c-4bdb-aec4-5a677dd7198b', '11e3404f-6a4f-4ec6-a38d-17f52a78baee', 'criando-uma-nova-organizacao-cliente', 'Criando uma nova organização (cliente)', 'Passo a passo para subir um cliente novo.', NULL, '<h2>Nova organização</h2><ol><li>Super Admin → Organizações → + Nova.</li><li>Informe nome da empresa, e-mail do admin principal e plano.</li><li>Defina limites (ou herde do plano).</li><li>Clique em Criar.</li></ol><p>Convite é enviado para o admin definir senha e entrar.</p>', NULL, '{essential}', true, 10, 0, 0, 0, NULL, NULL, '2026-04-25 10:50:42.949449+00', '2026-04-25 10:50:42.949449+00', '2026-04-25 10:50:42.949449+00') ON CONFLICT DO NOTHING;
INSERT INTO public.help_articles VALUES ('d704e1d8-d704-46e1-b6cf-7db4bca754e6', '11e3404f-6a4f-4ec6-a38d-17f52a78baee', 'gerenciando-planos-e-limites-por-organizacao', 'Gerenciando planos e limites por organização', 'Crie planos e ajuste limites caso a caso.', NULL, '<h2>Planos e limites</h2><p>Os planos definem o pacote padrão. Você pode sobrescrever limites por organização sem mudar o plano.</p><p>Limites: max_users, max_connections, max_sectors, max_products, max_contacts, max_messages_month, max_ai_tokens_month. Features: whatsapp, ai_agents, voice_agents, capture_funnels, etc.</p>', NULL, '{essential}', true, 20, 0, 0, 0, NULL, NULL, '2026-04-25 10:50:42.949449+00', '2026-04-25 10:50:42.949449+00', '2026-04-25 10:50:42.949449+00') ON CONFLICT DO NOTHING;
INSERT INTO public.help_articles VALUES ('768fc5f4-f1ce-4366-8182-51ceecb9bd74', '11e3404f-6a4f-4ec6-a38d-17f52a78baee', 'identidade-visual-e-white-label-logo-cores-dominio', 'Identidade visual e White Label (logo, cores, domínio)', 'Personalização completa da plataforma para revenda.', NULL, '<h2>White Label</h2><p>Personalize logo, cores, favicon, nome e domínio em Super Admin → Branding. As alterações se aplicam a todas as organizações conforme política definida.</p>', NULL, '{important}', true, 30, 0, 0, 0, NULL, NULL, '2026-04-25 10:50:42.949449+00', '2026-04-25 10:50:42.949449+00', '2026-04-25 10:50:42.949449+00') ON CONFLICT DO NOTHING;
INSERT INTO public.help_articles VALUES ('fa32c3a3-74f2-4217-a8be-29605edd9ed1', '11e3404f-6a4f-4ec6-a38d-17f52a78baee', 'configurando-o-servidor-evolution-go-global', 'Configurando o servidor Evolution Go global', 'URL e chave do servidor para todas as organizações.', NULL, '<h2>Evolution Go global</h2><p>Configure UMA vez o servidor Evolution em Super Admin → Configurações da plataforma. Todas as instâncias WhatsApp das organizações usarão essa URL e chave automaticamente.</p>', NULL, '{important}', true, 40, 0, 0, 0, NULL, NULL, '2026-04-25 10:50:42.949449+00', '2026-04-25 10:50:42.949449+00', '2026-04-25 10:50:42.949449+00') ON CONFLICT DO NOTHING;
INSERT INTO public.help_articles VALUES ('6aa1f6aa-4249-438a-a124-4e1fb54a622a', '11e3404f-6a4f-4ec6-a38d-17f52a78baee', 'configurando-e-mail-resend-da-plataforma', 'Configurando e-mail (Resend) da plataforma', 'Domínio verificado para envios transacionais.', NULL, '<h2>E-mail Resend</h2><p>Configure o domínio verificado em Super Admin → E-mail. É usado para convites, recuperação de senha e notificações transacionais.</p>', NULL, '{important}', true, 50, 0, 0, 0, NULL, NULL, '2026-04-25 10:50:42.949449+00', '2026-04-25 10:50:42.949449+00', '2026-04-25 10:50:42.949449+00') ON CONFLICT DO NOTHING;
INSERT INTO public.help_articles VALUES ('a21cd727-e9fc-4a84-8f87-8707d7bbf836', '11e3404f-6a4f-4ec6-a38d-17f52a78baee', 'leads-comerciais-pagina-vendas', 'Leads comerciais (página /vendas)', 'Quem demonstrou interesse na plataforma.', NULL, '<h2>Leads comerciais</h2><p>A página pública /vendas captura interessados na sua plataforma. Veja, qualifique e converta em organizações em Super Admin → Leads comerciais.</p>', NULL, '{important}', true, 60, 0, 0, 0, NULL, NULL, '2026-04-25 10:50:42.949449+00', '2026-04-25 10:50:42.949449+00', '2026-04-25 10:50:42.949449+00') ON CONFLICT DO NOTHING;
INSERT INTO public.help_articles VALUES ('6b440936-c07d-4245-b998-93df5467bf61', '11e3404f-6a4f-4ec6-a38d-17f52a78baee', 'auditoria-e-logs-do-sistema', 'Auditoria e logs do sistema', 'Investigando ações em qualquer organização.', NULL, '<h2>Auditoria</h2><p>Em Super Admin → Auditoria você vê todas as ações sensíveis: criação/exclusão de usuários, mudança de planos, alterações em configurações. Filtre por organização, usuário ou tipo.</p>', NULL, '{important}', true, 70, 0, 0, 0, NULL, NULL, '2026-04-25 10:50:42.949449+00', '2026-04-25 10:50:42.949449+00', '2026-04-25 10:50:42.949449+00') ON CONFLICT DO NOTHING;
INSERT INTO public.help_articles VALUES ('8193fb17-4818-4269-a5b2-6a13e979e242', '11e3404f-6a4f-4ec6-a38d-17f52a78baee', 'saude-do-sistema-e-metricas-globais', 'Saúde do sistema e métricas globais', 'Uptime, uso de tokens, erros e gargalos.', NULL, '<h2>Saúde do sistema</h2><p>Em Super Admin → System Health você acompanha consumo de tokens IA, status de filas, edge functions e métricas globais de todas as organizações.</p>', NULL, '{important}', true, 80, 0, 0, 0, NULL, NULL, '2026-04-25 10:50:42.949449+00', '2026-04-25 10:50:42.949449+00', '2026-04-25 10:50:42.949449+00') ON CONFLICT DO NOTHING;
INSERT INTO public.help_articles VALUES ('be0a4962-becb-4f5d-a252-5c4921cdaf5c', '11e3404f-6a4f-4ec6-a38d-17f52a78baee', 'publicando-atualizacoes-e-gerenciando-a-central-de-ajuda', 'Publicando atualizações e gerenciando a Central de Ajuda', 'Como criar releases que viram artigos automaticamente.', NULL, '<h2>Atualizações + Central de Ajuda</h2><p>Em Super Admin → Atualizações você publica releases (feature/improvement/fix). Marque <em>Publicar como artigo</em> para criar automaticamente um artigo correspondente na Central de Ajuda.</p>', NULL, '{advanced}', true, 90, 0, 0, 0, NULL, NULL, '2026-04-25 10:50:42.949449+00', '2026-04-25 10:50:42.949449+00', '2026-04-25 10:50:42.949449+00') ON CONFLICT DO NOTHING;
INSERT INTO public.help_articles VALUES ('7264e70c-24a8-4f2c-93e8-9aadbcd2a491', '474be65b-20db-4290-ade4-c0cb5d5ad491', 'convidar-equipe', 'Como convidar sua equipe', 'Envie convites por e-mail e defina papéis (admin, gerente, vendedor).', NULL, '<h2>Passo a passo</h2><ol><li>Vá em <strong>Configurações → Equipe</strong>.</li><li>Clique em <strong>Convidar membro</strong>.</li><li>Informe e-mail, papel (admin/gerente/vendedor) e squad opcional.</li><li>O convite é enviado por e-mail (Resend) e expira em 7 dias.</li><li>Ao aceitar, o usuário entra automaticamente na organização com permissões iniciais do papel.</li></ol><p><strong>Dica:</strong> ajuste permissões granulares depois em <em>Equipe → Permissões</em>.</p>', NULL, '{}', true, 4, 0, 0, 0, NULL, NULL, '2026-04-25 10:59:40.258469+00', '2026-04-25 10:59:40.258469+00', '2026-04-25 10:59:40.258469+00') ON CONFLICT DO NOTHING;
INSERT INTO public.help_articles VALUES ('eef5ed79-a84d-4c4e-90ef-c66b27082c8e', '474be65b-20db-4290-ade4-c0cb5d5ad491', 'primeira-conexao-whatsapp', 'Conectando seu primeiro WhatsApp', 'Escaneie o QR Code e comece a receber mensagens no Inbox.', NULL, '<h2>Conectar WhatsApp</h2><ol><li>Acesse <strong>Integrações → WhatsApp</strong>.</li><li>Clique em <strong>Nova conexão</strong> e escolha o provedor (Evolution Go é o padrão).</li><li>Escaneie o QR Code com o WhatsApp do celular.</li><li>Aguarde o status mudar para <strong>Conectado</strong>.</li><li>Direcione a conexão para um <em>setor</em> ou <em>squad</em> para começar a receber leads.</li></ol><p>Mensagens recebidas aparecem automaticamente no <strong>Inbox</strong>.</p>', NULL, '{}', true, 5, 0, 0, 0, NULL, NULL, '2026-04-25 10:59:40.258469+00', '2026-04-25 10:59:40.258469+00', '2026-04-25 10:59:40.258469+00') ON CONFLICT DO NOTHING;
INSERT INTO public.help_articles VALUES ('6b04213f-fac7-4c20-ac6e-d0aab9416ca5', 'a961fff4-8c95-4b53-88d3-6e3c0945fc9a', 'criar-etapas-pipeline', 'Configurando etapas do Pipeline', 'Crie, renomeie e reordene etapas por produto.', NULL, '<h2>Editar etapas</h2><ol><li>Vá em <strong>Produtos → [seu produto] → Pipeline</strong>.</li><li>Clique em <strong>Adicionar etapa</strong>.</li><li>Defina nome, cor e tipo (ativa, ganha, perdida).</li><li>Arraste para reordenar.</li></ol><p>Etapas marcadas como <strong>ganha</strong> ou <strong>perdida</strong> finalizam o lead automaticamente.</p>', NULL, '{}', true, 2, 1, 0, 0, NULL, NULL, '2026-04-25 10:59:40.258469+00', '2026-04-27 18:37:48.811815+00', '2026-04-25 10:59:40.258469+00') ON CONFLICT DO NOTHING;
INSERT INTO public.help_articles VALUES ('a73f72f9-08a9-4458-8a2f-0ef2f2a2ae70', '474be65b-20db-4290-ade4-c0cb5d5ad491', 'tour-da-plataforma', 'Tour rápido pela plataforma', 'Conheça as áreas principais: Inbox, Pipeline, Leads, Produtos, IA e Configurações.', NULL, '<h2>Áreas principais</h2><ul><li><strong>Inbox</strong>: central de atendimento omnichannel (WhatsApp, site, Instagram, Facebook).</li><li><strong>Pipeline</strong>: kanban de vendas com etapas e automações.</li><li><strong>Leads</strong>: base de contatos qualificados com histórico, BANT e auditoria.</li><li><strong>Produtos</strong>: catálogo de produtos/serviços com squads e regras de comissão.</li><li><strong>IA</strong>: agentes autônomos, copiloto e materiais de treinamento.</li><li><strong>Integrações</strong>: WhatsApp, Sankhya, Cakto, formulários, webhooks.</li></ul><p>Use o menu lateral para navegar e o ícone de ajuda no topo para abrir esta central a qualquer momento.</p>', NULL, '{}', true, 3, 1, 0, 0, NULL, NULL, '2026-04-25 10:59:40.258469+00', '2026-04-29 18:09:39.453103+00', '2026-04-25 10:59:40.258469+00') ON CONFLICT DO NOTHING;
INSERT INTO public.help_articles VALUES ('7c3ad074-f735-47e6-94f4-8c7e7772cda7', 'a961fff4-8c95-4b53-88d3-6e3c0945fc9a', 'qualificacao-bant', 'Qualificação BANT', 'Use o framework BANT (Budget, Authority, Need, Timing) para qualificar leads.', NULL, '<h2>Framework BANT</h2><p>O BANT é composto por 4 pilares com micro-perguntas guiadas:</p><ul><li><strong>Budget</strong> (orçamento): o lead tem verba?</li><li><strong>Authority</strong> (autoridade): é o decisor?</li><li><strong>Need</strong> (necessidade): qual a dor?</li><li><strong>Timing</strong> (momento): quando pretende decidir?</li></ul><p>Acesse pela aba <strong>Qualificação</strong> dentro do detalhe do lead. O score é calculado automaticamente conforme as respostas.</p>', NULL, '{}', true, 3, 0, 0, 0, NULL, NULL, '2026-04-25 10:59:40.258469+00', '2026-04-25 10:59:40.258469+00', '2026-04-25 10:59:40.258469+00') ON CONFLICT DO NOTHING;
INSERT INTO public.help_articles VALUES ('350f86af-0c94-41a6-8d24-0d29b600f784', 'a961fff4-8c95-4b53-88d3-6e3c0945fc9a', 'planos-precos', 'Planos e preços do produto', 'Cadastre múltiplos planos e use no Pipeline para fechar negócios.', NULL, '<h2>Cadastro de planos</h2><ol><li>Em <strong>Produtos → [produto] → Planos</strong>, clique em <strong>Novo plano</strong>.</li><li>Defina nome, valor, recorrência e descrição.</li><li>Salve. Os planos ficam disponíveis no card do lead para selecionar valor da negociação.</li></ol><p>O valor selecionado vira base para cálculo de <strong>comissão</strong> automática.</p>', NULL, '{}', true, 4, 0, 0, 0, NULL, NULL, '2026-04-25 10:59:40.258469+00', '2026-04-25 10:59:40.258469+00', '2026-04-25 10:59:40.258469+00') ON CONFLICT DO NOTHING;
INSERT INTO public.help_articles VALUES ('06a17647-2d35-4577-b18b-f6ea4d204b91', 'a961fff4-8c95-4b53-88d3-6e3c0945fc9a', 'distribuicao-leads', 'Distribuição automática (Bizon Auto Dispatch)', 'Round-robin, menos ocupado ou performance — escolha a estratégia.', NULL, '<h2>Como funciona</h2><p>Quando um lead chega, o sistema escolhe automaticamente o vendedor com base na configuração do squad:</p><ul><li><strong>Round-robin</strong>: distribui em rodízio.</li><li><strong>Menos ocupado</strong>: atribui a quem tem menos leads ativos.</li><li><strong>Performance</strong>: prioriza top performers.</li></ul><p>Vendedores precisam estar com status <strong>Online</strong> para receber. Caso ninguém esteja, o lead vai para a fila (<em>lead_queue</em>) e é distribuído quando alguém ficar disponível.</p>', NULL, '{}', true, 7, 0, 0, 0, NULL, NULL, '2026-04-25 10:59:40.258469+00', '2026-04-25 10:59:40.258469+00', '2026-04-25 10:59:40.258469+00') ON CONFLICT DO NOTHING;
INSERT INTO public.help_articles VALUES ('54a57ce1-a09b-4c86-94b7-2c3101a48b86', '36efc791-7fa3-49f2-9305-919af68e7db7', 'visao-geral-inbox', 'Visão geral do Inbox', 'Central omnichannel para WhatsApp, site, Instagram e Facebook.', NULL, '<h2>O Inbox</h2><p>O Inbox unifica conversas de todos os canais conectados. Você vê em uma lista única quem está aguardando, quem está em atendimento e o histórico completo.</p><h3>Filtros principais</h3><ul><li><strong>Aguardando</strong>: ainda sem atendente.</li><li><strong>Meus</strong>: conversas atribuídas a você.</li><li><strong>Setor</strong>: conversas do seu setor.</li><li><strong>Finalizados</strong>: encerrados.</li></ul>', NULL, '{}', true, 1, 0, 0, 0, NULL, NULL, '2026-04-25 10:59:40.258469+00', '2026-04-25 10:59:40.258469+00', '2026-04-25 10:59:40.258469+00') ON CONFLICT DO NOTHING;
INSERT INTO public.help_articles VALUES ('20aa3fc5-9b11-47fd-bacc-f852e0daf054', '36efc791-7fa3-49f2-9305-919af68e7db7', 'enviar-mensagens-midia', 'Enviando mensagens, áudios e arquivos', 'Texto, emojis, áudios gravados, fotos, documentos e respostas rápidas.', NULL, '<h2>Recursos de envio</h2><ul><li>Texto com formatação (negrito, itálico).</li><li>Emojis e GIFs.</li><li>Gravação de áudio direta no navegador.</li><li>Anexos: imagens, PDFs, documentos.</li><li><strong>Respostas rápidas</strong>: digite "/" para inserir templates salvos.</li></ul>', NULL, '{}', true, 3, 0, 0, 0, NULL, NULL, '2026-04-25 10:59:40.258469+00', '2026-04-25 10:59:40.258469+00', '2026-04-25 10:59:40.258469+00') ON CONFLICT DO NOTHING;
INSERT INTO public.help_articles VALUES ('847b0553-757c-4023-ab2f-b93ea151537c', '36efc791-7fa3-49f2-9305-919af68e7db7', 'acoes-mensagem', 'Editar, apagar, responder e encaminhar', 'Ações avançadas em mensagens já enviadas.', NULL, '<h2>Ações disponíveis</h2><ul><li><strong>Responder</strong>: cita a mensagem original.</li><li><strong>Editar</strong>: corrige o texto (sincroniza com o WhatsApp).</li><li><strong>Apagar</strong>: remove para todos.</li><li><strong>Encaminhar</strong>: envia para outra conversa.</li><li><strong>Favoritar</strong>: marca como importante.</li></ul>', NULL, '{}', true, 4, 0, 0, 0, NULL, NULL, '2026-04-25 10:59:40.258469+00', '2026-04-25 10:59:40.258469+00', '2026-04-25 10:59:40.258469+00') ON CONFLICT DO NOTHING;
INSERT INTO public.help_articles VALUES ('faf03f85-15f6-4608-94a3-b3c024e232a3', '36efc791-7fa3-49f2-9305-919af68e7db7', 'reativar-com-ia', 'Reativar lead com IA', 'Botão "Chamar com IA" envia mensagem personalizada para reengajar.', NULL, '<h2>Chamar com IA</h2><p>No detalhe da conversa, clique no ícone <strong>raio (Zap)</strong>. A IA analisa o histórico do lead e gera uma mensagem de reativação personalizada (ex.: lead frio há 7 dias). Você revisa e envia.</p><p>Recurso disponível para administradores e gerentes.</p>', NULL, '{}', true, 5, 0, 0, 0, NULL, NULL, '2026-04-25 10:59:40.258469+00', '2026-04-25 10:59:40.258469+00', '2026-04-25 10:59:40.258469+00') ON CONFLICT DO NOTHING;
INSERT INTO public.help_articles VALUES ('60dd8854-ac89-49c2-97f7-ec602dd81e43', '36efc791-7fa3-49f2-9305-919af68e7db7', 'transferir-conversa', 'Transferindo conversas entre setores', 'Mude o setor responsável sem perder o histórico.', NULL, '<h2>Como transferir</h2><ol><li>Na conversa, clique em <strong>Transferir</strong>.</li><li>Escolha setor de destino e (opcional) atendente específico.</li><li>Adicione observação para o próximo atendente.</li></ol><p>O histórico completo segue junto.</p>', NULL, '{}', true, 6, 0, 0, 0, NULL, NULL, '2026-04-25 10:59:40.258469+00', '2026-04-25 10:59:40.258469+00', '2026-04-25 10:59:40.258469+00') ON CONFLICT DO NOTHING;
INSERT INTO public.help_articles VALUES ('edf84d0c-2455-4d58-a29c-1dde1b036356', '36efc791-7fa3-49f2-9305-919af68e7db7', 'agendamentos-pelo-inbox', 'Agendando reuniões pelo Inbox', 'Crie eventos no calendário direto da conversa.', NULL, '<h2>Agendar</h2><ol><li>Na conversa, clique em <strong>Agendar</strong>.</li><li>Escolha data, hora, duração e tipo (reunião, ligação, visita).</li><li>O lead recebe confirmação automática.</li><li>O evento aparece no <strong>Calendário</strong> do vendedor.</li></ol>', NULL, '{}', true, 7, 0, 0, 0, NULL, NULL, '2026-04-25 10:59:40.258469+00', '2026-04-25 10:59:40.258469+00', '2026-04-25 10:59:40.258469+00') ON CONFLICT DO NOTHING;
INSERT INTO public.help_articles VALUES ('dbbb2a43-60a1-4782-a5be-8c0840bb18a7', 'b4a910b5-cfd3-4a3d-a003-85ea8d7a7e73', 'o-que-sao-agentes-ia', 'O que são Agentes de IA', 'Atendentes virtuais autônomos que conversam, qualificam, agendam e movem leads no CRM.', NULL, '<h2>Agentes de IA</h2><p>São atendentes virtuais conectados aos canais (WhatsApp, site, Instagram) capazes de executar até <strong>18 ações reais no CRM</strong> via Tool Calling: qualificar leads (BANT), mover entre etapas, criar tarefas, agendar reuniões, transferir para humano, etc.</p><p>Cada agente tem personalidade, base de conhecimento (materiais de treinamento) e canais autorizados.</p>', NULL, '{}', true, 1, 0, 0, 0, NULL, NULL, '2026-04-25 10:59:40.258469+00', '2026-04-25 10:59:40.258469+00', '2026-04-25 10:59:40.258469+00') ON CONFLICT DO NOTHING;
INSERT INTO public.help_articles VALUES ('ed51e6de-00ea-4dbd-b1f0-27900246ae0e', '36efc791-7fa3-49f2-9305-919af68e7db7', 'assumir-conversa', 'Assumir uma conversa', 'Como pegar uma conversa da fila e iniciar atendimento.', NULL, '<h2>Manual Pickup</h2><ol><li>No Inbox, abra a aba <strong>Aguardando</strong>.</li><li>Clique em uma conversa e em <strong>Assumir</strong>.</li><li>A conversa fica travada para você (lock) — outros não podem abrir.</li><li>Para devolver à fila, use <strong>Liberar</strong>.</li></ol>', NULL, '{}', true, 2, 1, 0, 0, NULL, NULL, '2026-04-25 10:59:40.258469+00', '2026-04-27 18:38:02.871672+00', '2026-04-25 10:59:40.258469+00') ON CONFLICT DO NOTHING;
INSERT INTO public.help_articles VALUES ('17bb61ea-73af-4293-89b6-65278c7174f6', 'a961fff4-8c95-4b53-88d3-6e3c0945fc9a', 'transferir-leads', 'Transferindo leads entre vendedores', 'Faça transferências documentadas com motivo e auditoria.', NULL, '<h2>Transferência de carteira</h2><ol><li>No card do lead, clique nos 3 pontos → <strong>Transferir</strong>.</li><li>Escolha o novo vendedor ou squad.</li><li>Informe o motivo (obrigatório para auditoria).</li><li>Confirme.</li></ol><p>A transferência é registrada em <em>lead_notes</em> com data, autor e motivo.</p>', NULL, '{}', true, 6, 1, 0, 0, NULL, NULL, '2026-04-25 10:59:40.258469+00', '2026-04-29 18:09:49.443269+00', '2026-04-25 10:59:40.258469+00') ON CONFLICT DO NOTHING;
INSERT INTO public.help_articles VALUES ('519643e5-47a8-484b-a128-6cb692349a43', 'b4a910b5-cfd3-4a3d-a003-85ea8d7a7e73', 'criar-agente-ia', 'Criando seu primeiro agente', 'Configure nome, personalidade, canais e base de conhecimento.', NULL, '<h2>Passo a passo</h2><ol><li>Acesse <strong>IA → Agentes → Novo agente</strong>.</li><li>Defina nome, persona (ex.: SDR consultivo) e tom de voz.</li><li>Selecione o produto vinculado.</li><li>Habilite canais: WhatsApp, Webchat, Instagram, Facebook, Funil, Widget.</li><li>Anexe materiais de treinamento (PDF, DOCX, links).</li><li>Salve e teste no <strong>Playground</strong>.</li></ol>', NULL, '{}', true, 2, 0, 0, 0, NULL, NULL, '2026-04-25 10:59:40.258469+00', '2026-04-25 10:59:40.258469+00', '2026-04-25 10:59:40.258469+00') ON CONFLICT DO NOTHING;
INSERT INTO public.help_articles VALUES ('9ef4be3a-9607-48af-9355-4a3664a767de', 'b4a910b5-cfd3-4a3d-a003-85ea8d7a7e73', 'treinamento-materiais', 'Treinando o agente com materiais', 'Faça upload de PDFs, DOCX, sites e textos livres.', NULL, '<h2>Materiais de treinamento</h2><ul><li><strong>Documentos</strong>: PDF, DOCX, TXT.</li><li><strong>Sites</strong>: URL é processada via Firecrawl.</li><li><strong>Texto livre</strong>: cole conteúdo direto.</li><li><strong>FAQ</strong>: perguntas e respostas estruturadas.</li></ul><p>O conteúdo é processado, dividido em chunks e indexado para busca semântica (RAG).</p>', NULL, '{}', true, 3, 0, 0, 0, NULL, NULL, '2026-04-25 10:59:40.258469+00', '2026-04-25 10:59:40.258469+00', '2026-04-25 10:59:40.258469+00') ON CONFLICT DO NOTHING;
INSERT INTO public.help_articles VALUES ('bbf88192-a48f-4c14-a739-8ef84bd408c5', 'b4a910b5-cfd3-4a3d-a003-85ea8d7a7e73', 'transicao-entre-agentes', 'Transição autônoma entre agentes', 'Use o bloco "ai_takeover" para trocar de agente conforme contexto.', NULL, '<h2>Como funciona</h2><p>Em fluxos de captura, o bloco <strong>ai_takeover</strong> permite que a IA escolha autonomamente trocar para outro agente (ex.: do SDR para o Closer ao detectar lead qualificado).</p><p>Configure regras de transição com gatilhos baseados em score, intenção ou palavras-chave.</p>', NULL, '{}', true, 4, 0, 0, 0, NULL, NULL, '2026-04-25 10:59:40.258469+00', '2026-04-25 10:59:40.258469+00', '2026-04-25 10:59:40.258469+00') ON CONFLICT DO NOTHING;
INSERT INTO public.help_articles VALUES ('45fac821-ca1d-4389-8e51-cb3fd53759f4', 'b4a910b5-cfd3-4a3d-a003-85ea8d7a7e73', 'copiloto-vendas', 'Copiloto de Vendas', 'Sugestões em tempo real para o vendedor durante a conversa.', NULL, '<h2>O Copiloto</h2><p>No Inbox, o Copiloto sugere respostas estratégicas em formato de 3 partes:</p><ol><li><strong>O que ele quis dizer</strong>: análise da intenção.</li><li><strong>O que responder</strong>: mensagem sugerida.</li><li><strong>Por que</strong>: justificativa estratégica.</li></ol><p>Use SPIN Selling como framework consultivo padrão.</p>', NULL, '{}', true, 5, 0, 0, 0, NULL, NULL, '2026-04-25 10:59:40.258469+00', '2026-04-25 10:59:40.258469+00', '2026-04-25 10:59:40.258469+00') ON CONFLICT DO NOTHING;
INSERT INTO public.help_articles VALUES ('180ebe4a-fa18-429b-9dc0-c31f83a60d43', 'b4a910b5-cfd3-4a3d-a003-85ea8d7a7e73', 'agendamento-autonomo-ia', 'Agendamento autônomo pela IA', 'Agente consulta agenda real e marca reuniões sozinho.', NULL, '<h2>Booking automatizado</h2><p>O agente consulta a disponibilidade real dos vendedores (configurada em <em>Agendamentos</em>), oferece horários ao lead e cria o evento no calendário ao confirmar.</p><p>Os horários oferecidos ficam persistidos no metadata da mensagem para evitar loops.</p>', NULL, '{}', true, 6, 0, 0, 0, NULL, NULL, '2026-04-25 10:59:40.258469+00', '2026-04-25 10:59:40.258469+00', '2026-04-25 10:59:40.258469+00') ON CONFLICT DO NOTHING;
INSERT INTO public.help_articles VALUES ('ae2ed4bb-5abb-4243-b00a-0559ebfadae9', 'b4a910b5-cfd3-4a3d-a003-85ea8d7a7e73', 'cadencia-outreach', 'Cadência de Outreach (Follow-up)', 'Envios automatizados escalonados para reativar leads frios.', NULL, '<h2>Cadência</h2><p>Configure sequências de mensagens (dia 1, dia 3, dia 7…) que a IA envia automaticamente para leads que pararam de responder.</p><p>Os disparos respeitam <strong>horário comercial</strong> e timezone da organização.</p>', NULL, '{}', true, 7, 0, 0, 0, NULL, NULL, '2026-04-25 10:59:40.258469+00', '2026-04-25 10:59:40.258469+00', '2026-04-25 10:59:40.258469+00') ON CONFLICT DO NOTHING;
INSERT INTO public.help_articles VALUES ('c6fa2ebd-9755-4174-b2fc-f8fd3c8338db', 'b4a910b5-cfd3-4a3d-a003-85ea8d7a7e73', 'agentes-de-voz', 'Agentes de Voz', 'Atendentes que conversam por ligação telefônica.', NULL, '<h2>Voice Agents</h2><p>Disponível em planos com o recurso ativado. Integração com Twilio (telefonia) e ElevenLabs (voz natural).</p><p>Configure persona, script e disparos de chamada (recepção e ativa).</p>', NULL, '{}', true, 8, 0, 0, 0, NULL, NULL, '2026-04-25 10:59:40.258469+00', '2026-04-25 10:59:40.258469+00', '2026-04-25 10:59:40.258469+00') ON CONFLICT DO NOTHING;
INSERT INTO public.help_articles VALUES ('6f5c7fb1-d44b-433b-ab99-f4390b3df7fd', '15e89367-dcca-43e0-a642-16bd2c6ba146', 'whatsapp-evolution', 'WhatsApp via Evolution Go', 'Provedor padrão multi-instância gerenciado pelo Super Admin.', NULL, '<h2>Evolution Go</h2><p>Servidor configurado uma única vez no painel Super Admin. Cada organização cria suas próprias instâncias e escaneia o QR Code.</p><p>Suporta múltiplas conexões por organização, com direcionamento por setor/squad.</p>', NULL, '{}', true, 1, 0, 0, 0, NULL, NULL, '2026-04-25 10:59:40.258469+00', '2026-04-25 10:59:40.258469+00', '2026-04-25 10:59:40.258469+00') ON CONFLICT DO NOTHING;
INSERT INTO public.help_articles VALUES ('32ca5e73-e919-4c28-859a-387cb538e103', '15e89367-dcca-43e0-a642-16bd2c6ba146', 'whatsapp-isichat-botconversa', 'WhatsApp via IsiChat e BotConversa', 'Provedores alternativos para WhatsApp.', NULL, '<h2>Provedores alternativos</h2><ul><li><strong>IsiChat</strong>: token configurado nos secrets.</li><li><strong>BotConversa</strong>: API key + workspace.</li></ul><p>Ambos seguem o mesmo fluxo: criar conexão → escanear QR → vincular a setor.</p>', NULL, '{}', true, 2, 0, 0, 0, NULL, NULL, '2026-04-25 10:59:40.258469+00', '2026-04-25 10:59:40.258469+00', '2026-04-25 10:59:40.258469+00') ON CONFLICT DO NOTHING;
INSERT INTO public.help_articles VALUES ('ea77e2ad-1c41-49ed-b70c-62065635f26b', '15e89367-dcca-43e0-a642-16bd2c6ba146', 'sankhya-erp', 'Integração com Sankhya ERP', 'Sincronização bidirecional de parceiros, produtos e pedidos.', NULL, '<h2>Sankhya</h2><p>Sincroniza:</p><ul><li><strong>TGFPAR</strong>: parceiros (clientes/fornecedores).</li><li><strong>TGFPRO</strong>: produtos.</li><li><strong>Pedidos</strong>: criação a partir de deals fechados.</li></ul><p>Configure credenciais em <strong>Integrações → Sankhya</strong>.</p>', NULL, '{}', true, 3, 0, 0, 0, NULL, NULL, '2026-04-25 10:59:40.258469+00', '2026-04-25 10:59:40.258469+00', '2026-04-25 10:59:40.258469+00') ON CONFLICT DO NOTHING;
INSERT INTO public.help_articles VALUES ('00a23931-6fca-4089-bc49-bdf064f11af7', '15e89367-dcca-43e0-a642-16bd2c6ba146', 'cakto-pagamentos', 'Integração com Cakto', 'Receba notificações de pagamentos e mapeie ofertas a produtos.', NULL, '<h2>Cakto</h2><ol><li>No painel Cakto, configure o webhook para a URL fornecida em <strong>Integrações → Cakto</strong>.</li><li>Mapeie cada <em>offer_id</em> da Cakto a um produto da plataforma.</li><li>Pagamentos aprovados criam/atualizam leads e disparam automações.</li></ol>', NULL, '{}', true, 4, 0, 0, 0, NULL, NULL, '2026-04-25 10:59:40.258469+00', '2026-04-25 10:59:40.258469+00', '2026-04-25 10:59:40.258469+00') ON CONFLICT DO NOTHING;
INSERT INTO public.help_articles VALUES ('4ce4aed3-fb4d-410f-b746-20e857989007', '15e89367-dcca-43e0-a642-16bd2c6ba146', 'facebook-lead-ads', 'Facebook Lead Ads', 'Receba leads do Facebook direto no CRM.', NULL, '<h2>Facebook Lead Ads</h2><ol><li>Conecte sua conta do Facebook Business em <strong>Integrações → Facebook</strong>.</li><li>Escolha as páginas e formulários a sincronizar.</li><li>Leads chegam automaticamente no Inbox e Pipeline com UTMs preservadas.</li></ol>', NULL, '{}', true, 5, 0, 0, 0, NULL, NULL, '2026-04-25 10:59:40.258469+00', '2026-04-25 10:59:40.258469+00', '2026-04-25 10:59:40.258469+00') ON CONFLICT DO NOTHING;
INSERT INTO public.help_articles VALUES ('ef546dac-7a8e-4d79-b9ea-bdeb8688cc54', '15e89367-dcca-43e0-a642-16bd2c6ba146', 'formularios-publicos', 'Formulários públicos', 'Crie formulários em wizard estilo Typeform e capture leads.', NULL, '<h2>Formulários</h2><ol><li>Vá em <strong>Captura → Formulários → Novo</strong>.</li><li>Adicione perguntas (texto, múltipla escolha, telefone, e-mail).</li><li>Publique e compartilhe a URL pública (<code>/f/:slug</code>).</li><li>Cada submissão vira lead no CRM.</li></ol>', NULL, '{}', true, 6, 0, 0, 0, NULL, NULL, '2026-04-25 10:59:40.258469+00', '2026-04-25 10:59:40.258469+00', '2026-04-25 10:59:40.258469+00') ON CONFLICT DO NOTHING;
INSERT INTO public.help_articles VALUES ('5604ddf4-af4e-4c54-852b-6701edcd4c01', '15e89367-dcca-43e0-a642-16bd2c6ba146', 'funis-captura', 'Funis de captura', 'Sequências interativas com IA para qualificar visitantes do site.', NULL, '<h2>Funis estratégicos</h2><p>Crie funis arrastando blocos (pergunta, IA, agendamento, condicional). Instale via <code>funnel-widget.js</code> no seu site.</p><p>Use <strong>Criar com IA</strong> para gerar funis completos a partir de um prompt de texto.</p>', NULL, '{}', true, 7, 0, 0, 0, NULL, NULL, '2026-04-25 10:59:40.258469+00', '2026-04-25 10:59:40.258469+00', '2026-04-25 10:59:40.258469+00') ON CONFLICT DO NOTHING;
INSERT INTO public.help_articles VALUES ('37d4a82a-56e9-4f65-87c8-c72036efe8a7', '15e89367-dcca-43e0-a642-16bd2c6ba146', 'webhooks', 'Central de Webhooks', 'Receba e envie eventos para sistemas externos.', NULL, '<h2>Webhooks</h2><ul><li><strong>Entrada</strong>: cada webhook tem URL única; mapeie campos do payload para campos do lead.</li><li><strong>Saída</strong>: dispare eventos (lead criado, deal fechado etc.) para Zapier, n8n ou sua API.</li></ul>', NULL, '{}', true, 8, 0, 0, 0, NULL, NULL, '2026-04-25 10:59:40.258469+00', '2026-04-25 10:59:40.258469+00', '2026-04-25 10:59:40.258469+00') ON CONFLICT DO NOTHING;
INSERT INTO public.help_articles VALUES ('f3e5a996-8717-4861-899e-9044ace2eae0', '15e89367-dcca-43e0-a642-16bd2c6ba146', 'resend-emails', 'E-mails transacionais (Resend)', 'Convites, notificações e disparos automatizados.', NULL, '<h2>Resend</h2><p>API key configurada nos secrets. A plataforma usa para: convites de equipe, recuperação de senha, notificações de leads, cadências de e-mail e relatórios.</p>', NULL, '{}', true, 9, 0, 0, 0, NULL, NULL, '2026-04-25 10:59:40.258469+00', '2026-04-25 10:59:40.258469+00', '2026-04-25 10:59:40.258469+00') ON CONFLICT DO NOTHING;
INSERT INTO public.help_articles VALUES ('58517fe1-014e-4b6f-84ad-cdc125659f3c', '832cc6a0-567d-45df-8c29-23d1e5e10215', 'permissoes-granulares', 'Permissões granulares', 'Controle fino do que cada usuário pode ver e fazer.', NULL, '<h2>Permissões por usuário</h2><p>Em <strong>Equipe → [usuário] → Permissões</strong>, controle:</p><ul><li>Ver conversas de outros usuários/setores.</li><li>Acessar Pipeline, Dashboard, Inbox, Grupos.</li><li>Gerenciar carteira de clientes.</li><li>Ver todos os cards do Kanban.</li><li>Modo de visualização de agendamentos (todos/meus).</li></ul>', NULL, '{}', true, 7, 0, 0, 0, NULL, NULL, '2026-04-25 10:59:40.258469+00', '2026-04-25 10:59:40.258469+00', '2026-04-25 10:59:40.258469+00') ON CONFLICT DO NOTHING;
INSERT INTO public.help_articles VALUES ('4406ef3c-1520-44b7-861a-555d728412b9', '832cc6a0-567d-45df-8c29-23d1e5e10215', 'setores-squads', 'Setores e Squads', 'Organize a equipe por departamento e por time de vendas.', NULL, '<h2>Setores vs Squads</h2><ul><li><strong>Setores</strong>: agrupam atendimento (Comercial, Suporte, Financeiro). Conexões de WhatsApp são vinculadas a setores.</li><li><strong>Squads</strong>: times de vendas vinculados a um produto. Recebem leads via distribuição automática.</li></ul>', NULL, '{}', true, 8, 0, 0, 0, NULL, NULL, '2026-04-25 10:59:40.258469+00', '2026-04-25 10:59:40.258469+00', '2026-04-25 10:59:40.258469+00') ON CONFLICT DO NOTHING;
INSERT INTO public.help_articles VALUES ('adc934aa-fcc9-4f4f-a820-7ba293b727d3', '832cc6a0-567d-45df-8c29-23d1e5e10215', 'dashboard-metricas', 'Dashboard e métricas', 'Acompanhe vendas, conversões e performance da equipe.', NULL, '<h2>Dashboard</h2><p>Métricas principais: leads novos, taxa de conversão por etapa, tempo médio de resposta, vendas por vendedor, faturamento por produto e ranking da equipe.</p><p>Filtre por período, produto, squad e canal de origem.</p>', NULL, '{}', true, 9, 0, 0, 0, NULL, NULL, '2026-04-25 10:59:40.258469+00', '2026-04-25 10:59:40.258469+00', '2026-04-25 10:59:40.258469+00') ON CONFLICT DO NOTHING;
INSERT INTO public.help_articles VALUES ('f4acda84-c42c-4518-acbd-863b6704a23e', '832cc6a0-567d-45df-8c29-23d1e5e10215', 'central-notificacoes-admin', 'Central de Notificações', 'Envie comunicados em massa para sua equipe.', NULL, '<h2>Notificações</h2><p>Em <strong>Admin → Notificações</strong>, envie comunicados:</p><ul><li>Para toda a organização.</li><li>Por produto.</li><li>Por squad ou setor.</li><li>Para usuários específicos.</li></ul>', NULL, '{}', true, 10, 0, 0, 0, NULL, NULL, '2026-04-25 10:59:40.258469+00', '2026-04-25 10:59:40.258469+00', '2026-04-25 10:59:40.258469+00') ON CONFLICT DO NOTHING;
INSERT INTO public.help_articles VALUES ('f1a049e0-67d6-4924-8e5d-5b558ac7318a', 'a961fff4-8c95-4b53-88d3-6e3c0945fc9a', 'introducao-pipeline', 'Introdução ao Pipeline', 'Como funciona o kanban de vendas, etapas e movimentação de leads.', NULL, '<h2>O que é o Pipeline</h2><p>O Pipeline é o kanban visual onde você acompanha cada lead pelas etapas da venda (ex.: Novo → Qualificado → Proposta → Fechado).</p><h3>Funcionamento</h3><ul><li>Cada produto pode ter um pipeline próprio com etapas customizadas.</li><li>Arraste o card do lead entre colunas para registrar o avanço.</li><li>Cada movimentação fica registrada no histórico (lead_stage_history) para auditoria.</li><li>Etapas podem ter automações (mensagens, tarefas, notificações).</li></ul>', NULL, '{}', true, 1, 3, 0, 0, NULL, NULL, '2026-04-25 10:59:40.258469+00', '2026-04-25 12:59:30.937592+00', '2026-04-25 10:59:40.258469+00') ON CONFLICT DO NOTHING;
INSERT INTO public.help_articles VALUES ('37bd327f-3d89-45da-b2a9-6ea2650c2fad', 'a961fff4-8c95-4b53-88d3-6e3c0945fc9a', 'comissoes', 'Como funcionam as comissões', 'Regras de comissão por produto, vendedor e percentual ou valor fixo.', NULL, '<h2>Configurar comissões</h2><ol><li>Vá em <strong>Produtos → [produto] → Comissões</strong>.</li><li>Crie uma regra padrão (aplicada a todos) ou por vendedor.</li><li>Escolha tipo: <em>percentual</em> ou <em>valor fixo</em>.</li><li>Defina limites mínimo e máximo (opcional).</li></ol><p>Quando um deal é fechado, a comissão é calculada e registrada na tabela <em>commissions</em> com status <strong>pendente</strong> até aprovação.</p>', NULL, '{}', true, 5, 1, 0, 0, NULL, NULL, '2026-04-25 10:59:40.258469+00', '2026-04-27 18:37:38.634738+00', '2026-04-25 10:59:40.258469+00') ON CONFLICT DO NOTHING;
INSERT INTO public.platform_plans VALUES ('fbfb642e-f5f5-4273-85e7-1d13409b6914', 'Pro', 'pro', 'Para empresas em crescimento com múltiplos canais', true, true, false, 2, 297.00, 2970.00, 7, 5, 10, 3, 5, 10, 5000, 15000, 300000, true, true, true, true, true, true, true, true, true, true, true, true, true, false, true, true, true, true, '{}', '2026-04-24 18:51:30.676979+00', '2026-04-24 18:51:30.676979+00', NULL, NULL, NULL, NULL) ON CONFLICT DO NOTHING;
INSERT INTO public.platform_plans VALUES ('f9bbda40-98fc-4cef-9fc1-1ca6c257c244', 'Enterprise', 'enterprise', 'Para operações de grande porte com IA avançada', true, true, false, 3, 997.00, 9970.00, 14, 10, 50, 10, 20, 50, 50000, 100000, 2000000, true, true, true, true, true, true, true, true, true, true, true, true, true, true, true, true, true, true, '{}', '2026-04-24 18:51:30.676979+00', '2026-04-24 18:51:30.676979+00', NULL, NULL, NULL, NULL) ON CONFLICT DO NOTHING;
INSERT INTO public.platform_plans VALUES ('2fb688d8-1071-4ec7-bc6c-4592f014982a', 'Starter', 'starter', 'Para times pequenos começando agora', true, true, true, 1, 97.00, 970.00, 7, 3, 2, 1, 2, 3, 500, 2000, 50000, true, false, false, false, true, true, false, true, true, false, false, false, false, false, false, false, true, false, '{}', '2026-04-24 18:51:30.676979+00', '2026-04-24 19:27:57.970784+00', '#', NULL, NULL, NULL) ON CONFLICT DO NOTHING;
INSERT INTO public.platform_plans VALUES ('64f5a174-32e5-4a2a-b1ed-23e7991f4cde', 'Trial', 'trial', 'Avaliação gratuita por 7 dias com recursos essenciais', true, true, true, 0, 0.00, 0.00, 7, 3, 3, 1, 2, 3, 200, 500, 50000, true, false, false, false, true, true, false, true, true, false, false, false, false, false, false, false, true, false, '{}', '2026-05-01 13:28:36.920182+00', '2026-05-01 13:28:36.920182+00', NULL, NULL, NULL, NULL) ON CONFLICT DO NOTHING;
