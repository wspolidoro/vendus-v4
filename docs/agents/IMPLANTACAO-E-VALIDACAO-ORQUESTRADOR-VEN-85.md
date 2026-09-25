# Implantação e validação — Orquestrador (VEN-85)

**Data:** 01/09/2026

**Produção alterada por este documento:** não
**Premissa:** a Lovable lê somente a branch `main` e não existe ambiente de homologação.

## 1. Estratégia de segurança

A entrega é compatível com o comportamento anterior enquanto o Orquestrador
estiver desativado. A migration é aditiva e não apaga vínculos conflitantes:

- vínculos únicos existentes viram proprietários de entrada;
- vínculos duplicados permanecem registrados, mas nenhum deles é escolhido
  silenciosamente como proprietário;
- um conflito precisa ser resolvido no editor, removendo a linha dos agentes
  excedentes e salvando por último o agente que será o proprietário;
- somente depois disso o Orquestrador deve ser ativado no canal piloto.

Isso permite publicar a infraestrutura primeiro e ativar o comportamento por
configuração, uma linha de cada vez.

## 2. Artefatos versionados

Migration:

```text
supabase/migrations/20260901120000_orchestrator_channel_ownership_and_followup_route.sql
```

Rollback compensatório:

```text
supabase/rollbacks/20260901120000_orchestrator_channel_ownership_and_followup_route.rollback.sql
```

Edge Functions afetadas:

```text
webchat-bot
evolution-webhook
instagram-webhook
ai-followup-cron
```

Os arquivos compartilhados são empacotados com as funções que os importam.
`meta-whatsapp-webhook` não mudou: ele já encaminha a conversa para
`webchat-bot`, que agora valida a propriedade da conexão Meta.

## 3. Ordem obrigatória de implantação

1. Confirmar que o commit está na `main` e foi sincronizado pela Lovable.
2. Aplicar somente a migration listada na seção 2.
3. Publicar somente as quatro Edge Functions listadas na seção 2.
4. Não publicar o frontend ainda.
5. Executar as consultas somente leitura da seção 4.
6. Testar localmente contra o backend atualizado com dados controlados.
7. Se os gates técnicos estiverem aprovados, publicar o frontend pelo botão da
   Lovable.
8. Resolver vínculos legados no editor e configurar um único canal piloto.
9. Ativar o Orquestrador somente depois que produtos, destinos, canal e teste da
   própria aba estiverem aprovados.

## 4. Validação somente leitura depois da migration

Estas consultas não alteram dados.

```sql
-- A coluna e a função foram criadas.
SELECT
  EXISTS (
    SELECT 1
      FROM information_schema.columns
     WHERE table_schema = 'public'
       AND table_name = 'product_agent_connections'
       AND column_name = 'is_inbound_owner'
  ) AS ownership_column_exists,
  to_regprocedure('public.sync_agent_connection_ownership(uuid,jsonb)') IS NOT NULL
    AS ownership_rpc_exists;

-- Nunca pode haver dois proprietários da mesma conexão na organização.
SELECT organization_id, connection_type, connection_id, count(*) AS owners
  FROM public.product_agent_connections
 WHERE is_inbound_owner = true
 GROUP BY organization_id, connection_type, connection_id
HAVING count(*) > 1;

-- Conflitos legados ainda pendentes de decisão no editor.
SELECT organization_id, connection_type, connection_id, count(*) AS bindings
  FROM public.product_agent_connections
 GROUP BY organization_id, connection_type, connection_id
HAVING count(*) > 1;
```

Resultado esperado:

- as duas flags da primeira consulta são `true`;
- a segunda consulta retorna zero linhas;
- a terceira pode retornar vínculos legados e serve como checklist de resolução,
  não como autorização para apagá-los por SQL.

## 5. Configuração do piloto no editor

1. Manter o Orquestrador inativo.
2. Abrir cada agente apontado como conflito e desmarcar o canal que ficará com o
   Orquestrador.
3. Salvar cada agente e confirmar que o canal ficou livre.
4. Abrir o Orquestrador.
5. Em **Vínculo**, selecionar somente os produtos do piloto.
6. Em **Roteamento**, selecionar ao menos um destino ativo para cada produto.
7. Usar **Buscar** em cada produto e conferir o resumo mínimo.
8. Definir inatividade e proteção de follow-up. Valores iniciais conservadores:
   72 horas para nova triagem e 168 horas para a rota do follow-up.
9. Em **Canais**, selecionar somente uma linha controlada.
10. Na aba **Testar**, executar os casos da seção 6.
11. Salvar e ativar. Se outro Orquestrador estiver ativo, confirmar a
    substituição; o anterior deve ficar inativo.

## 6. Teste funcional ponta a ponta

