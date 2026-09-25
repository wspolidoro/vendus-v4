# Marcar compradores do Vendus White Label como clientes ganhos (GRC Soluções Digitais)

## O que a lista tem
- 264 compradores no arquivo enviado (e-mails únicos).
- 206 já existem como contatos na GRC (209 fichas, algumas duplicadas por e-mail repetido em fichas diferentes).
- 58 e-mails ainda não têm cadastro na empresa.

## O que será feito

1. **Etiqueta**
   Aplicar a etiqueta existente **"Cliente · Vendus White Label"** em todos os 264 compradores. Quem já tem a etiqueta permanece igual (sem duplicar).

2. **Pipeline — mover para ganho**
   - Quem está no funil **Vendus White Label** vai para a etapa **"Virou cliente"**.
   - Quem está em outro funil (FlowSell White Label, Poupe Já White Label, Vendus Stúdio) fica no mesmo funil, movido para a etapa de ganho daquele funil.
   - Contatos sem funil definido entram no funil Vendus White Label, etapa "Virou cliente".
   - Cada movimentação fica registrada no histórico de etapas do contato.

3. **Conversas**
   Fechar todas as conversas abertas desses contatos (em atendimento por IA, aguardando humano ou em atendimento humano) em todos os canais. Nada é apagado — o histórico continua acessível.

4. **Novos contatos (58 e-mails)**
   Criar o contato com nome e e-mail do arquivo, já com a etiqueta e já na etapa "Virou cliente" do funil Vendus White Label. Sem telefone (a lista não traz telefone), então nenhuma mensagem é disparada.

## Segurança
- Tudo restrito à empresa GRC Soluções Digitais.
- Nenhuma mensagem, e-mail ou notificação é enviada aos clientes durante o processo.
- Nenhum contato é excluído e nenhum dado existente (nome, telefone, dono do lead) é sobrescrito.

## Detalhes técnicos
- Empresa: `fb0f9cb1-8535-4e79-8120-1b96ab72450a`; etiqueta `e33e4f3c-4ea0-4230-a3ef-4e6a3cb873fd`.
- Casamento por `lower(trim(email))` contra `leads.email`.
- `lead_tag_assignments` com upsert idempotente (`onConflict lead_id,tag_id`, origem `import_manual`).
- `leads.current_stage_id` atualizado para a etapa `is_won = true` de menor `order_index` do produto atual; fallback para o produto Vendus White Label (`Virou cliente`).
- Inserção em `lead_stage_history` para cada lead movido.
- `webchat_conversations.status = 'closed'` (+ `closed_at`) para conversas desses leads com status diferente de `closed`.
- Novos leads inseridos com `organization_id`, `name`, `email`, `product_id` e `current_stage_id`, sem telefone.
- Execução via SQL de dados (sem alteração de schema e sem mudança de código), seguida de um relatório com os totais efetivamente alterados.

## Entrega
Ao final, um resumo com: quantos receberam a etiqueta, quantos foram movidos para ganho (por funil), quantas conversas foram fechadas e quantos contatos novos foram criados.
