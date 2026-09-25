# Plano enxuto de implementação — Agente Orquestrador

**Data:** 01/09/2026

**Status:** implementação local concluída — aguardando implantação controlada

**Produção alterada:** não

**Banco de produção alterado:** não

**Migration local preparada:** sim — `20260901120000_orchestrator_channel_ownership_and_followup_route.sql`

**Código funcional local alterado:** sim

> Este documento substitui a proposta mais abrangente anterior. O objetivo agora
> é fazer a estrutura já existente funcionar de ponta a ponta, sem criar novos
> módulos de configuração e sem redesenhar Produtos, Integrações ou Supervisor.

## 1. Correção de direção

O plano anterior ampliou demais a solução. Ele descreveu novas entidades,
estados e telas quando boa parte da estrutura necessária já existe:

- o tipo **Orquestrador** já existe no editor;
- a aba **Roteamento** já seleciona produtos e agentes;
- a aba **Canais** já seleciona conexões;
- as escolhas já são salvas no próprio agente;
- a conversa já guarda produto, agente e estado do orquestrador;
- o runtime já classifica produto + intenção e encaminha a um especialista;
- follow-up já possui agente, produto e conversa na fila.

Portanto, não devemos criar outro centro de configuração. A frase da versão
anterior sobre alterar responsabilidades de Integrações e Produtos foi removida
porque esses locais não precisam ser modificados neste projeto.

## 2. Parecer técnico atualizado

A mudança mínima e correta é manter **um Orquestrador geral por organização**,
como o modelo atual já suporta, e fazê-lo:

1. atender somente os canais selecionados na aba **Canais**;
2. conhecer somente os produtos selecionados no **Vínculo/Roteamento**;
3. encaminhar somente para os agentes selecionados em **Roteamento**;
4. permanecer fora da conversa depois que o especialista assumir;
5. voltar a atuar apenas quando não existir atendimento válido ou quando o
   período de inatividade realmente expirar;
6. respeitar a origem de follow-ups para que a resposta volte ao agente correto.

Não recomendo criar agora um segundo nível de “Orquestrador do Produto”. O motor
atual já classifica **produto e intenção na mesma chamada** e pode encaminhar
diretamente para SDR, closer, suporte ou financeiro do produto. Um segundo
orquestrador aumentaria custo, latência e risco sem resolver uma lacuna atual.

Se no futuro houver uma regra complexa dentro de um produto que não caiba na
matriz atual, ela poderá ser avaliada separadamente. Não faz parte deste plano.

## 3. O que será preservado

### 3.1 Editor atual

Serão preservadas as abas atuais:

- Identidade;
- Objetivo;
- Boas-vindas;
- Roteamento;
- Canais;
- Testar.

Não será criado novo wizard, nova página ou novo menu administrativo.

### 3.2 Armazenamento atual

Serão reaproveitados:

- `product_agents` para o agente e seu `tool_configs`;
- `tool_configs.routing_products` para os produtos selecionados;
- `tool_configs.routing_agents` para os agentes de destino selecionados;
- `product_agent_connections` para os canais selecionados;
- `organization_orchestrator_config` para indicar qual é o Orquestrador ativo;
- `webchat_conversations.product_id` para o produto da conversa;
- `webchat_conversations.current_agent_id` para o especialista atual;
- `webchat_conversations.orchestrator_state` para triagem/atendimento;
- `webchat_conversations.orchestrator_context` para o contexto curto;
- `webchat_conversations.orchestrator_question_count` para o limite de
  desambiguação;
- `webchat_conversations.metadata` para uma trava temporária de rota;
- `ai_outreach_queue` para reconhecer agente, produto e conversa do follow-up;
- `orchestration_logs` para auditoria, depois de corrigir sua gravação.

Não serão propostas novas tabelas de escopo, sessão, afinidade ou route claim.

## 4. Como a configuração deve ficar

### 4.1 Identidade e Vínculo

O tipo continua sendo **Orquestrador** e o agente continua global, pois o banco e
o runtime atuais suportam um Orquestrador ativo por organização.

No bloco **Vínculo**, a interface deverá mostrar os produtos atendidos pelo
Orquestrador utilizando o mesmo array já existente:

