export type ConnectionType = 'evolution' | 'meta_whatsapp' | 'instagram';

export interface OrchestratorToolConfig {
  routing_products?: string[];
  routing_agents?: string[];
  orchestrator_product_context?: Record<string, { summary?: string; source_updated_at?: string; synced_at?: string }>;
  orchestrator_inactivity_hours?: number;
  followup_route_hours?: number;
}

export interface FollowupRouteLock {
  agent_id: string;
  product_id: string | null;
  queue_id: string | null;
  created_at: string;
  expires_at: string;
}

export interface OrchestratorRuntimeConfig {
  enabled: boolean;
  config: any | null;
  agent: any | null;
  toolConfig: OrchestratorToolConfig;
  channelAllowed: boolean;
  connectionType: ConnectionType | null;
  connectionId: string | null;
}

const ACTIVE_PRODUCT_STATUSES = new Set(['draft', 'review', 'published']);

export function isProductStatusRoutable(status: string | null | undefined): boolean {
  return !status || ACTIVE_PRODUCT_STATUSES.has(status);
}

export function allowedId(value: unknown, id: string): boolean {
  return !Array.isArray(value) || value.includes(id);
}

export function normalizePositiveHours(value: unknown): number | null {
  const parsed = Number(value);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : null;
}

export function getConversationConnection(conversation: any): { type: ConnectionType | null; id: string | null } {
  if (conversation?.evolution_instance_id) return { type: 'evolution', id: conversation.evolution_instance_id };
  if (conversation?.meta_connection_id) return { type: 'meta_whatsapp', id: conversation.meta_connection_id };
  if (conversation?.instagram_connection_id) return { type: 'instagram', id: conversation.instagram_connection_id };
  return { type: null, id: null };
}

export function getValidFollowupRoute(metadata: unknown, now = Date.now()): FollowupRouteLock | null {
  const raw = metadata && typeof metadata === 'object'
    ? (metadata as Record<string, any>).orchestrator_followup_route
    : null;
  if (!raw || typeof raw !== 'object' || !raw.agent_id || !raw.expires_at) return null;
  const expiresAt = new Date(raw.expires_at).getTime();
  if (!Number.isFinite(expiresAt) || expiresAt <= now) return null;
  return {
    agent_id: String(raw.agent_id),
    product_id: raw.product_id ? String(raw.product_id) : null,
    queue_id: raw.queue_id ? String(raw.queue_id) : null,
    created_at: String(raw.created_at || ''),
    expires_at: String(raw.expires_at),
  };
}

export function withoutFollowupRoute(metadata: unknown): Record<string, unknown> {
  const next = metadata && typeof metadata === 'object' ? { ...(metadata as Record<string, unknown>) } : {};
  delete next.orchestrator_followup_route;
  return next;
}

export function shouldResetForInactivity(input: {
  lastOutboundAt: string | null | undefined;
  inactivityHours: unknown;
  hasValidFollowupRoute: boolean;
  assignedAgentActive: boolean;
  humanActive: boolean;
  now?: number;
}): boolean {
  // Humano e follow-up válido são travas fortes. Um especialista ativo mantém
  // a conversa apenas dentro da janela; depois dela a recepção deve poder
  // reclassificar uma nova necessidade do mesmo contato.
  if (input.humanActive || input.hasValidFollowupRoute) return false;
  const hours = normalizePositiveHours(input.inactivityHours);
  if (!hours || !input.lastOutboundAt) return false;
  const last = new Date(input.lastOutboundAt).getTime();
  if (!Number.isFinite(last)) return false;
  return (input.now ?? Date.now()) - last > hours * 60 * 60 * 1000;
}

export async function loadOrchestratorRuntime(
  supabase: any,
  organizationId: string,
  conversation: any,
): Promise<OrchestratorRuntimeConfig> {
  const { data: config } = await supabase
    .from('organization_orchestrator_config')
    .select('*')
    .eq('organization_id', organizationId)
    .maybeSingle();

  if (!config?.is_enabled || !config?.orchestrator_agent_id) {
    return { enabled: false, config: config || null, agent: null, toolConfig: {}, channelAllowed: false, connectionType: null, connectionId: null };
  }

  const { data: agent } = await supabase
    .from('product_agents')
    .select('id, name, agent_type, is_active, additional_prompt, tool_configs, welcome_enabled, welcome_message, quick_menu_mode, quick_menu_intro, quick_menu_options, quick_menu_invalid_message, handoff_outgoing_message, message_signature_enabled')
    .eq('id', config.orchestrator_agent_id)
    .eq('organization_id', organizationId)
    .maybeSingle();

  const connection = getConversationConnection(conversation);
  let channelAllowed = false;
  if (agent?.is_active && agent.agent_type === 'orchestrator' && connection.type && connection.id) {
    const { data: owner } = await supabase
      .from('product_agent_connections')
      .select('id')
      .eq('organization_id', organizationId)
      .eq('agent_id', agent.id)
      .eq('connection_type', connection.type)
      .eq('connection_id', connection.id)
      .eq('is_inbound_owner', true)
      .maybeSingle();
    channelAllowed = !!owner;
  }

  return {
    enabled: !!agent?.is_active && agent.agent_type === 'orchestrator',
    config,
    agent: agent || null,
    toolConfig: (agent?.tool_configs || {}) as OrchestratorToolConfig,
    channelAllowed,
    connectionType: connection.type,
    connectionId: connection.id,
  };
}
