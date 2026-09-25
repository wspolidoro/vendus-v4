# Conflito Vendus x Vendus Stúdio (GRC) — causa encontrada

## Diagnóstico (confirmado no banco)

As vendas da GRC não vêm da Cakto: os 652 pedidos da empresa estão gravados com `provider = doppus`. Quem grava é o webhook da Doppus.

No mapeamento da GRC (integração Doppus) os códigos de produto foram salvos **com espaço no final**:

```text
"57805420 "  -> Vendus White Label
"23940954"   -> FlowSell White Label   (correto, sem espaço)
"28890938 "  -> Vendus Stúdio
```

O webhook compara o código recebido da Doppus (`"28890938"`) com o código salvo (`"28890938 "`) usando igualdade exata. Como não bate, ele cai no **fallback por token**. Os três produtos usam o mesmo token, e o fallback pega o **primeiro item da lista** — que é o "Vendus White Label".

Resultado, exatamente o sintoma relatado: toda venda do Vendus Stúdio (e também as do "Vendus Essencial", mesmo código 57805420) é registrada como White Label, aplica as etiquetas do produto errado e dispara a entrega/acesso do produto errado.

Confirmação nos dados: 125 pedidos com `product_name = "Vendus Stúdio"` e `product_cakto_id = 28890938` estão todos com `product_id` do produto **Vendus White Label**.

Não é bug de configuração de etiquetas nem de automação — as etiquetas apenas seguem o produto errado que o webhook resolveu.

## Correção proposta

1. **Webhook `doppus-webhook`**
   - Comparar códigos com `trim()` nos dois lados (recebido e salvo), para nunca mais depender de espaço acidental.
   - Restringir o fallback por token: usar apenas quando o payload **não** trouxer código de produto. Com vários produtos no mesmo token, casar por token sempre atribui ao primeiro produto da lista — é o que gerou o erro.
   - Normalizar `internal_product_id` e `token` lidos das configurações.

2. **Limpeza dos dados de mapeamento (GRC)**
   - Migration que faz `trim` em todos os `doppus_product_id` gravados em `integration_settings.settings.products` (todas as organizações), evitando o mesmo problema em outros clientes.

3. **Interface de mapeamento Doppus**
   - Aplicar `trim` ao salvar o código do produto, para impedir a reincidência.

4. **Reprocessamento dos pedidos já gravados errado**
   - Atualizar `cakto_orders` da GRC: pedidos com `product_cakto_id = 28890938` passam a apontar para o produto "Vendus Stúdio"; `57805420` permanece em "Vendus White Label".
   - Observação: as etiquetas já aplicadas nos leads dessas 125 vendas continuam erradas. Posso incluir uma rotina de reconciliação de etiquetas (remover a do produto errado / aplicar a do correto) se você quiser — diga se prefere que eu faça isso junto ou depois de validar os novos disparos.

## Detalhes técnicos

- Arquivo: `supabase/functions/doppus-webhook/index.ts`, função `findInRow`.
- Migration nova: normalização com `jsonb_agg` reescrevendo `settings->'products'` com `trim(doppus_product_id)`.
- Deploy necessário: apenas a Edge Function `doppus-webhook` (sem tocar em frontend além da tela de mapeamento).
