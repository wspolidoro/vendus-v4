import { useConversationHistory } from '@/hooks/useWebChat';
import { Button } from '@/components/ui/button';
import { MessageBubble } from './MessageBubble';

export function ConversationHistory({ conversationId }: { conversationId: string }) {
  const history = useConversationHistory(conversationId);
  const messages = [...(history.data?.pages || [])].reverse().flatMap(page => page.messages);
  if (history.isLoading) return <p className="text-center text-xs text-muted-foreground py-3">Carregando histórico anterior…</p>;
  if (!messages.length && !history.isError) return null;
  return (
    <section aria-label="Histórico de atendimentos anteriores" className="space-y-3 mb-5">
      <h3 className="text-center text-xs font-medium text-muted-foreground">Histórico de atendimentos anteriores</h3>
      {history.isError && <div role="alert" className="text-center text-sm text-destructive">
        {(history.error as any)?.message || 'Não foi possível carregar o histórico anterior.'}
        <Button variant="ghost" size="sm" onClick={() => history.isFetchNextPageError ? history.fetchNextPage() : history.refetch()}>Tentar novamente</Button>
      </div>}
      {history.hasNextPage && <div className="text-center">
        <Button variant="outline" size="sm" disabled={history.isFetchingNextPage} onClick={() => history.fetchNextPage()}>
          {history.isFetchingNextPage ? 'Carregando…' : 'Carregar mensagens anteriores'}
        </Button>
      </div>}
      {messages.map((message, index) => (
        <div key={message.id}>
          {(index === 0 || messages[index - 1].conversation_id !== message.conversation_id) && (
            <p className="text-center text-xs text-muted-foreground my-3">
              Atendimento anterior · {new Date(message.created_at).toLocaleDateString('pt-BR')}
            </p>
          )}
          <MessageBubble id={message.id} content={message.content || ''} senderType={message.sender_type}
            senderName={message.ai_agent_name_snapshot || message.profiles?.full_name || null}
            createdAt={message.created_at} isDeleted={message.is_deleted} editedAt={message.edited_at}
            metadata={message.metadata} />
        </div>
      ))}
      <p className="border-t pt-3 text-center text-xs font-medium text-muted-foreground">Atendimento atual</p>
    </section>
  );
}
