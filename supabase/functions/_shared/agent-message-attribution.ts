// Shared attribution/signature helpers for outbound AI-agent messages.
//
// The LLM must never be asked to write its own signature. We add it after
// generation so the stored Inbox content matches the provider payload and so
// retries can be made idempotent.

export type AgentMessageAttribution = {
  agentId: string | null;
  agentName: string | null;
  signatureEnabled: boolean;
};

const WHATSAPP_TEXT_LIMIT = 4096;

function sanitizeAgentName(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  const name = value
    .replace(/[\r\n\t]+/g, ' ')
    .replace(/[*_~`]+/g, '')
    .replace(/\s{2,}/g, ' ')
    .trim();
  return name || null;
}

type AgentAttributionSource = {
  id?: unknown;
  name?: unknown;
  message_signature_enabled?: unknown;
} | null | undefined;

export function resolveAgentMessageAttribution(agent: AgentAttributionSource): AgentMessageAttribution {
  return {
    agentId: typeof agent?.id === 'string' && agent.id ? agent.id : null,
    agentName: sanitizeAgentName(agent?.name),
    signatureEnabled: agent?.message_signature_enabled === true,
  };
}

export function agentMessageDbFields(attribution: AgentMessageAttribution): {
  ai_agent_id: string | null;
  ai_agent_name_snapshot: string | null;
} {
  return {
    ai_agent_id: attribution.agentId,
    ai_agent_name_snapshot: attribution.agentName,
  };
}

export function hasAgentSignature(text: unknown, agentName: unknown): boolean {
  const content = typeof text === 'string' ? text : '';
  const name = sanitizeAgentName(agentName);
  if (!content || !name) return false;
  return content.trimStart().startsWith(`*${name}:*`);
}

export function applyAgentMessageSignature(
  text: string | null | undefined,
  attribution: AgentMessageAttribution,
  maxLength = WHATSAPP_TEXT_LIMIT,
): string {
  const content = String(text ?? '');
  if (!content.trim() || !attribution.signatureEnabled || !attribution.agentName) {
    return content;
  }
  if (hasAgentSignature(content, attribution.agentName)) return content;

  const prefix = `*${attribution.agentName}:*\n`;
  if (!Number.isFinite(maxLength) || maxLength <= 0) return `${prefix}${content}`;
  if (prefix.length >= maxLength) return prefix.slice(0, maxLength);

  const available = maxLength - prefix.length;
  const body = content.length > available ? content.slice(0, available).trimEnd() : content;
  return `${prefix}${body}`;
}

export function serializeAgentMessageAttribution(attribution: AgentMessageAttribution) {
  return {
    agent_id: attribution.agentId,
    agent_name: attribution.agentName,
    signature_enabled: attribution.signatureEnabled,
  };
}