Use contatos de teste e mensagens sem dados pessoais reais.

### 6.1 Matriz na aba Testar

Para cada produto selecionado:

1. enviar uma mensagem explícita de venda;
2. confirmar o destino SDR/closer permitido;
3. enviar uma mensagem explícita de suporte;
4. confirmar o destino de suporte permitido ou fallback humano;
5. enviar uma mensagem ambígua;
6. confirmar uma pergunta curta de esclarecimento;
7. insistir em falar com humano;
8. confirmar fallback humano.

Repetir com o nome de um produto não selecionado. Ele não pode ser usado como
rota.

### 6.2 Canal real piloto

1. Enviar a primeira mensagem para a linha piloto.
2. Confirmar boas-vindas/triagem do Orquestrador.
3. Responder com produto e intenção.
4. Confirmar que a conversa recebeu `product_id`, `current_agent_id` do
   especialista e estado `em_atendimento`.
5. Enviar nova mensagem na mesma conversa.
6. Confirmar que ela foi diretamente ao mesmo especialista, sem nova triagem.
7. Assumir a conversa como humano e enviar outra mensagem.
8. Confirmar que nenhuma IA respondeu.

### 6.3 Propriedade e herança do canal

1. Abrir o SDR/closer/suporte selecionado.
2. Confirmar que a linha piloto aparece com cadeado como herdada.
3. Confirmar que salvar o especialista não cria outro vínculo para essa linha.
4. Tentar selecionar a mesma linha em outro agente não coberto.
5. Confirmar bloqueio na interface e no salvamento.
6. Selecionar outra linha livre diretamente em um especialista.
7. Confirmar que a nova conversa nessa linha pula o Orquestrador.

### 6.4 Inatividade

1. Durante a janela configurada, enviar nova mensagem e confirmar continuidade
   no especialista.
2. Em dado controlado, simular uma última saída anterior ao limite e confirmar
   continuidade.
3. Simular uma última saída posterior ao limite, sem humano e sem follow-up, e
   confirmar nova triagem.

### 6.5 Follow-up

1. Gerar um follow-up de um agente em conversa controlada.
2. Confirmar que o envio usa a conexão da conversa.
3. Responder dentro da janela de proteção.
4. Confirmar que a resposta volta ao agente/produto do follow-up, não ao
   Orquestrador.
5. Confirmar que a régua de silêncio foi encerrada como respondida.
6. Repetir com humano ativo; nenhum follow-up/IA pode responder.

### 6.6 Canais

Validar separadamente, sem ativação em massa:

1. WhatsApp QR/Evolution;
2. WhatsApp Oficial/Meta;
3. Instagram Direct.

Só ampliar um canal depois que o anterior passar por triagem, continuidade,
humano, inatividade e follow-up.

## 7. Critérios de aprovação

- uma conexão possui no máximo um proprietário de entrada;
- produtos/agentes fora da matriz nunca são escolhidos;
- o Orquestrador nunca assume o trabalho do especialista;
- mensagens seguintes permanecem com o especialista;
- humano tem precedência absoluta;
- retorno por follow-up preserva agente e produto;
- o log de orquestração registra classificação e rota sem conteúdo da mensagem;
- os três canais passam pelo mesmo conjunto de invariantes;
- agentes e canais fora do piloto mantêm o comportamento anterior.

## 8. Rollback

### 8.1 Desativação operacional imediata

Desativar o Orquestrador pelo editor. Isso interrompe novas triagens sem apagar
os vínculos. Não executar SQL avulso.

### 8.2 Código

Criar um revert do commit no Git, enviar à `main` e republicar somente as quatro
Edge Functions afetadas. Depois, publicar o frontend pelo botão da Lovable.

### 8.3 Banco

Nunca editar nem apagar a migration aplicada. Se a reversão estrutural for
realmente necessária:

1. copiar o conteúdo do rollback versionado para uma **nova** migration
   timestampada;
2. revisar e aprovar essa nova migration;
3. enviá-la à `main`;
4. pedir à Lovable que aplique somente a nova migration compensatória.

O rollback remove RPC, trigger, índice e coluna de propriedade e restaura o
comportamento anterior da régua de silêncio. Orquestradores que foram
substituídos permanecem inativos e devem ser reativados manualmente pelo editor
somente se necessário.

## 9. Comando mínimo para a Lovable

Usar somente depois que o commit estiver visível na `main`:

> Aplique somente a migration `supabase/migrations/20260901120000_orchestrator_channel_ownership_and_followup_route.sql` e, depois, publique somente as Edge Functions `webchat-bot`, `evolution-webhook`, `instagram-webhook` e `ai-followup-cron`. Não faça análise exploratória, não altere código, não aplique outras migrations e não publique o frontend.
