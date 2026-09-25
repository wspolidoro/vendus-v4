import { useCallback, useState } from 'react';
import { supabase } from '@/integrations/supabase/client';
import { useEvolutionInstances } from '@/hooks/useEvolutionInstances';
import { useMetaWAConnections } from '@/hooks/useMetaWhatsApp';
import { useAuth } from '@/hooks/useAuth';
import { toast } from 'sonner';

/**
 * Atalho direto Pipeline -> Inbox.
 *
 * Resolve a conversa existente do lead (lead_id > telefone normalizado) e
 * devolve o conversation_id para o Inbox abrir. Só cria conversa quando o lead
 * ainda não tem nenhuma — e sempre SEM mensagem inicial, para que clicar no
 * botão nunca conte como primeiro contato (a etapa só avança quando o vendedor
 * envia a primeira mensagem de verdade pelo Inbox).
 */
export function useOpenLeadConversation(onOpen?: (conversationId: string) => void) {
  const { profile } = useAuth();
  const { data: evolutionInstances } = useEvolutionInstances();
  const { data: metaConnections } = useMetaWAConnections();
  const [resolvingLeadId, setResolvingLeadId] = useState<string | null>(null);

  const open = useCallback(async (lead: { id: string; name?: string | null; phone?: string | null }) => {
    if (resolvingLeadId) return;
    const orgId = profile?.organization_id;
    if (!orgId) return;

    setResolvingLeadId(lead.id);
    try {
      // 1) Conversa já vinculada ao lead
      const { data: byLead } = await supabase
        .from('webchat_conversations')
        .select('id, status, last_message_at')
        .eq('organization_id', orgId)
        .eq('lead_id', lead.id)
        .order('last_message_at', { ascending: false, nullsFirst: false })
        .limit(5);

      const pickBest = (rows: Array<{ id: string; status: string | null }> | null | undefined) =>
        rows?.find((row) => row.status !== 'closed')?.id || rows?.[0]?.id || null;

      let conversationId = pickBest(byLead as never);

      // 2) Conversa pelo telefone normalizado
      const digits = (lead.phone || '').replace(/\D/g, '');
      if (!conversationId && digits.length >= 10) {
        const normalized = digits.startsWith('55') ? digits : `55${digits}`;
        const { data: byPhone } = await supabase
          .from('webchat_conversations')
          .select('id, status, last_message_at')
          .eq('organization_id', orgId)
          .eq('visitor_phone_normalized', normalized)
          .order('last_message_at', { ascending: false, nullsFirst: false })
          .limit(5);
        conversationId = pickBest(byPhone as never);
      }

      // 3) Sem conversa: abre uma nova pela conexão ativa, sem enviar nada
      if (!conversationId) {
        if (digits.length < 10) {
          toast.error('Este lead não possui WhatsApp vinculado.');
          return;
        }

        const evolution = (evolutionInstances || []).find((i: any) => i.status === 'connected' || i.status === 'active');
        const meta = (metaConnections || []).find((c: any) => c.status === 'active');
        const chosen = evolution
          ? { provider: 'evolution' as const, id: evolution.id }
          : meta
            ? { provider: 'meta' as const, id: meta.id }
            : null;

        if (!chosen) {
          toast.error('Nenhuma conexão de WhatsApp ativa para abrir a conversa.');
          return;
        }

        const { data, error } = await supabase.functions.invoke('start-whatsapp-conversation', {
          body: {
            phone: lead.phone,
            lead_id: lead.id,
            lead_name: lead.name || null,
            initial_message: null,
            provider: chosen.provider,
            connection_id: chosen.id,
          },
        });

        if (error || data?.error || !data?.conversation_id) {
          toast.error(data?.message || 'Não foi possível abrir a conversa deste lead.');
          return;
        }
        conversationId = data.conversation_id as string;
      }

      if (conversationId) onOpen?.(conversationId);
    } catch {
      toast.error('Não foi possível abrir a conversa deste lead.');
    } finally {
      setResolvingLeadId(null);
    }
  }, [evolutionInstances, metaConnections, onOpen, profile?.organization_id, resolvingLeadId]);

  return { open, resolvingLeadId };
}
