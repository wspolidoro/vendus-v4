# Arrumar as informações do card do lead (chat e enquete)

## O que está errado hoje

Confirmei olhando o cadastro do Alex Rudson e o último envio da aula:

1. **Chat duplicado** — a configuração da "Aula Vendus (Flowinar)" grava a mesma lista de mensagens do chat em dois campos, "Mensagem 1" e "Mensagem 2". Por isso o card mostra o mesmo conteúdo duas vezes.
2. **Enquete/quiz não aparece** — a resposta da enquete chega no envio ("Qual opção melhor descreve o seu momento agora?" → "Entendi a proposta, mas ainda não é o meu momento"), mas não existe nenhum campo ligado a ela. O dado chega e é descartado.
3. **Tempo assistido gravado duas vezes** — o mesmo campo recebe dois valores diferentes (a hora do envio e os minutos assistidos). Vale corrigir junto.

## O que vou fazer

**1. Um único campo de chat**
- "Mensagem 1" passa a se chamar **Mensagens do chat** e fica sendo o único campo alimentado.
- Removo o mapeamento duplicado que enchia "Mensagem 2".

**2. Criar o campo da enquete/quiz**
- Novo campo **Respostas da enquete** ligado às respostas que chegam da aula.
- No card, cada resposta aparece como *pergunta* em cima e **resposta** embaixo, com o horário — sem texto cortado nem código.

**3. Exibição melhor no card**
- Mensagens do chat listadas com horário e texto completo (quebra de linha em vez de "…").
- Respostas da enquete no mesmo padrão, legíveis.

**4. Corrigir o tempo assistido**
- Fica só o valor em minutos assistidos.

**5. Atualizar os leads da aula de ontem**
- Percorro os envios da aula de 15/09 e preencho, em cada lead: as respostas da enquete, as mensagens do chat no campo único e o tempo assistido correto.
- Limpo o campo "Mensagem 2" apenas onde ele é cópia idêntica do outro.
- Nada é apagado além dessa duplicidade, nenhum lead novo é criado e **nenhuma mensagem é enviada**.

## Detalhes técnicos

- `webhooks.actions` do webhook `054ea2e5…` (Flowinar/Aula Vendus): remover a ação `update_field` que aponta `interacoes.mensagens_chat` → `mensagem_2`; remover a ação `timestamp` → `tempo_assistido`; acrescentar `update_field` com `value_field = interacoes.quiz_respostas` para o novo campo.
- `custom_fields`: renomear `mensagem_1` para "Mensagens do chat"; criar `respostas_enquete` (text) na organização do webhook.
- `src/components/lead/summary/LeadCustomFields.tsx`: em `renderValue`, tratar arrays de objetos com `pergunta`/`resposta` (par pergunta → resposta) e com `mensagem`/`horario` (hora + texto com `break-words`, sem `truncate`), elevando o limite de itens exibidos.
- Backfill por SQL de dados (sem migration, sem alterar Edge Functions): consolidar o último `webhook_logs.request_body` por lead dos envios de 15–16/09 desse webhook, mesclando em `leads.metadata.custom_fields` / `custom_field_updated_at`; valor vazio nunca sobrescreve o que já existe.