```text
tool_configs.routing_products
```

Não haverá uma segunda seleção independente. Se os produtos forem exibidos no
Vínculo, a aba Roteamento apenas reutilizará essa seleção para mostrar os
destinos. Assim não haverá dois lugares salvando listas diferentes.

Mudança visual mínima recomendada:

- manter o rótulo `Global`;
- trocar `Sem produto` por `Atende vários produtos selecionados`;
- exibir abaixo os produtos selecionáveis;
- validar ao menos um produto antes de ativar.

### 4.2 Roteamento

A aba atual será mantida e melhorada, sem criar outra matriz.

Ela deverá:

- mostrar somente os produtos selecionados no Vínculo;
- listar os agentes ativos de cada produto;
- permitir selecionar os destinos já salvos em
  `tool_configs.routing_agents`;
- indicar claramente quais papéis existem: SDR, closer, suporte, financeiro e
  personalizado;
- alertar quando um produto não possui nenhum destino válido;
- impedir ativação quando houver produto selecionado sem especialista nem
  fallback humano;
- remover a mensagem atual “Orquestrador atenderá direto”.

O Orquestrador foi definido no próprio template como classificador. Se não
existir especialista, a saída segura é humano, não fazer o Orquestrador assumir
uma conversa de vendas ou suporte.

### 4.3 Canais

A aba **Canais** já possui a seleção correta e continuará usando:

```text
product_agent_connections
```

As melhorias serão apenas:

- mostrar se a conexão está ativa;
- mostrar se já está vinculada a outro agente;
- desabilitar uma conexão ocupada;
- impedir o salvamento de conflito;
- garantir a mesma trava no banco;
- diferenciar canal herdado do Orquestrador e canal direto do especialista.

Não será criada configuração de número em Produtos ou em Integrações.

#### 4.3.1 Quem é a entrada principal

Quando um Orquestrador ativo seleciona um canal e um produto, ele passa a ser a
**entrada principal daquele produto naquele canal**.

Exemplo:

```text
Orquestrador Geral
├── Canal: WhatsApp 5534...
├── Produto: FlowSell White Label
└── Destinos: Sofia (SDR), Ana (Closer), Mia (Personalizado)
```

Quando uma mensagem chega nesse WhatsApp:

1. o Orquestrador recebe a entrada;
2. identifica o produto e a intenção;
3. atribui a conversa a Sofia, Ana ou Mia;
4. a conexão original permanece gravada na conversa;
5. o especialista responde pelo mesmo WhatsApp, sem possuir um segundo vínculo
   com essa conexão.

O canal será persistido uma única vez em `product_agent_connections`, no agente
que é seu proprietário de entrada. A herança dos especialistas será calculada
pelos produtos e agentes selecionados no Orquestrador; ela não criará linhas
duplicadas na tabela.

#### 4.3.2 Como fica a aba Canais do SDR, closer e demais especialistas

Para um agente cujo produto está selecionado no Orquestrador ativo, a aba
**Canais** continuará existindo, mas mostrará dois significados dentro da mesma
tela:

1. **Canais herdados do Orquestrador** — somente leitura, com cadeado e o texto
   `Gerenciado por <nome do Orquestrador>`;
2. **Canais diretos adicionais** — conexões livres que podem ser selecionadas
   para chegar diretamente àquele especialista.

Um canal herdado não aparecerá como um checkbox comum selecionável e não será
salvo novamente no especialista. Isso evita a impressão de que SDR, closer e
suporte precisam marcar o mesmo número.

Para especialistas de um produto coberto pelo Orquestrador:

- deixar os canais diretos desmarcados significa usar somente os **canais
  herdados do Orquestrador**;
- não significa mais `atender em qualquer conexão`;
- uma resposta normal usa sempre a conexão da própria conversa;
- um follow-up usa a conexão da conversa e preserva agente/produto de origem;
- vários especialistas do mesmo produto podem responder no mesmo canal herdado,
  porque quem decide entre eles é o Roteamento, não a posse da conexão.

Para agentes que não pertencem a produto coberto por um Orquestrador ativo, o
comportamento atual `vazio = qualquer conexão` será preservado temporariamente
por compatibilidade.

