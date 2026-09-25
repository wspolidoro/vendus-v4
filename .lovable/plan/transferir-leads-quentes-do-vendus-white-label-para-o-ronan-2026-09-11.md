# Transferir leads quentes do Vendus White Label para o Ronan

## Contexto
A transferência combinada anteriormente nunca foi executada (aprovações rejeitadas). Os números mudaram desde então — estado atual confirmado por consulta ao banco:

- Empresa: GRC Soluções Digitais
- Produto: Vendus White Label
- Leads quentes em aberto: **298**
- Leads quentes já ganhos (Virou cliente): **34**
- Leads quentes atribuídos ao Gustavo: **32** (serão preservados)
- Leads já com o Ronan: **0**

## O que será feito (apenas dados, sem código, sem migration)

1. **Transferir para o Ronan** os leads quentes em aberto do produto Vendus White Label, **exceto os 32 do Gustavo** (estimativa: ~266 leads):
   - `assigned_to` → Ronan
   - `previous_assigned_to` → responsável atual
   - `transferred_at`, `transferred_by`, `transfer_reason` preenchidos
   - Registro em `lead_transfer_history` para auditoria
2. **Remover a temperatura** (`temperature` → null) dos leads quentes que já estão na etapa "Virou cliente" (34 leads) — já compraram, não devem constar como quentes.

## O que NÃO será alterado
- Leads do Gustavo (mantidos com ele)
- Etapas do funil, tags, conversas e históricos
- Nenhuma outra empresa ou produto

## Validação
Após executar, consulta de conferência: quantos leads quentes em aberto ficaram com o Ronan, quantos restaram com outros responsáveis e quantos ganhos ficaram sem temperatura.
