# Vendedor não consegue mexer em lead sem responsável

## O que está acontecendo (confirmado no banco e no código)

A regra de permissão da tabela de leads só deixa um vendedor alterar leads que **já estão na carteira dele** (ou de admin/gerente/squad). Leads **sem responsável** ficam travados para ele.

Isso explica os três sintomas do Ronan:

1. **Arrastar na pipeline → "Erro ao mover lead"**: o lead arrastado está sem responsável, a alteração é recusada e o card volta.
2. **Mudar a etapa pelo chat "diz que foi", mas não muda**: o chat mostra "Estágio atualizado" sem conferir se a alteração realmente passou — a mensagem de sucesso aparece mesmo quando foi recusada.
3. **Iniciar atendimento e o lead continuar sem responsável**: quando a conversa é aberta pelo atalho do WhatsApp (pipeline, carteira, card do lead), o sistema cria/assume a conversa mas **não** coloca o lead na carteira de quem abriu. Só o botão "Aceitar" do Inbox faz isso hoje. Confirmei conversas do Ronan de 18 e 21/09 abertas por ele com o lead ainda sem dono.

## O que vou fazer

1. **Liberar leads sem responsável para a equipe da empresa**
   Quem é da mesma empresa passa a poder alterar (mover de etapa, editar, assumir) leads que estão **sem responsável**, e também leads em que a pessoa é SDR ou Closer. Leads que já têm dono continuam protegidos como hoje. A mesma liberação vale para o registro de histórico de etapas.

2. **Abrir conversa = assumir o lead**
   Ao abrir a conversa de um lead sem responsável (atalho de WhatsApp da pipeline, da carteira e do card), o lead entra automaticamente na carteira de quem abriu, com registro no histórico de transferências e uma nota no lead — exatamente como já acontece ao aceitar um atendimento no Inbox. Se o lead já tiver dono, nada muda.

3. **Aviso honesto ao mudar a etapa pelo chat**
   A troca de etapa passa a conferir o resultado: só mostra "Estágio atualizado" quando realmente mudou; se for recusada, mostra um aviso vermelho explicando que o lead pertence a outra pessoa.

## Detalhes técnicos

- Migration: substituir a policy `Users can update leads in their org` por uma versão que também aceita `assigned_to IS NULL`, `sdr_id = auth.uid()` e `closer_id = auth.uid()`; ajustar de forma equivalente a policy de INSERT de `lead_stage_history`. Sem mudança de GRANTs (já existentes).
- `supabase/functions/start-whatsapp-conversation/index.ts`: após resolver/crear a conversa com `lead_id`, se o lead estiver com `assigned_to` nulo, setar `assigned_to = user.id` + insert em `lead_transfer_history` (reason "Conversa iniciada pelo vendedor") + `lead_notes`, reaproveitando o padrão do bloco `accept` do `webchat-inbox`. Função reimplantada.
- `src/components/seller/SellerInbox.tsx` (`handleMoveStage`): usar `.select('id').maybeSingle()` e tratar erro/linha vazia com toast `destructive`.
- Sem mudanças em navegação, rotas, cadências ou no comportamento do drag-and-drop em si.

## Validação

- Conferir no banco que a nova policy permite update de lead sem dono e continua bloqueando lead de outro vendedor.
- Playwright: arrastar um card sem responsável na pipeline e confirmar que muda de etapa sem erro.
- Conferir que, ao abrir a conversa de um lead sem dono, ele passa a aparecer em "Minha Carteira".
