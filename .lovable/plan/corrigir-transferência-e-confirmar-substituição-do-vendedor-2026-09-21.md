# Corrigir transferência e confirmar substituição do vendedor

## O que será alterado
- Antes de transferir, consultar o responsável atual do lead.
- Se o lead já estiver com outro vendedor, exibir um aviso com as opções **Não, cancelar** e **Sim, continuar**.
- Executar a transferência somente após a confirmação.
- Quando houver conversa aberta e o destino for um usuário, usar o fluxo único do Inbox para transferir conversa e lead juntos, evitando a falha `target_user_already_assigned` e registros duplicados.
- Sem conversa aberta, manter a transferência somente do lead; nenhuma conversa ou mensagem será criada.
- Manter transferência para setor, histórico, observação interna e permissões atuais.

## Validação
- Lead sem responsável transfere diretamente.
- Lead já atribuído a outro vendedor pede confirmação; cancelar não altera dados e continuar transfere.
- Lead com conversa aberta transfere lead e conversa sem erro.
- Conferir tipagem e o estado final da aplicação.
