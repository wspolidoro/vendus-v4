# Transferir lead direto da resposta do formulário

Na janela de detalhes da resposta do formulário entra o botão "Transferir", com a mesma janela que já existe no chat (escolher pessoa ou setor, buscar por nome, observação interna). O "Chamar com IA" continua, virando um botão pequeno só com ícone de robô.

## O que muda na tela

- Rodapé da resposta: `Fechar` • `Inserir em Cadência` • `Transferir` • ícone de robô (Chamar com IA) • `Ver Lead no CRM`.
- O botão de robô mostra a dica "Chamar com IA" ao passar o mouse e abre exatamente a mesma janela de hoje; continua aparecendo só quando o lead tem telefone.
- "Transferir" aparece quando a resposta já virou lead; sem lead, não aparece (igual hoje).
- Janela "Transferir Lead" com o mesmo visual da transferência do chat:
  - Escolha no topo: **Para usuário** ou **Para setor** (sem Agente IA).
  - Usuário: campo de busca por nome/e-mail e lista com avatar, igual ao chat.
  - Setor: lista dos setores ativos da empresa, com a cor de cada um.
  - Campo "Observações internas (opcional)", com o aviso de que não é visto pelo cliente.
  - Botões "Cancelar" e "Transferir", com carregando no botão.

## O que acontece ao transferir

- Sempre muda o dono do lead: responsável (ou setor) atualizado e registro no histórico de transferências do lead, com o motivo digitado.
- Se aquele lead já tiver conversa aberta no Inbox, ela é transferida junto, do mesmo jeito que a transferência do chat faz hoje (pessoa fica em atendimento humano; setor volta para a fila daquele setor).
- Se não tiver conversa, transfere só o lead — nenhuma conversa é criada e nenhuma mensagem é enviada.
- Aviso de sucesso dizendo para quem foi, e mensagem de erro clara se faltar permissão.
- Fecha a janela de transferência e mantém a resposta do formulário aberta, com os dados atualizados.

## Detalhes técnicos

- Novo componente `src/components/lead/TransferLeadDialog.tsx`, com a estrutura visual copiada de `TransferConversationModal` (RadioGroup usuário/setor, busca, ScrollArea da lista, textarea de nota), porém operando sobre o lead.
- Dados: `profiles` ativos da organização (usuários) e `sectors` ativos (setores). Leads usam `assigned_to` e `sector_id`; `sales_squads` está vazio, então a opção de squad não entra.
- Escrita:
  - Lead: `update` em `leads` (`assigned_to`, `sector_id`, `previous_assigned_to`, `transferred_at/by`, `transfer_reason`) + insert em `lead_transfer_history`, reaproveitando o padrão de `useLeadTransfer` (novo hook/param para `sector_id`, sem quebrar o uso atual em `LeadTransferModal`).
  - Conversa (só se existir): busca em `webchat_conversations` por `lead_id` com status diferente de `closed`; para usuário chama a RPC `transfer_conversation_to_user`; para setor faz o mesmo update usado no chat (`assigned_user_id = null`, `sector_id`, `status = 'waiting_human'`) + registro em `conversation_transfers`.
- `FormResponseDetail.tsx`: abre o novo diálogo passando `lead_id`, nome e `organization_id`; invalida `leads`, `webchat-conversations` e `form-submissions` ao concluir. O `CallWithAIDialog` permanece, acionado por um `Button` `variant="outline"` `size="icon"` com ícone `Bot` e `Tooltip` "Chamar com IA".
