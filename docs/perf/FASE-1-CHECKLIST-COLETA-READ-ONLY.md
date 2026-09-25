# Fase 1 — Checklist reutilizável de coleta somente leitura

Use este checklist antes de cada rollout e nas janelas imediatamente após, dois
ciclos do cron, 1 hora, 6 horas e 24 horas. Para decisão de compute, repetir
também após 7 dias.

## Regras de segurança

- [ ] confirmar projeto e ambiente antes da consulta;
- [ ] usar apenas `SELECT` sem RPC, procedimento ou função com efeito colateral;
- [ ] não executar `EXPLAIN ANALYZE` em produção sem aprovação específica;
- [ ] não resetar `pg_stat_statements` nem estatísticas;
- [ ] não consultar payloads, tokens, cookies, nomes, emails, telefones ou
      conteúdo de mensagens;
- [ ] sanitizar textos de erro e normalizar SQL antes de documentar;
- [ ] registrar horário UTC e America/Sao_Paulo;
- [ ] registrar commit, deploys, crons e testes controlados ocorridos na janela;
- [ ] interromper se a consulta de observação competir com produção.

## Identidade da janela

- [ ] commit e versão do frontend;
- [ ] migrations e Edge Functions alteradas na onda;
- [ ] início e fim da janela;
- [ ] perfil: baixa, média ou alta atividade;
- [ ] `stats_reset`, início do PostgreSQL e reset de `pg_stat_statements`;
- [ ] continuidade confirmada antes de calcular deltas.

## Banco

- [ ] conexões de clientes atuais, média, P95 e pico;
- [ ] separar clientes, cron, replicação, workers e observador administrativo;
- [ ] consultas ativas e idade da mais antiga, excluindo a própria coleta;
- [ ] lock waiters, deadlocks e `idle in transaction`;
- [ ] cache hit de banco, heap e índices;
- [ ] arquivos e bytes temporários;
- [ ] calls, tempo total/médio/máximo, rows, buffers e WAL dos statements-alvo;
- [ ] inserts, updates, HOT updates, deletes e dead tuples por tabela-alvo;
- [ ] heap, índices, TOAST/auxiliar e total por tabela-alvo;
- [ ] execuções, falhas e duração dos oito crons canônicos;
- [ ] confirmar que tempos de cron HTTP não foram interpretados como duração da
      Edge Function.

## Aplicação

- [ ] abrir a Central com cenário controlado e cache frio documentado;
- [ ] contar requests de dados, distinguindo autenticação e assets;
- [ ] medir TTFB, duração total e tempo até dados úteis;
- [ ] contar erros, timeouts e cancelamentos;
- [ ] repetir com refoco antes e depois do `staleTime`;
- [ ] repetir um remount;
- [ ] gerar um evento Realtime controlado e contar refetches;
- [ ] confirmar que nenhuma métrica contém dado pessoal.

## Marketing

- [ ] janela pedida à Meta e motivo de eventual backfill;
- [ ] páginas recebidas;
- [ ] registros lidos, novos, alterados, inalterados e gravados;
- [ ] duração total e por etapa;
- [ ] watermark inicial e final;
- [ ] execução concorrente/sobreposição;
- [ ] falhas e retries;
- [ ] validar que falha não avançou watermark;
- [ ] comparar calls, updates e WAL no mesmo número de ciclos.

## Comparação e gate

- [ ] calcular deltas somente entre counters contínuos;
- [ ] comparar mesmo horário e perfil de dia;
- [ ] separar melhoria funcional de redução causada por menor tráfego;
- [ ] validar metas da fase e ausência de regressão cross-tenant;
- [ ] registrar resultado na VEN-67;
- [ ] aprovar explicitamente a próxima onda ou acionar rollback;
- [ ] nunca avançar automaticamente por uma única fotografia favorável.
