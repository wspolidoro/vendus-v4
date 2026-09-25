type DbClient = any;

export async function advanceLeadOnFirstHumanContact(args: {
  supabase: DbClient;
  conversationId: string;
  userId: string;
  channel: string;
}): Promise<boolean> {
  const { supabase, conversationId, userId, channel } = args;
  const { data: conversation } = await supabase
    .from('webchat_conversations')
    .select('lead_id')
    .eq('id', conversationId)
    .maybeSingle();
  if (!conversation?.lead_id) return false;

  const { data: lead } = await supabase
    .from('leads')
    .select('id, product_id, current_stage_id, organization_id')
    .eq('id', conversation.lead_id)
    .maybeSingle();
  if (!lead?.product_id || !lead.current_stage_id) return false;

  const { data: stages } = await supabase
    .from('pipeline_stages')
    .select('id, name, order_index, is_won, is_lost')
    .eq('product_id', lead.product_id)
    .eq('is_won', false)
    .eq('is_lost', false)
    .order('order_index', { ascending: true })
    .limit(2);
  if (!stages || stages.length < 2 || lead.current_stage_id !== stages[0].id) return false;

  const now = new Date().toISOString();
  const { data: moved, error } = await supabase
    .from('leads')
    .update({ current_stage_id: stages[1].id, last_contact_at: now, updated_at: now })
    .eq('id', lead.id)
    .eq('current_stage_id', stages[0].id)
    .select('id')
    .maybeSingle();
  if (error || !moved) return false;

  const { data: profile } = await supabase.from('profiles').select('full_name, email').eq('id', userId).maybeSingle();
  const actorName = profile?.full_name || profile?.email || 'Atendente';
  const channelLabel = channel === 'whatsapp' ? 'WhatsApp' : channel === 'instagram' ? 'Instagram' : channel === 'webchat' ? 'Chat do site' : channel;

  await Promise.all([
    supabase.from('lead_stage_history').insert({ lead_id: lead.id, stage_id: stages[1].id, entered_at: now }),
    supabase.from('interactions').insert({
      lead_id: lead.id,
      user_id: userId,
      channel: 'other',
      direction: 'outbound',
      content: `Primeiro contato iniciado por ${actorName} via ${channelLabel}`,
      metadata: { event: 'first_human_contact', conversation_id: conversationId, from_stage_id: stages[0].id, to_stage_id: stages[1].id },
    }),
  ]);
  return true;
}
