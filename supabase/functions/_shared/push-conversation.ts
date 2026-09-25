import { formatQueuePush } from "./push-formatters.ts";
import type { sendPushToUsers } from "./push.ts";

export interface ConversationPushState {
  status: string;
  assigned_user_id: string | null;
  sector_id: string | null;
}

export function enteredPushQueue(before: ConversationPushState, after: ConversationPushState): boolean {
  return after.status === "waiting_human" && !after.assigned_user_id && !!after.sector_id && (
    before.status !== "waiting_human" || !!before.assigned_user_id || before.sector_id !== after.sector_id
  );
}

/** Only announces a new queue transition after bot processing. */
export async function sendQueueTransitionPush(
  supabase: { from: (table: string) => any },
  send: typeof sendPushToUsers,
  conversationId: string,
  before: ConversationPushState,
): Promise<void> {
  const { data: convo, error } = await supabase.from("webchat_conversations")
    .select("id, assigned_user_id, sector_id, status, visitor_id, visitor_name, visitor_phone, organization_id, lead_id")
    .eq("id", conversationId).maybeSingle();
  if (error) throw error;
  if (!convo || !enteredPushQueue(before, convo)) return;

  const [{ data: visitor }, { data: lead }, { data: sector, error: sectorError }] = await Promise.all([
    convo.visitor_id
      ? supabase.from("webchat_visitors").select("name, phone").eq("id", convo.visitor_id).maybeSingle()
      : Promise.resolve({ data: null }),
    convo.lead_id
      ? supabase.from("leads").select("name").eq("id", convo.lead_id).eq("organization_id", convo.organization_id).maybeSingle()
      : Promise.resolve({ data: null }),
    supabase.from("sectors").select("name").eq("id", convo.sector_id).eq("organization_id", convo.organization_id).maybeSingle(),
  ]);
  if (sectorError) throw sectorError;
  if (!sector) return;
  const { data: members, error: membersError } = await supabase.from("sector_members")
    .select("user_id").eq("sector_id", convo.sector_id);
  if (membersError) throw membersError;
  const userIds = [...new Set<string>((members || []).map((m: { user_id: string }) => m.user_id).filter(Boolean))];
  if (userIds.length) await send(supabase, userIds, formatQueuePush({
    leadName: lead?.name,
    visitorName: visitor?.name || convo.visitor_name,
    fallbackPhone: visitor?.phone || convo.visitor_phone,
    conversationId,
    sectorName: sector.name,
    sectorId: convo.sector_id,
  }), "push_queue_lead", convo.organization_id);
}