#### 4.3.3 Canal direto adicional

Se um especialista selecionar uma conexão livre que não pertence ao
Orquestrador, essa conexão será tratada como entrada direta.

Exemplo:

```text
WhatsApp geral → Orquestrador → SDR/Closer/Suporte
WhatsApp exclusivo do Suporte → Suporte diretamente
```

Ao selecionar um canal direto, a interface deverá avisar:

> Mensagens recebidas neste canal irão diretamente para este agente e não
> passarão pelo Orquestrador.

A mesma conexão nunca poderá ser simultaneamente:

- entrada do Orquestrador;
- canal direto de um especialista;
- canal direto de outro especialista.

#### 4.3.4 Mudanças no Orquestrador

Quando um produto for removido do Orquestrador:

- seus especialistas deixam de herdar imediatamente os canais dele;
- canais diretos próprios permanecem inalterados;
- conversas já atribuídas continuam com o especialista até fechamento,
  transferência ou expiração da regra de inatividade;
- a interface deverá alertar se o produto ficará sem nenhuma entrada automática.

Quando o Orquestrador for desativado:

- nenhum canal herdado será apagado ou transferido automaticamente;
- os vínculos diretos dos especialistas continuam funcionando;
- os canais que pertenciam ao Orquestrador seguem reservados, mas deixam de
  iniciar atendimento automático até reativação ou troca explícita de
  proprietário;
- a desativação deverá exibir esse impacto antes da confirmação.

#### 4.3.5 Regra resumida

| Situação | Quem recebe primeiro | Canal no especialista |
|---|---|---|
| canal selecionado no Orquestrador + produto coberto | Orquestrador | herdado, somente leitura |
| canal livre selecionado diretamente no especialista | especialista | vínculo direto editável |
| especialista roteado em conversa existente | especialista atual | usa a conexão da conversa |
| resposta a follow-up | agente de origem | usa a conexão da conversa |
| canal ocupado por outro agente | proprietário atual | seleção bloqueada |

### 4.4 Conhecimento mínimo

O botão **Buscar conhecimento mínimo** será colocado junto de cada produto
selecionado, dentro do fluxo atual do agente.

Ele deverá usar dados que já existem no produto e salvar um resumo curto dentro
do `tool_configs` do Orquestrador, por exemplo:

```text
tool_configs.orchestrator_product_context[product_id]
```

Conteúdo mínimo:

- nome;
- descrição curta;
- aliases, se informados;
- principais problemas/casos de uso;
- sinais que diferenciam aquele produto dos demais.

Para evitar uma nova Edge Function e uma chamada de IA desnecessária, o resumo
é montado deterministicamente com os campos existentes do produto e salvo no
agente. Não é copiado o cérebro completo do produto.

A interface mostrará apenas:

- `Não buscado`;
- `Atualizado`;
- `Desatualizado`;
- botão `Buscar` ou `Atualizar`.

Não será criada tabela exclusiva de conhecimento nesta etapa.

## 5. O que o código já faz

O runtime existente já possui a base do comportamento correto:

1. consulta `organization_orchestrator_config`;
2. executa boas-vindas/menu quando configurado;
3. chama `runOrchestrator`;
4. classifica produto e intenção;
5. procura um agente pelo papel esperado;
6. grava `current_agent_id`, `product_id` e
   `orchestrator_state = em_atendimento`;
7. nas mensagens seguintes, carrega o especialista já atribuído.

Logo, não precisamos implementar um novo motor. Precisamos corrigir os pontos em
que o motor atual ignora ou contradiz a configuração da tela.

## 6. Lacunas reais encontradas

### 6.1 Criar o Orquestrador não o torna Orquestrador ativo

Existe o hook de `organization_orchestrator_config`, mas ele não está conectado
ao salvamento do `AgentEditor`.

Consequência: criar e ativar um agente do tipo Orquestrador não garante que o
runtime passe a utilizá-lo.

Correção mínima:

- ao salvar/ativar um Orquestrador, atualizar a configuração existente da
  organização;
- se já houver outro, pedir confirmação antes de substituí-lo;
- ao desativar o Orquestrador atual, desabilitar sua configuração;
- não criar outro mecanismo de ativação.

