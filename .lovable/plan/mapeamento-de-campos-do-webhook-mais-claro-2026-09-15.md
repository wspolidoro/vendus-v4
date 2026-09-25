# Mapeamento de campos do Webhook mais claro

Hoje, ao configurar "Atualizar Campo", a lista mostra só o nome técnico do campo (ex: `quiz.ticket_medio`), sem a resposta real do cliente. E o exemplo mostrado na configuração sempre usa a requisição mais recente, mesmo que você tenha escolhido outra na lista da esquerda.

## O que muda

1. **Mostrar a resposta real ao escolher o campo**
   A caixa "Campo do Payload (valor)" passa a ter busca e mostra, ao lado de cada opção, a resposta do cliente daquela requisição. Exemplo:
   `quiz.ticket_medio : De R$5.001 a R$10.000`
   Você poderá buscar tanto pelo nome do campo quanto pelo texto da resposta (ex: digitar "R$5.001" e achar o campo).

2. **Prévia do resultado dentro da janela de configuração**
   Depois de escolher os dois campos, aparece uma linha de conferência:
   `Valor médio cada cliente ← "De R$5.001 a R$10.000"`
   Assim dá para confirmar na hora se o campo certo foi ligado.

3. **A requisição selecionada na esquerda passa a valer para a configuração**
   Ao trocar a amostra no seletor "Request 15/09/2026...", os exemplos mostrados nas ações e na janela de configuração passam a vir dessa requisição escolhida. Hoje eles ficam presos à mais recente.

4. **A lista de ações mostra a resposta de exemplo**
   Nos cartões "Atualizar Campo" da direita, além de `campo: X` e `de: Y`, aparece a resposta correspondente, para revisar tudo sem abrir cada ação.

## Detalhes técnicos

- `WebhookEditor.tsx`: passa a manter o estado da amostra selecionada (`selectedSampleId`), entrega isso para `WebhookRequestsPanel` (controlado) e deriva `availableFields` da amostra escolhida em vez de `samples[0]`.
- `WebhookRequestsPanel.tsx`: seleção passa a ser controlada por props, mantendo o comportamento atual (excluir, atualizar, copiar caminho).
- `ActionConfigDialog.tsx`: extrair o seletor de caminho já existente em `FieldMappingRow` para um componente reutilizável `PayloadFieldPicker` (busca por chave e por valor, exibição `caminho : valor`) e usá-lo em "Campo do Payload (valor)" de `renderUpdateFieldConfig`, além da prévia do resultado. `getSampleValue` já existe e será reaproveitado.
- `WebhookActionsPanel.tsx`: nos badges dos cartões, acrescentar o valor de exemplo derivado de `availableFields` para `value_field` e para `field_mappings`.
- Sem migration, sem mudanças em Edge Functions e sem alterar dados já configurados.
