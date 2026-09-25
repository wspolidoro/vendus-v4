# Fase 2 — Marketing incremental, escrita seletiva e telemetria

**Programa:** PRD de otimização de performance em produção e propagação White Label

**Issue:** VEN-67

**Estado:** implementação local concluída; publicação e validação em produção pendentes

**Data:** 16/08/2026

## 1. Diagnóstico e decisão

A Fase 1 atribuiu aproximadamente 968,8 MB, ou 80,5% do WAL rastreado na
janela, à família de marketing. O consumidor identificado é a Edge Function
`marketing-sync`: o cron de dez minutos reprocessava 90 dias, fazia consultas
N+1 e executava upsert mesmo quando somente `synced_at` mudava.

O menor escopo eficaz é alterar a Edge Function e seus consumidores visuais.
Não foi criada migration, tabela, coluna, RPC, policy, grant, cron ou índice.
Os índices únicos e de consulta que o fluxo precisa já existem. Adicionar um
índice antes da medição pós-rollout aumentaria o custo de escrita que esta fase
pretende reduzir e não possui plano de consulta que demonstre benefício.

## 2. Contrato implementado

### 2.1 Janelas e watermark

- primeira execução ou retry após erro: bootstrap de 90 dias;
- execução automática após sucesso: do dia do último sucesso menos sete dias
  até hoje;
- full backfill: somente por requisição explícita e autenticada, limitado a 90
  dias;
- janela manual: exige `since` e `until`, máximo de 90 dias e nenhuma data
  futura;
- somente bootstrap, incremental e full backfill avançam `last_sync_at`;
- janela manual sinaliza conclusão por `updated_at`, sem corromper o watermark
  automático;
- qualquer falha obrigatória mantém o último `last_sync_at` confirmado.

A sobreposição inicial de sete dias é deliberadamente conservadora para
conversões tardias. Ela pode ser ajustada somente depois de evidência do ciclo
real de atribuição.

### 2.2 Redução de escrita

- paginação completa do catálogo e dos insights, com limites defensivos;
- campanhas, adsets, criativos e anúncios resolvidos em mapas em memória;
- registros existentes carregados em conjuntos, sem lookup por item;
- comparação canônica campo a campo, com objetos JSON normalizados;
- `synced_at` fora do contrato de comparação;
- somente linhas novas ou realmente alteradas seguem para upsert;
- chunks de escrita de até 200 linhas;
- chunks de leitura por IDs de até 150 itens;
- métricas diárias lidas em páginas de 1.000 linhas;
- ações que desaparecem de um insight retornado são zeradas, evitando manter
  conversões antigas indevidamente;
- resolução de atribuição ignora leads que já possuem o evento
  `campaign_identified`.

### 2.3 Concorrência e falhas

- cada credencial recebe um token aleatório de ownership no lock;
- heartbeats renovam `updated_at` durante as etapas;
- lock sem heartbeat por vinte minutos pode ser assumido;
- release e registro de erro exigem o mesmo token, impedindo um worker antigo
  de liberar o lock de outro;
- falha parcial pode deixar writes idempotentes, mas não avança watermark;
- nova tentativa relê e compara o estado, gravando somente o que ainda mudou.

O token interno reutiliza temporariamente `last_sync_error` enquanto o status é
`running`. Os quatro consumidores visuais foram ajustados para mostrar esse
campo apenas quando `last_sync_status = 'error'`.

### 2.4 Autorização e privacidade

- chamadas manuais exigem JWT válido e papel `owner`, `admin` ou
  `super_admin` na organização solicitada;
- a seleção de conta continua aceitando `credential_id` explícito;
- a chamada vazia do cron exige simultaneamente os headers `apikey` e
  `Authorization` configurados pelo bootstrap do próprio ambiente;
- erros da Meta e do banco são convertidos em códigos sanitizados;
- logs não incluem organização, conta, credencial, usuário, token, payload de
  anúncio ou dado pessoal;
- telemetria contém somente modo, datas da janela, páginas, quantidades,
  alterações, itens inalterados, zeramentos, atribuições e duração por etapa.

## 3. Propagação para Remixes

A alteração está integralmente em arquivos versionados no Git:

- `supabase/functions/marketing-sync/index.ts`;
- `supabase/functions/_shared/marketing-sync-utils.ts`;
- consumidores em `src/components/admin/marketing/` e
  `src/components/admin/integrations/`;
- testes em `tests/` e scripts em `package.json`.

Não existe SQL avulso nem dependência de dado da matriz. Um Remix recebe o
mesmo código pelo Git e usa as próprias credenciais e variáveis gerenciadas.
A Edge Function precisa ser publicada em cada ambiente pelo fluxo autorizado.

## 4. Validação local

Comandos obrigatórios:

```text
npm run test:marketing-sync
npm run test:marketing-p0
npx eslint supabase/functions/marketing-sync/index.ts supabase/functions/_shared/marketing-sync-utils.ts tests/marketing-p0.test.mjs
npm run audit:remix-db
npm run build
git diff --check
```

Os testes permanentes cobrem bootstrap, incremental, sobreposição, falha sem
watermark, janela manual, comparação canônica, escrita seletiva, chunks,
sanitização, ownership do lock, autenticação manual e seleção de credencial.

## 5. Rollout seguro

1. versionar e enviar o commit ao GitHub;
2. aguardar a sincronização automática da Lovable, sem publicar frontend;
3. publicar somente a Edge Function `marketing-sync`;
4. executar uma atualização manual de uma conta Meta controlada;
5. confirmar `running` seguido de `ok` e ausência de erro visível;
6. comparar spend, impressions, clicks, conversões e receita da mesma janela;
7. observar dois ciclos do cron sem sobreposição;
8. acompanhar por pelo menos 24 horas as quantidades gravadas, WAL, erros,
   duração e conexões em janela comparável;
9. publicar o frontend somente após a validação do backend.

Nenhuma migration deve ser aplicada nesta fase.

## 6. Critério de saída

A implementação local estará concluída quando testes, audit, build e revisão do
diff forem aprovados e o commit estiver no GitHub. A Fase 2 somente poderá ser
marcada como concluída em produção quando:

- duas execuções consecutivas sem mudança gravarem somente controle de estado;
- não houver divergência nos totais funcionais;
- não houver sobreposição;
- falha controlada não avançar o watermark;
- a janela pós-rollout demonstrar redução de pelo menos 90% dos upserts e 80%
  do WAL de marketing, ou registrar formalmente por que a amostra ainda não é
  comparável.

## 7. Rollback

O rollback não altera banco:

1. criar revert do commit da Fase 2 no Git;
2. aguardar a sincronização da Lovable;
3. republicar somente `marketing-sync` na versão anterior;
4. publicar o frontend anterior somente se os pequenos ajustes visuais já
   tiverem sido publicados;
5. preservar os dados gravados, pois o schema e as chaves únicas não mudaram.