### 6.2 Produtos selecionados são ignorados pelo runtime

A tela salva `tool_configs.routing_products`, mas o runtime busca os produtos da
organização sem aplicar essa lista.

Além disso, a consulta atual usa `products.is_active`, enquanto a tela trabalha
com `products.status`. Isso pode deixar a lista de classificação vazia ou causar
erro, conforme o schema aplicado.

Correção mínima:

- carregar o `tool_configs` do Orquestrador;
- consultar pelo campo real de status;
- limitar a consulta aos IDs de `routing_products`;
- rejeitar qualquer `produto_id` retornado pela IA que não esteja nessa lista;
- preservar compatibilidade: configuração antiga sem o array usa todos os
  produtos válidos; array vazio bloqueia ativação.

### 6.3 Agentes selecionados são ignorados pelo runtime

A tela salva `tool_configs.routing_agents`, mas a busca do especialista escolhe
qualquer agente ativo do produto pelo tipo e `is_default`.

Correção mínima:

- limitar os candidatos aos IDs selecionados;
- validar que pertencem à mesma organização;
- validar que pertencem ao produto classificado ou são globais permitidos;
- usar a ordem atual por papel e agente padrão somente dentro da lista permitida;
- se nenhum destino permitido estiver disponível, encaminhar para humano.

### 6.4 Canais selecionados não controlam integralmente o Orquestrador

A tela salva as conexões, mas o fluxo de entrada ainda possui caminhos legados
por `evolution_instance_id`. Ao selecionar uma Evolution, o editor também
preenche esse campo legado com a primeira conexão.

Em uma conversa nova, o webhook pode interpretar o próprio Orquestrador como
“agente dedicado da instância” e atribuí-lo diretamente, pulando a triagem.

Correção mínima:

- tratar vínculo de conexão de agente `orchestrator` como permissão para iniciar
  triagem, não como especialista dedicado;
- iniciar a conversa com `current_agent_id = null` e estado de triagem;
- verificar os canais selecionados antes de executar o Orquestrador;
- se houver canais selecionados, não executar o Orquestrador nos demais;
- manter compatibilidade do campo legado somente durante a transição.

### 6.5 A mesma conexão pode ser selecionada por vários agentes

A unicidade atual impede repetição da mesma conexão no mesmo agente, mas não
impede que a conexão seja vinculada a outro agente.

Correção mínima:

- identificar os conflitos existentes em consulta somente leitura;
- decidir manualmente o proprietário de cada conflito;
- filtrar/desabilitar na interface;
- criar uma única migration incremental com propriedade exclusiva por
  organização, tipo e ID da conexão;
- manter vínculos conflitantes legados sem proprietário até a decisão explícita
  no editor, sem apagar ou escolher um agente silenciosamente.

Essa é a única mudança estrutural de banco prevista neste plano.

### 6.6 Prompt personalizado pode remover o contrato obrigatório

Hoje `additional_prompt`, quando preenchido, substitui o template padrão do
Orquestrador. Se o texto não contiver lista de produtos e contrato de saída, o
classificador pode operar sem o contexto necessário.

Correção mínima:

- manter sempre o contrato interno, a lista de produtos e o JSON esperado;
- tratar `additional_prompt` somente como instrução complementar;
- anexar o conhecimento mínimo dos produtos selecionados;
- nunca permitir que texto personalizado remova as restrições do classificador.

### 6.7 Log de orquestração usa nomes incompatíveis

O insert atual utiliza campos diferentes dos definidos em
`orchestration_logs`. Como a gravação é best-effort, o atendimento continua e o
erro pode ficar escondido.

Correção mínima:

- alinhar o insert aos campos existentes;
- registrar produto, intenção, confiança, ação e agente escolhido;
- não criar nova tabela de auditoria;
- não registrar telefone ou conteúdo pessoal além do necessário.

### 6.8 Teste não prova a mesma configuração da produção

A aba **Testar** já existe, mas deve usar exatamente:

- produtos selecionados;
- conhecimento mínimo salvo;
- agentes permitidos;
- confiança e limite de perguntas;
- mesma regra de fallback.

