# Fase 1 — Baseline, observabilidade e orçamento de performance

**Programa:** PRD de otimização de performance em produção e propagação White Label

**Issue:** VEN-67

**Estado:** baseline inicial coletado; gate de implementação ainda aberto

**Coleta:** 16/08/2026

**Ambiente:** matriz de produção Lovable Cloud

**Commit observado:** `5124dae71286620b5be31942fd9c1454cb1e2711`

## 1. Objetivo e limites

Esta coleta estabelece uma referência repetível antes de qualquer índice, RPC,
alteração de consulta, Edge Function, cron ou mudança de compute. Todas as
consultas executadas nesta fase foram `SELECT` comprovadamente somente leitura.
Não houve reset de estatísticas, migration, publicação, chamada de função com
efeito colateral ou acesso a conteúdo de usuário.

Os contadores do PostgreSQL são cumulativos e pertencem a janelas diferentes.
Por isso, cada número abaixo registra também sua janela ou limitação. Eles não
devem ser comparados por subtração se o PostgreSQL ou o
`pg_stat_statements` tiver reiniciado entre as coletas.

## 2. Resultado executivo

Não há evidência, nesta amostra, de que o gargalo principal seja falta de RAM,
deadlock, lock persistente, armazenamento ou versão do PostgreSQL. O banco usa
PostgreSQL 17.6, mantém cache alto e não apresentou cliente ativo aguardando
lock nem sessão `idle in transaction` na fotografia.

Os dois vetores mais fortes são:

1. **amplificação de requests no frontend:** a Central de Operações monta seis
   hooks que produzem 37 requests de dados no caminho base e 38 quando a busca
   adicional de perfil é necessária;
2. **amplificação de escrita no marketing:** os statements classificados como
   marketing produziram aproximadamente 968,8 MB de WAL na janela corrente do
   `pg_stat_statements`, cerca de 80,5% do WAL rastreado nessa janela.

Há ainda um terceiro risco confirmado: a consulta inicial do Cérebro carrega
`webchat_conversations` sem limite. Isso não prova que ela é o maior gargalo
atual, mas elimina previsibilidade à medida que o volume cresce.

**Decisão da Fase 1 até aqui:** não recomendar upgrade de banco nem criar
índices antes de reduzir fan-out e regravações. As Fases 2 e 3 continuam sendo
as primeiras otimizações candidatas, em ondas separadas.

## 3. Identidade e janela das estatísticas

| Item | Valor observado |
|---|---:|
| PostgreSQL | 17.6 |
| `max_connections` | 60 |
| Tamanho atual do banco | 509 MB |
| Início da janela atual do `pg_stat_statements` | 14/08/2026 13:25 UTC |
| Variantes de statements rastreadas | 1.432 |
| Chamadas rastreadas | 1.482.294 |
| Tempo total rastreado | 2.141.343 ms |
| WAL rastreado | 1.203.522.837 bytes |

O tamanho registrado por snapshots históricos não deve ser subtraído do valor
acima sem validar a mesma definição e a continuidade do coletor. Houve diferença
entre as duas fontes, portanto nenhuma taxa de crescimento foi inferida.

## 4. Banco de dados

### 4.1 Conexões, locks e cache

Nos 1.595 snapshots disponíveis entre 10/08 e 16/08:

| Indicador | Resultado |
|---|---:|
| Conexões — média | 29,13 |
| Conexões — P50 | 30 |
| Conexões — P95 | 43 |
| Conexões — pico | 62 |
| Máximo de consultas longas no snapshot | 1 |
| Máximo de sessões `idle in transaction` | 0 |
| Delta de deadlocks registrado | 0 |

Na fotografia de 16/08 havia 31 conexões de clientes, nenhuma consulta de outro
cliente ativa, nenhum cliente aguardando lock e nenhuma sessão
`idle in transaction`. O número 62 inclui processos internos e snapshots; não
significa 62 usuários simultâneos.

| Cache | Resultado atual |
|---|---:|
| Banco (`pg_stat_database`) | 99,9827% |
| Heap das tabelas de usuário | 99,8934% |
| Índices das tabelas de usuário | 99,5069% |

