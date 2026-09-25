# Aviso de lead atribuído, pipeline por vendedor e WhatsApp direto

## 1. Avisar o vendedor quando um lead é atribuído a ele

Hoje nada avisa: nenhum aviso é criado no sininho nem enviado ao celular quando um lead ganha um responsável (conferi as rotinas de transferência, distribuição e o sininho).

O que passa a acontecer, sempre que um lead passa a ter um responsável — seja você atribuindo, outra pessoa, a distribuição automática ou um agente:

- Chega um aviso no sininho: "Novo lead atribuído a você — [nome do lead]".
- Chega também no celular (para quem ativou as notificações no aparelho), respeitando as preferências já existentes, inclusive a escolha de empresa.
- Clicando no aviso (sininho ou celular), abre direto o registro do lead no CRM.
- Não avisa quando a pessoa atribui um lead a si mesma.

## 2. Vendedor não vê o pipeline dos outros

O pipeline já limita a "meus leads + leads sem responsável" para quem não tem a permissão "Ver todos os cards do Kanban". O que quebrou isso: o **Ronan (ronanjuniorb@gmail.com) está com essa permissão ligada** — por isso ele vê o seletor "Todos vendedores". Vou desligá-la. O outro Ronan (ronangeraldo@bmcpisos.com.br) já está correto.

Leads sem responsável continuam aparecendo para o vendedor, como você pediu. Nada muda para quem tem a permissão liberada.

## 3. Botão de WhatsApp abre a conversa direto

Some o popup "Nova Conversa WhatsApp". Em todos os lugares (card do lead no CRM, lista de leads, pipeline e mobile), o botão verde passa a abrir a conversa da pessoa no Inbox, com o campo de mensagem pronto — reaproveitando a conversa existente e sem enviar nada. Sem telefone, o botão fica desabilitado com o aviso de sempre.

## 4. Texto "Abrir conversa no Inbox" cortado

A dica do botão está sendo cortada pela borda da coluna. Corrijo para ela aparecer inteira, por cima de tudo.

## Detalhes técnicos

- Migration: trigger `AFTER UPDATE/INSERT` em `leads` quando `assigned_to` muda para um valor não nulo e diferente de quem fez a alteração — insere em `notifications` (`type='opportunity'`, `organization_id` do lead, `action_url='/?tab=leads&lead=<id>'`, `metadata` com `lead_id`) e dispara `net.http_post` para `push-dispatch` (`preference_key='push_assigned_lead'`, `organization_id`, `url` igual ao action_url), no mesmo padrão dos workers já existentes.
- `push-dispatch`: `ALLOWED_KEYS` já inclui `push_assigned_lead`; nenhuma alteração de código, apenas redeploy se necessário.
- `NotificationCenter.tsx`: item do sininho vira clicável — marca como lida e navega para `action_url` (fallback para o comportamento atual quando vazio).
- Deep link do lead: `Index.tsx` lê `?lead=<id>` e abre o registro no CRM (mesmo componente `LeadDetailPage` já usado na aba de leads); o service worker já abre a `url` do push.
- Permissão: `update public.user_permissions set view_all_kanban_cards=false` para `user_id=80707ca2-c23d-4dea-a015-a3b3f0b456a2`.
- WhatsApp direto: `LeadDetailPage.tsx`, `LeadsTable.tsx`, `MobileLeadsList.tsx` e `SellerInbox.tsx` trocam `StartConversationDialog` por `useOpenLeadConversation` + navegação para `/inbox?conversation=<id>` (mesmo caminho do card do pipeline). O componente `StartConversationDialog` permanece no Inbox apenas para iniciar conversa avulsa por número, se ainda usado lá.
- Tooltip: envolver `TooltipContent` em `TooltipPrimitive.Portal` em `src/components/ui/tooltip.tsx` (corrige o corte em qualquer área com rolagem).

## Fora do escopo

Sem mudanças em sidebar, rotas principais, cadências, regras de avanço de etapa ou permissões de outras pessoas.