Não será criado outro simulador. O teste atual será alinhado ao resolvedor real.

## 7. Fluxo final esperado

### 7.1 Primeira mensagem em um canal atendido pelo Orquestrador

```mermaid
flowchart TD
  A[Mensagem recebida] --> B{Humano atendendo?}
  B -- Sim --> H[Manter humano]
  B -- Não --> C{Há rota válida de follow-up?}
  C -- Sim --> F[Voltar ao agente do follow-up]
  C -- Não --> D{Especialista atual ainda válido?}
  D -- Sim --> E[Continuar com o especialista]
  D -- Não --> O[Orquestrador classifica produto + intenção]
  O --> R{Produto e agente permitidos?}
  R -- Sim --> S[Salvar produto e especialista]
  R -- Não --> X[Perguntar para esclarecer ou enviar ao humano]
```

### 7.2 Mensagens seguintes

Depois que o Orquestrador grava:

```text
orchestrator_state = em_atendimento
current_agent_id = especialista
product_id = produto
```

as mensagens seguintes devem ir diretamente ao especialista. O Orquestrador
não classifica novamente cada mensagem.

### 7.3 Canal dedicado já vinculado a especialista

O comportamento existente será mantido: um canal dedicado a um especialista de
produto pode pular o Orquestrador geral.

O especialista não deve selecionar também o canal que pertence ao
Orquestrador. Nesse canal ele participa como destino herdado do Roteamento. A
seleção direta fica reservada apenas para outro canal livre que realmente deva
ignorá-lo e chegar naquele especialista.

Não será criado um Orquestrador de produto intermediário nesta etapa.

## 8. Inatividade e retorno ao Orquestrador

Hoje há reset fixo depois de seis horas em mais de um ponto do código. Esse
reset pode apagar `current_agent_id` e devolver a conversa ao Orquestrador mesmo
quando o cliente está respondendo a um follow-up legítimo.

Mudança mínima:

1. retirar a constante duplicada de seis horas;
2. ler uma configuração única no `tool_configs` do Orquestrador;
3. antes do reset, verificar:
   - humano ativo;
   - rota de follow-up ainda válida;
   - especialista ativo;
   - última mensagem outbound e sua origem;
4. resetar somente quando nenhuma dessas proteções se aplicar;
5. limpar agente e contexto em uma única operação idempotente.

Configuração sugerida, sem nova coluna:

```text
tool_configs.orchestrator_inactivity_hours
tool_configs.followup_route_hours
```

Os valores definitivos não serão inventados no desenvolvimento. Devem ser
escolhidos com base no histórico já analisado e validados em piloto, pois há
respostas de follow-up depois de 6h, 24h e vários dias.

## 9. Continuidade de follow-up

Não será criada uma tabela nova de reserva de rota. A estrutura atual já possui:

- `ai_outreach_queue.agent_id`;
- `ai_outreach_queue.product_id`;
- `ai_outreach_queue.conversation_id`;
- origem `ai_followup` no metadata da mensagem;
- `metadata` JSONB na conversa.

### 9.1 Ao enviar o follow-up

Depois que o provedor confirmar o envio, o cron deverá, se não houver humano
ativo:

- manter a mesma conexão da conversa, como já tenta fazer;
- gravar `current_agent_id` com o agente do item;
- gravar `product_id` com o produto do item ou do agente;
- manter `orchestrator_state = em_atendimento`;
- gravar em `conversation.metadata` uma rota temporária contendo agente,
  produto, queue ID, criação e expiração.

### 9.2 Quando o cliente responder

O webhook deverá:

- verificar a rota temporária antes do reset por inatividade;
- entregar diretamente ao agente de origem se ele estiver ativo;
- se o agente estiver inativo, preservar o produto e usar o fallback permitido;
- nunca enviar a resposta ao Orquestrador geral enquanto a rota estiver válida;
- marcar a rota como consumida/removê-la de forma idempotente;
- pausar ou encerrar a régua de silêncio depois que o cliente respondeu;
- somente iniciar nova régua após nova resposta do agente e novo silêncio.

### 9.3 Quando não existe conversa anterior

O fallback genérico de conexão não pode escolher um número arbitrário e depois
esperar continuidade correta. Esse cenário deve:

