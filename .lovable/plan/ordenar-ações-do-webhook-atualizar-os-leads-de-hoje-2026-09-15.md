# Ordenar ações do webhook + atualizar os leads de hoje

## 1. Arrastar e soltar para mudar a ordem das ações

Hoje o ícone de alça nos cartões de ação é só decorativo — nada acontece ao arrastar. Vou ligar o arrastar e soltar de verdade:

- Arrastar qualquer cartão pela alça e soltar na posição desejada; a numeração (#1, #2...) se ajusta sozinha.
- A nova ordem é salva na hora e passa a valer para as próximas requisições recebidas.
- Indicação visual da posição de destino enquanto arrasta.

## 2. Por que "Quando quer começa" não aparece no lead

Esse mapeamento (#14) foi criado hoje por volta das 11h (horário de Brasília). Quem se cadastrou antes disso teve a resposta recebida no webhook, mas ela nunca foi gravada no lead — por isso o campo não aparece na ficha. Não é falha da tela do lead: o dado simplesmente não estava salvo.

## 3. Atualizar os leads que se cadastraram hoje (15/09)

O que o webhook "Aula Vendus" registrou hoje:

- 31 requisições, referentes a 24 leads.
- Apenas 4 leads enviaram as respostas do quiz (os outros 21 mandaram só nome, WhatsApp, origem e data).
- 2 requisições foram ignoradas por não terem contato identificável.

O que farei para esses leads, reproduzindo exatamente o que o fluxo do webhook faz hoje:

- Gravar as respostas nos campos personalizados: tipo de serviço, quantos clientes ativos, de onde vem o faturamento, valor médio por cliente, o que limita o crescimento, quando quer começar, além de origem e data.
- Prevalece sempre a resposta mais recente do dia; resposta vazia nunca apaga o que já existia.
- Marcar a data do último cadastro, para a ficha mostrar as respostas novas em destaque.
- Aplicar a etiqueta "[VENDUS] Cadastrou na aula" em quem ainda não tem.
- Mover para a etapa configurada na ação "Mover no Pipeline" — sem mexer em quem já está em etapa de ganho ou perda.

Nenhuma mensagem será enviada (as ações de IA, fluxo e template do webhook estão desligadas e continuarão desligadas), nenhum dado será apagado e nenhum lead novo será criado.

Obs.: existem 697 leads mais antigos desse mesmo webhook que também têm respostas de quiz nunca gravadas. Fora do escopo agora — posso fazer o mesmo com eles depois, se quiser.

## Detalhes técnicos

- `WebhookActionsPanel.tsx`: arrastar e soltar nativo (HTML5 `draggable` na alça, `onDragOver`/`onDrop` no cartão), reordenando o array `actions` e persistindo via `useUpdateWebhook`.
- Backfill executado por SQL de dados (sem migration, sem alterar Edge Functions): para cada lead, consolidar o último `webhook_logs.request_body` do dia, mesclar em `leads.metadata.custom_fields` / `custom_field_updated_at` usando os `field_key` de `custom_fields`, gravar `metadata.last_submission_at`, inserir em `lead_tag_assignments` o que faltar e atualizar `stage_id` conforme a ação `move_stage`.
