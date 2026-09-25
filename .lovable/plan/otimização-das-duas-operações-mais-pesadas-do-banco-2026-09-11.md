# Otimização das duas operações mais pesadas do banco

Medido agora, depois do reinício, com as consultas reais do banco.

## O que está pesando

1. **Gravação da memória das conversas com IA** — 359 gravações, média 440 ms cada, 158 segundos acumulados. É a operação mais cara do sistema. Cada trecho de conversa é gravado um por vez, e cada gravação recalcula o índice de busca por similaridade.
2. **Busca de mensagem do WhatsApp por identificador** — 28 chamadas, média 607 ms, pico 6,7 s. A busca procura o identificador em dois campos ao mesmo tempo usando "ou". Com "ou", o banco não consegue usar os índices que já existem e acaba varrendo a tabela inteira de mensagens.

## O que vai ser feito

### 1. Busca de mensagem (sem índice novo)
Os índices necessários **já existem** (`external_id`, `evolution_message_id`, `wa_lid`). O problema é a forma da consulta. Em `evolution-webhook` (dois pontos: atualização de status de entrega e reações), a busca com "ou" será trocada por duas buscas diretas: procura pelo campo novo e, só se não achar, pelo campo antigo. Mesmo resultado, usando índice.

Ganho esperado: de centenas de milissegundos (com picos de 6,7 s) para poucos milissegundos.

### 2. Gravação da memória das conversas
Em `memory-embedder`, as gravações passam a ser feitas em lote (uma única gravação com todos os trechos) em vez de uma por vez dentro de um laço. Isso reduz idas e voltas ao banco e o custo de atualizar o índice de similaridade.

Ganho esperado: redução de várias vezes no tempo total dessa etapa.

## Vai adicionar algum índice?

**Não.** Nenhum índice novo é necessário — a tabela `webchat_messages` já tem os índices certos (verifiquei os 13 existentes) e a tabela `lead_semantic_memory` já tem o índice de similaridade. Adicionar índice aqui só tornaria a gravação ainda mais lenta. A correção é na forma das consultas e na gravação em lote.

## O que NÃO será alterado

- Nenhuma migration, nenhuma mudança de estrutura do banco.
- Nenhuma regra do bot, nenhum texto de mensagem, nenhum comportamento visível.
- Nenhuma alteração de chaves, segredos ou dados de clientes.

## Detalhes técnicos

- `supabase/functions/evolution-webhook/index.ts`: substituir os dois `.or("metadata->>external_id.eq…,metadata->>evolution_message_id.eq…")` (blocos de status e de reação) por consultas sequenciais com `.eq()`, preservando o `order`/`limit` atual.
- `supabase/functions/memory-embedder/index.ts`: acumular os itens do laço e fazer um único `.insert([...])`.
- Publicação: apenas as Edge Functions `evolution-webhook` e `memory-embedder`.
- Validação: reexecutar a análise de consultas lentas após alguns minutos de tráfego e comparar média/pico das duas operações.