- criar/localizar a conversa com agente, produto e conexão definidos antes do
  envio; ou
- não enviar e retornar erro de configuração claro.

Não faz parte deste plano criar um novo módulo de outbound; apenas impedir perda
de origem no fluxo existente.

## 10. Precedência mínima

Sem criar uma nova máquina de estados, os caminhos atuais devem obedecer:

1. humano ativo;
2. resposta a follow-up com rota válida;
3. `current_agent_id` ativo em conversa em atendimento;
4. canal dedicado a especialista;
5. Orquestrador habilitado e permitido no canal;
6. fallback humano.

Palavras-chave e agente padrão não podem sobrescrever humano, follow-up ou
especialista já atribuído. Elas podem participar apenas quando ainda não existe
responsável válido ou quando uma regra explícita de transferência for executada.

## 11. Plano por fases

### Fase 0 — Confirmar baseline e conflitos

**Objetivo:** preparar a correção sem mudar o banco de produção.

Atividades:

- listar todas as conexões vinculadas a mais de um agente;
- identificar o Orquestrador que deverá ser o ativo;
- mapear produtos/agentes selecionados no agente atual;
- criar casos sintéticos de produto, intenção, canal, continuidade e follow-up;
- registrar comportamento atual da aba Testar;
- definir valores candidatos de inatividade e rota de follow-up.

Saída: inventário sanitizado e autorização para implementar.

### Fase 1 — Fazer a configuração existente ser respeitada

**Objetivo:** corrigir o núcleo sem alterar a interface além de mensagens e
validações.

Alterações:

- conectar salvar/ativar ao `organization_orchestrator_config` existente;
- corrigir consulta de produtos;
- aplicar `routing_products` no classificador;
- aplicar `routing_agents` na seleção do especialista;
- aplicar conexões selecionadas antes de executar o Orquestrador;
- impedir que o vínculo legado trate Orquestrador como especialista dedicado;
- tornar prompt complementar aditivo;
- corrigir `orchestration_logs`;
- impedir override posterior por palavra-chave/agente padrão.

Banco: nenhuma migration prevista.

Gate: em teste controlado, o Orquestrador só usa produtos, agentes e canais
selecionados.

### Fase 2 — Melhorias mínimas no editor

**Objetivo:** deixar claro o que já está sendo configurado.

Alterações:

- mostrar produtos atendidos no Vínculo usando `routing_products`;
- evitar seleção duplicada na aba Roteamento;
- filtrar agentes de destino pelos produtos escolhidos;
- melhorar alertas de cobertura;
- mostrar, nos especialistas, canais herdados do Orquestrador como somente
  leitura;
- permitir canal direto adicional somente quando a conexão estiver livre;
- mostrar conexão ocupada e bloquear conflito;
- garantir que a herança não crie novo registro em
  `product_agent_connections`;
- validar configuração antes de ativar;
- manter as seis abas existentes.

Banco: ainda nenhuma migration.

Gate: o usuário configura Orquestrador, produtos, destinos e canais dentro do
editor atual sem dúvida sobre qual informação é válida.

### Fase 3 — Trava definitiva da conexão

**Objetivo:** impedir que o mesmo canal dedicado seja salvo em dois agentes.

Alterações:

- resolver manualmente vínculos já conflitantes;
- criar migration incremental com unicidade da conexão por organização;
- tratar erro de concorrência no salvamento;
- validar importação, duplicação e edição simultânea;
- preparar rollback compensatório.

Banco: uma migration incremental, não aplicada pelo agente.

Gate: não existe conexão com mais de um agente proprietário.

### Fase 4 — Conhecimento mínimo

**Objetivo:** melhorar a identificação sem criar novo cérebro.

Alterações:

- adicionar botão Buscar/Atualizar nos produtos selecionados;
- ampliar a geração existente para resumo curto;
- salvar o resultado no `tool_configs` do agente;
- injetar o resumo no prompt obrigatório;
- marcar desatualizado quando a fonte relevante mudar;
- usar o mesmo conteúdo no Testar e no runtime.

Banco: nenhuma tabela ou coluna nova.

Gate: mensagens indiretas distinguem os produtos selecionados na base de teste.