Os três valores continuam altos. O cache de índices deverá ser acompanhado nas
mesmas janelas, mas esta fotografia não sustenta upgrade de memória.

### 4.2 Janelas comparáveis em horário de Brasília

As janelas foram inferidas dos snapshots horários disponíveis, ainda com menos
de sete dias completos. Devem ser reconfirmadas após uma semana adicional.

| Perfil | Janela inicial | Evidência observada |
|---|---|---|
| Alta atividade | 09:00–12:59 | médias horárias entre 32,3 e 35,9; P95 de até 55 |
| Média atividade | 14:00–17:59 | médias horárias entre 29,4 e 33,3; P95 de 40 a 46 |
| Baixa atividade | 19:00–22:59 | médias horárias entre 23,8 e 26,6; P95 em geral entre 31 e 33 |

Toda comparação antes/depois deve usar o mesmo perfil, duração e dia útil ou
fim de semana equivalente.

### 4.3 Custo por família de workload

Janela: desde o reset de `pg_stat_statements` em 14/08/2026 13:25 UTC.

| Família | Calls | Tempo total | WAL | Leitura correta |
|---|---:|---:|---:|---|
| Realtime | 180.304 | 1.382.039 ms | 26.735 B | maior tempo acumulado; polling/list changes |
| Marketing | 424.331 | 132.594 ms | 968.845.152 B | principal origem de WAL |
| Dispatcher da plataforma | 2.768 | 116.184 ms | — | execução recorrente relevante |
| Webchat | 35.984 | 63.420 ms | 67.123.050 B | inclui lookup com máximo de 3.142 ms |
| Memória semântica | 181 | 58.528 ms | 20.450.483 B | média de aproximadamente 323 ms por insert |
| Saúde da plataforma | 554 | 30.147 ms | 5.144.336 B | coletor periódico |

O Realtime domina tempo acumulado, mas o marketing domina escrita. São
problemas diferentes e não devem ser tratados pela mesma solução.

### 4.4 Statements e consumidores prioritários

| Alvo | Evidência | Consumidor conhecido | Fase candidata |
|---|---|---|---|
| `marketing_conversion_metrics_daily` | 136.801 upserts; ~343,7 MB de WAL | `marketing-sync` | Fase 2 |
| `marketing_insights_daily` | 157.078 upserts; ~323,7 MB de WAL | `marketing-sync` | Fase 2 |
| `marketing_ads` | 23.365 upserts no statement principal; ~129,5 MB de WAL | `marketing-sync` | Fase 2/6 |
| lookup de metadata em `webchat_messages` | máximo de 3.142 ms na janela | fluxos de webchat | Fase 4/5 |
| insert em `lead_semantic_memory` | média ~323 ms; máximo ~1.210 ms | memória semântica | Fase 4/6 |
| `dispatch_due_platform_workers` | 2.766 calls; média ~42 ms | dispatcher consolidado | observar |

As contagens são cumulativas da janela, não equivalem a um único ciclo do cron.

### 4.5 Escritas e tamanhos das relações-alvo

| Tabela | Linhas vivas aprox. | Updates na janela estatística | Tamanho total | Observação |
|---|---:|---:|---:|---|
| `lead_semantic_memory` | 181 | 0 | 101,8 MB | 45,0 MB de índices e 55,0 MB de TOAST/auxiliar |
| `webchat_messages` | — | — | 41,5 MB | alvo do lookup lento observado |
| `journey_events` | 1.577 | — | 41,5 MB | statement com máximo ~1.342 ms |
| `marketing_ads` | 138 | 23.365 | 34,8 MB | 34,2 MB em índices |
| `webhook_logs` | 275 | — | 28,3 MB | aproximadamente 14,5 MB de TOAST/auxiliar |
| `webchat_conversations` | 3.801 | 3.845 | 10,7 MB | consulta inicial do Cérebro sem limite |
| `leads` | 6.516 | 421 | 5,1 MB | volume atual moderado |
| `marketing_conversion_metrics_daily` | 4.980 | 1.068.165 | 3,2 MB | 1.066.645 updates HOT |
| `marketing_insights_daily` | 884 | 157.062 | 2,0 MB | 155.411 updates HOT |

