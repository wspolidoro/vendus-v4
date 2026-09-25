export type InboxAccess = {
  userId: string;
  admin: boolean;
  sectorIds: string[];
  permissions: Record<string, boolean>;
};

export function canReadInboxConversation(conversation: any, access: InboxAccess): boolean {
  if (access.admin || conversation.assigned_user_id === access.userId) return true;
  const p = access.permissions;
  if (!conversation.sector_id) return !!p.view_unassigned_sector_tickets;
  if (!access.sectorIds.includes(conversation.sector_id)) return !!p.view_other_queues_conversations;
  return !conversation.assigned_user_id ? !!p.view_queue_conversations : !!p.view_other_users_conversations;
}

export function historyMailbox(conversation: any) {
  // A phone or lead alone must never join different organizations or inboxes.
  if (conversation.channel !== 'whatsapp' || !conversation.organization_id || !conversation.visitor_phone_normalized) return null;
  if (!conversation.evolution_instance_id && !conversation.meta_connection_id) return null;
  return {
    organization_id: conversation.organization_id,
    channel: conversation.channel,
    visitor_phone_normalized: conversation.visitor_phone_normalized,
    evolution_instance_id: conversation.evolution_instance_id || null,
    meta_connection_id: conversation.meta_connection_id || null,
    instagram_connection_id: conversation.instagram_connection_id || null,
  };
}

export function parseHistoryCursor(before: string | null, id: string | null) {
  if (!before && !id) return null;
  if (!before || !id || !/^\d{4}-\d{2}-\d{2}T[\d:.]+(?:Z|[+-]\d{2}:\d{2})$/.test(before) ||
      !Number.isFinite(Date.parse(before)) || !/^[a-f\d]{8}(?:-[a-f\d]{4}){3}-[a-f\d]{12}$/i.test(id)) {
    throw new Error('Invalid history cursor');
  }
  // Preserve PostgreSQL microseconds so equally timed messages are not skipped.
  return { created_at: before, id };
}

export async function loadConversationHistory(db: any, conversation: any, access: InboxAccess, cursor: ReturnType<typeof parseHistoryCursor>) {
  const mailbox = historyMailbox(conversation);
  if (!mailbox) return { messages: [], next_cursor: null };
  const tickets: any[] = [];
  for (let offset = 0; ; offset += 500) {
    let query = db.from('webchat_conversations')
      .select('id, assigned_user_id, sector_id, created_at, closed_at')
      .eq('status', 'closed').neq('id', conversation.id)
      .lte('created_at', conversation.created_at)
      .order('created_at', { ascending: false }).order('id', { ascending: false })
      .range(offset, offset + 499);
    for (const [key, value] of Object.entries(mailbox)) {
      query = value === null ? query.is(key, null) : query.eq(key, value);
    }
    const { data, error } = await query;
    if (error) throw error;
    tickets.push(...(data || []).filter((ticket: any) => canReadInboxConversation(ticket, access)));
    if (!data || data.length < 500) break;
  }
  if (!tickets.length) return { messages: [], next_cursor: null };
  // Batch IDs to stay below URL limits, then merge the newest page globally.
  const candidates: any[] = [];
  for (let offset = 0; offset < tickets.length; offset += 100) {
    let query = db.from('webchat_messages')
      .select('id, conversation_id, content, sender_type, sender_id, ai_agent_name_snapshot, content_type, metadata, created_at, is_deleted, edited_at, profiles:sender_id(full_name)')
      .in('conversation_id', tickets.slice(offset, offset + 100).map(t => t.id))
      .order('created_at', { ascending: false }).order('id', { ascending: false }).limit(51);
    if (cursor) query = query.or(`created_at.lt.${cursor.created_at},and(created_at.eq.${cursor.created_at},id.lt.${cursor.id})`);
    const { data, error } = await query;
    if (error) throw error;
    candidates.push(...(data || []));
  }
  // Supabase returns UTC timestamps with consistent formatting. Preserve precision.
  candidates.sort((a, b) => b.created_at.localeCompare(a.created_at) || b.id.localeCompare(a.id));
  const page = candidates.slice(0, 50);
  const last = page[page.length - 1];
  return {
    messages: page.reverse(),
    next_cursor: candidates.length > 50 ? { created_at: last.created_at, id: last.id } : null,
  };
}
