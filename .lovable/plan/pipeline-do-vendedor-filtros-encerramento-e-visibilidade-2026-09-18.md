# Pipeline do vendedor: filtros, encerramento e visibilidade

Ajustes no quadro de leads do vendedor (aba "Leads"), sem mexer em regras do bot, banco ou telas do admin.

## 1. Barra de filtros do vendedor

Nova barra acima do quadro, no mesmo estilo da do admin, mas sem o seletor de vendedores:

- Busca por nome, empresa, e-mail e telefone
- Data de início e data de fim (padrão: últimos 30 dias)
- Valor mínimo
- Temperatura: Quente / Morno / Frio / Todas
- Campos personalizados: escolher o campo e digitar a palavra-chave (busca por trecho)
- Ordenação (criação, valor, último contato) e inverter ordem
- Botão "Limpar"

## 2. Totais por período

Cards no topo do quadro do vendedor, sempre obedecendo o período escolhido:

- Valor total, Total de leads, Ticket médio

O contador e o valor de cada coluna também passam a considerar os filtros ativos.

## 3. Encerrar lead

Botão "Encerrar" no cartão e dentro do lead:

- Janela pedindo o motivo (mínimo 10 caracteres, obrigatório)
- Ao confirmar: lead marcado como perdido, movido para a etapa de perda do funil, motivo salvo nas notas do lead e registro no histórico
- O lead sai do quadro do vendedor

## 4. Lead em atendimento não aparece para outro vendedor

- No quadro do vendedor, só aparecem os leads atribuídos a ele, além dos que estão sem atendimento
- Quem tem a permissão "Ver todos os cards do Kanban" continua vendo tudo
- Na carteira de leads, mesma regra: sem a permissão de ver a carteira dos outros, o vendedor vê só a própria carteira e os sem atendimento

## 5. Remover "Ligar (Voz)"

Botão "Ligar (Voz)" removido do cabeçalho do lead. O resto do recurso de voz fica como está.

## Detalhes técnicos

- Novo hook `useSellerPipelineFilters` (espelho de `useKanbanFilters`, sem `sellerId`, com `temperature` e `customField {key, value}`).
- `src/components/seller/LeadsKanban.tsx`: consumir um novo `useSellerLeads(productId, filters)` que aplica no banco `assigned_to = me OR assigned_to is null` (salvo `view_all_kanban_cards`), `temperature`, faixa de datas em `created_at`, `deal_value >= min`, busca `or(...ilike)` e `metadata->custom_fields->>chave ilike %valor%`; ordenação idem admin.
- Componente `SellerKanbanFilters.tsx` reaproveitando os padrões de `KanbanFilters.tsx`; campos personalizados via `useCustomFields()`.
- Cards de totais calculados a partir dos leads já filtrados.
- `CloseLeadDialog.tsx`: `useUpdateLead` para `current_stage_id` da etapa `is_lost`, `temperature: null`, insert em `lead_notes` com o motivo; histórico via `lead_stage_history` (mesmo caminho de `useMoveLead`).
- `LeadsManager` (modo carteira): garantir que a aba padrão seja "Meus leads" e que "Todos" só exista com `view_all_portfolio`/admin (hoje já gated — apenas validar).
- `LeadHeader.tsx`: remover botão e o `CallVoiceAIDialog` dessa tela.
- Sem migrations, sem alterar Edge Functions.
