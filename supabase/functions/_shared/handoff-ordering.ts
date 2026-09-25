export type HandoffTransitionState = "ready" | "pending" | "failed";

export interface HandoffTransitionMessage {
  delivery_status?: string | null;
  metadata?: Record<string, unknown> | null;
}

const CONFIRMED_STATUSES = new Set(["sent", "delivered", "read"]);
const FAILED_STATUSES = new Set(["failed", "error"]);

function isProviderChannel(channel: string): boolean {
  return channel.includes("whatsapp") ||
    channel.includes("instagram") ||
    channel.includes("facebook");
}

/**
 * A specialist may introduce itself only after the orchestrator transition is
 * visible. Provider-backed channels additionally require confirmed delivery.
 */
export function getHandoffTransitionState(
  channel: string | null | undefined,
  message: HandoffTransitionMessage | null | undefined,
): HandoffTransitionState {
  if (!message) return "pending";

  const metadataStatus = typeof message.metadata?.delivery_status === "string"
    ? message.metadata.delivery_status
    : null;
  const status = String(message.delivery_status || metadataStatus || "").toLowerCase();

  if (FAILED_STATUSES.has(status)) return "failed";

  const normalizedChannel = String(channel || "chat").toLowerCase();
  if (!isProviderChannel(normalizedChannel)) return "ready";

  return CONFIRMED_STATUSES.has(status) ? "ready" : "pending";
}