### Fase 5 — Inatividade e follow-up

**Objetivo:** preservar o responsável correto quando o cliente retorna.

Alterações:

- centralizar regra de inatividade;
- remover resets fixos e duplicados de seis horas;
- gravar a rota temporária no metadata da conversa após follow-up enviado;
- priorizar essa rota no webhook;
- preservar produto quando o agente estiver inativo;
- encerrar/pausar régua quando o cliente responder;
- validar respostas tardias e eventos duplicados.

Banco: usar campos atuais; migration somente se a implementação provar que o
metadata existente é insuficiente.

Gate: resposta a follow-up não volta ao Orquestrador durante sua validade.

### Fase 6 — Testes integrados e ativação gradual

**Objetivo:** validar sem ativar toda a organização de uma vez.

Ordem:

1. aba Testar com configuração real;
2. testes automatizados do resolvedor;
3. linha controlada com agentes de teste;
4. ativação de um conjunto pequeno de produtos;
5. ampliação após revisão dos logs;
6. certificação em Remix novo.

Gate: todos os critérios da seção 13 aprovados.

## 12. Arquivos e áreas provavelmente afetados

O escopo de implementação deverá ficar concentrado em:

- `src/components/admin/agents/AgentEditor.tsx`;
- `src/components/admin/agents/AgentOrchestratorRoutingTab.tsx`;
- `src/hooks/useProductAgents.ts`;
- `src/hooks/useOrchestratorConfig.ts`;
- `supabase/functions/_shared/orchestrator.ts`;
- `supabase/functions/webchat-bot/index.ts`;
- `supabase/functions/evolution-webhook/index.ts`;
- `supabase/functions/ai-followup-cron/index.ts`;
- uma migration incremental de unicidade, se aprovada.

Podem ser necessários ajustes equivalentes nos webhooks Meta/Instagram somente
se o teste demonstrar que eles não passam pelo mesmo resolvedor. Não será feito
refactor amplo de canais nesta etapa.

## 13. Testes obrigatórios

| Cenário | Resultado esperado |
|---|---|
| produto selecionado e agente permitido | encaminha ao especialista |
| produto não selecionado | não classifica para ele |
| agente do papel existe, mas não foi selecionado | não encaminha para ele |
| nenhum agente permitido | envia para humano |
| canal selecionado | Orquestrador executa |
| canal não selecionado | Orquestrador não executa |
| especialista de produto coberto abre a aba Canais | vê canal herdado bloqueado e identificado |
| especialista não seleciona canal direto | usa somente os canais herdados |
| Orquestrador encaminha para SDR/closer | especialista responde pela conexão da conversa |
| dois especialistas do produto usam canal herdado | nenhum vínculo duplicado é criado |
| mesmo canal em segundo agente | salvamento bloqueado |
| canal dedicado a especialista | pula Orquestrador geral |
| especialista escolhe outro canal livre | canal vira entrada direta e exibe aviso |
| produto removido do Orquestrador | herança some; conversas atribuídas são preservadas |
| Orquestrador desativado | herança para novas entradas para; vínculos diretos permanecem |
| primeira mensagem ambígua | faz uma pergunta curta |
| limite de perguntas atingido | envia para humano |
| segunda mensagem durante atendimento | mantém especialista |
| retorno antes da inatividade | mantém especialista |
| retorno após inatividade sem follow-up | volta ao Orquestrador |
| resposta tardia a follow-up válido | volta ao agente do follow-up |
| agente do follow-up inativo | mantém produto e usa fallback |
| humano ativo | nenhum agente IA responde |
| evento duplicado | uma única resposta |
| prompt complementar sem placeholders | produtos continuam disponíveis |
| aba Testar versus mensagem real | mesma decisão de rota |

Também serão obrigatórios:

- testes com duas organizações;
- RLS das estruturas já existentes;
- build e lint;
- `npm run audit:remix-db` quando houver migration;
- teste de migration em banco controlado e Remix novo;
- validação somente leitura depois da aplicação autorizada.

## 14. Riscos e mitigação