Tabelas pequenas com grande número de updates reforçam regravação, não falta de
armazenamento. O índice de `marketing_ads` e o vetor de memória semântica só
podem ser alterados depois de confirmar consumidores e planos na Fase 6.

### 4.6 Crons

Existem oito jobs canônicos ativos. Na janela de sete dias observada, os dois
dispatchers mais frequentes tiveram:

| Job | Execuções | Média registrada | Máximo | Falhas |
|---|---:|---:|---:|---:|
| `platform-worker-dispatcher-every-minute` | 3.319 | 0,059 s | 29,498 s | 2 |
| `marketing-sync-every-10min` | 332 | 0,019 s | 0,083 s | 0 |

O tempo de `marketing-sync-every-10min` mede o despacho HTTP dentro do cron, não
a duração completa da Edge Function. A Fase 2 deverá produzir métricas próprias
de duração, páginas, itens alterados e watermark.

## 5. Aplicação

### 5.1 Central de Operações

O caminho estático confirmado em `OperationCenter.tsx` é:

| Hook | Requests base |
|---|---:|
| `useHealthKpis` | 9 |
| `useOperationPriorities` | 5 |
| `useTeamPerformance` | 6 quando há vendedores |
| `useRealtimeOps` | 11 |
| `useLeadsAtRisk` | 1 |
| `useAIRadarInsights` | 5, mais 1 lookup de perfil quando necessário |
| **Total** | **37–38** |

Os hooks usam `staleTime` entre 30 e 60 segundos. Remount/refoco após a expiração
pode reproduzir o burst. O orçamento aprovado pelo PRD é no máximo duas chamadas
de dados na abertura e P95 de até 500 ms para a resposta agregada.

A tela administrativa foi aberta com uma sessão autenticada durante a coleta e
carregou normalmente. A ferramenta disponível não expôs Resource Timing, TTFB
ou tempos individuais de fetch; esses campos permanecem **não medidos**, em vez
de receber valores estimados ou mockados.

### 5.2 Cérebro e consultas volumosas

`useCerebroRealData.ts` consulta inicialmente todas as
`webchat_conversations` elegíveis sem `.limit()`. Consultas posteriores já
aplicam limites parciais, mas isso não limita o conjunto inicial. O orçamento da
Fase 4 exige paginação/limite explícito e nenhum request ilimitado nos fluxos
priorizados.

## 6. Orçamento inicial de performance

| Métrica | Baseline | Orçamento/meta |
|---|---:|---:|
| Requests de dados — Central | 37–38 | ≤ 2 |
| P95 da resposta agregada — Central | não medido | ≤ 500 ms; alvo 250 ms |
| P95 de conexões | 43 | < 45 após estabilização |
| Pico de clientes | separar no pós-rollout | < 45 |
| Upserts de marketing | 424.331 calls da família na janela | redução ≥ 90% em janela equivalente |
| WAL de marketing | ~968,8 MB na janela | redução ≥ 80% em janela equivalente |
| Sobreposição do marketing | não instrumentada | zero |
| Requests ilimitados do Cérebro | 1 confirmado | zero |
| Deadlocks introduzidos | 0 | 0 |

## 7. Pendências para fechar o gate da Fase 1

- instrumentar de forma sanitizada a Edge Function `marketing-sync` para expor
  duração, janela, páginas, lidos, alterados, inalterados, gravados e watermark;
- obter TTFB, duração e tempo até dados úteis da Central em cenário controlado;
- registrar taxa de erro, timeout, cancelamento e refetch da Central;
- repetir a coleta nas três janelas após cada rollout por 24 horas;
- reconfirmar as janelas horárias após pelo menos sete dias completos.

Nenhuma dessas pendências autoriza publicar código ou alterar produção. A
instrumentação da Edge Function faz parte do desenho da Fase 2 e requer o gate
específico de segurança, testes e rollback antes da implementação.

## 8. Próxima decisão

Com o baseline atual, o próximo pacote de desenho é a **Fase 2 — marketing
incremental e em lote**. Em paralelo pode ser preparado, sem publicar na mesma
onda, o desenho da **Fase 3 — RPC agregadora da Central**. Índices e compute
permanecem bloqueados até existirem medições pós-otimização comparáveis.
