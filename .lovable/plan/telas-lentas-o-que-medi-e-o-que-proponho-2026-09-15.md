# Telas lentas: o que medi e o que proponho

## Estado do banco agora (medido)

O banco em si está saudável neste momento — não é queda:

- Banco e conexões: no ar, 20 de 60 conexões em uso, 0 reinícios.
- Memória: 59%. Disco: 19%. Tamanho: 702 MB.
- Nenhum erro de banco na janela de registro disponível (última hora).
- Transações revertidas acumuladas desde o último reinício: 156.875 (herança de erros anteriores, não há erro ativo agora).

Ou seja: a lentidão que você sente não vem de indisponibilidade, vem de **peso das telas + algumas gravações caras**.

## Os gargalos que apareceram

**1. Tabelas pequenas ocupando espaço enorme (nunca compactadas)**
- Memória de conversas com IA: 733 registros ocupando **147 MB** (é a maior tabela do sistema).
- Eventos de rastreamento: 515 registros → 57 MB.
- Anúncios de marketing: 36 registros → 35 MB.
- Registros de webhook: 33 MB.
- Público de campanhas: 0 registros → 10 MB.
Várias dessas nunca passaram por manutenção automática, o que deixa toda leitura mais lenta.

**2. Gravações caras**
- Cada gravação de memória de conversa da IA leva em média **0,4 s** (pico 1,7 s), somando 5 minutos de processamento do banco. É a operação nº 1 e nº 2 em custo.

**3. Volume de chamadas repetidas**
- Uma consulta de conexões de WhatsApp foi chamada **133.810 vezes**. Cada uma é rápida, mas o volume mantém o banco ocupado o tempo todo.

**4. A tela de Webhooks pede dados demais**
- Ela carrega **todos** os exemplos de requisição do webhook, sem limite, e até 100 registros de histórico **completos** (corpo e cabeçalhos inteiros de cada chamada). Hoje há 9.328 registros de histórico, com corpos de até 17 KB. É por isso que essa tela em especial demora e às vezes falha.

**5. O aplicativo em si é pesado para carregar**
- O pacote principal do sistema tem 3,3 MB e o painel de Super Admin carrega ~30 telas de uma vez, mesmo que você abra só uma.

## Plano

### Etapa 1 — Aliviar a tela de Webhooks (efeito imediato, é a que você citou)
1. Carregar os exemplos de requisição em páginas (os mais recentes primeiro), em vez de todos de uma vez.
2. Na lista de histórico, buscar só o resumo (data, status, tempo, resultado) e trazer o conteúdo completo apenas ao abrir um item.
3. Mostrar aviso de carregamento e mensagem clara em caso de falha, em vez da tela em branco.

### Etapa 2 — Manutenção do banco (sem apagar nada)
4. Compactar as tabelas inchadas (memória da IA, rastreamento, marketing, webhooks, campanhas) e atualizar as estatísticas. Isso devolve espaço e acelera as leituras, sem excluir registro algum.
5. Reavaliar depois: se o espaço voltar a crescer, aí sim conversamos sobre limpeza de histórico antigo (você preferiu decidir isso depois).

### Etapa 3 — Reduzir o custo das gravações da IA
6. Gravar as memórias de conversa em lote e fora do caminho da resposta, para que a demora de 0,4 s por gravação não segure o atendimento.
7. Reduzir as consultas repetidas de conexão de WhatsApp, guardando o resultado por alguns minutos em vez de consultar a cada mensagem.

### Etapa 4 — Deixar as telas abrirem mais rápido
8. Carregar cada tela do Super Admin só quando ela é aberta.
9. Carregar sob demanda os recursos pesados (planilhas, editores) e otimizar as imagens do sistema.
10. Medir antes e depois: tempo de abertura das telas de Webhooks, Atendimentos e Leads.

## Detalhes técnicos
- Consultas: `useWebhooks.ts` (`useWebhookSamples` sem limite e `useWebhookLogs` com `select('*')`), painel de amostras de webhook.
- Manutenção: `VACUUM (ANALYZE)` em `lead_semantic_memory`, `tracking_events`, `marketing_ads`, `webhook_logs`, `campaign_targets`, `tracking_visitors`. Sem migration de schema e sem `DELETE`.
- Gravações: `lead_semantic_memory` (índice vetorial HNSW encarece cada `INSERT`) — agrupar em lote no fluxo de memória; cache curto na resolução de instância Evolution.
- Frontend: `SuperAdmin.tsx` com carregamento tardio por painel; `xlsx` sob demanda.
- Nada de divisão manual de bibliotecas React/Radix (já causou tela preta).
- Sem alterar dados, regras do bot, chaves ou envio de mensagens.

Sugestão: aprovar Etapas 1 e 2 primeiro, medir de novo, e então seguir para 3 e 4.