| Risco | Mitigação |
|---|---|
| conflito atual de conexão bloquear migration | inventário e decisão manual antes da constraint |
| usuário achar que precisa marcar a linha em todos os agentes | exibir canal herdado com cadeado e nome do Orquestrador |
| herança gerar duplicidade no banco | calcular herança em leitura, sem inserir vínculo no especialista |
| desativação deixar produto sem entrada | diagnóstico e aviso de impacto antes de confirmar |
| configuração antiga sem listas | `undefined = todos`; vazio exige correção antes de ativar |
| agente legítimo excluído da matriz | diagnóstico pré-ativação e fallback humano |
| prompt customizado quebrar classificação | contrato obrigatório sempre anexado |
| reset de inatividade apagar follow-up | rota temporária verificada antes do reset |
| metadata concorrente ser sobrescrito | merge atômico/idempotente e testes de webhook duplicado |
| canal não WhatsApp divergir | validar um canal por vez antes de ampliar |
| alteração afetar agente comum | condicionais exclusivas para `agent_type = orchestrator` |
| regressão em Remix | migration incremental, auditoria e teste em Remix novo |

## 15. Rollback

Antes da implementação de cada fase:

- manter feature flag ou condição de ativação pelo config existente;
- preservar o comportamento anterior quando o Orquestrador estiver desabilitado;
- separar mudanças de runtime, interface e migration em entregas pequenas;
- preparar testes de retorno ao agente padrão/humano;
- não apagar campos legados nesta etapa.

Se houver regressão:

- desabilitar `organization_orchestrator_config.is_enabled` pelo fluxo autorizado;
- reverter código pelo Git;
- republicar somente as Edge Functions afetadas;
- nunca editar migration aplicada;
- reverter constraint apenas por migration compensatória aprovada.

## 16. Fora de escopo

Este plano não inclui:

- nova configuração em Produtos;
- nova configuração em Integrações;
- alterações no Supervisor Multi-agente;
- novo wizard de criação;
- nova tabela de conhecimento;
- nova tabela de sessões ou route claims;
- Orquestrador separado por produto;
- refactor geral de todos os canais;
- mudança ampla em campanhas/cadências além da continuidade da resposta;
- remoção de campos legados;
- publicação ou aplicação direta no banco.

## 17. Critérios de conclusão

- [ ] criar/ativar o agente realmente habilita o Orquestrador correto;
- [ ] produtos selecionados na tela são os únicos fornecidos ao classificador;
- [ ] agentes selecionados são os únicos destinos automáticos;
- [ ] canais selecionados são os únicos atendidos pelo Orquestrador;
- [ ] uma conexão não pode ser escolhida por dois agentes;
- [ ] o Orquestrador é a entrada principal dos seus canais/produtos;
- [ ] especialistas veem os canais do Orquestrador como herdados e somente
  leitura;
- [ ] canal herdado não gera vínculo duplicado no especialista;
- [ ] especialista roteado responde pela conexão original da conversa;
- [ ] canal direto adicional livre continua podendo pular o Orquestrador;
- [ ] o Orquestrador não assume atendimento de especialista;
- [ ] mensagens seguintes permanecem com `current_agent_id`;
- [ ] inatividade é configurável e possui uma única implementação;
- [ ] resposta a follow-up retorna ao agente/produto de origem;
- [ ] humano sempre possui prioridade;
- [ ] log registra a decisão usando a tabela existente;
- [ ] a aba Testar reproduz o runtime real;
- [ ] nenhuma configuração paralela foi criada;
- [ ] migration, se necessária, é incremental e reproduzível em Remix;
- [ ] rollback foi validado antes do rollout.

## 18. Conclusão

A estrutura atual não precisa ser substituída. Ela precisa ser conectada e
corrigida.

O Orquestrador já possui quase todos os elementos necessários na interface e no
runtime. Os principais problemas são que algumas escolhas salvas pela tela não
são respeitadas pelo backend, a ativação não está ligada ao config existente, a
mesma conexão pode ser repetida e o reset de seis horas interfere na
continuidade e no follow-up.

O caminho recomendado é corrigir exatamente esses pontos. Isso entrega o modelo
de uma linha geral atendendo vários produtos sem introduzir um segundo
Orquestrador, novas páginas ou uma nova arquitetura operacional.
