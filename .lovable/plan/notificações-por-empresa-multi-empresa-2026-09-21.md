# Notificações por empresa (multi-empresa)

## O que acontece hoje

Confirmei no sistema: as notificações são enviadas para a **pessoa**, não para a empresa. O envio busca todos os aparelhos registrados do usuário e dispara, sem olhar de qual empresa veio o evento. O sininho dentro do app também lista tudo do usuário, e o registro da notificação nem guarda a empresa de origem.

Resultado: quem participa de mais de uma empresa recebe alertas de todas, mesmo estando logado em apenas uma.

## O que vou fazer

1. **Nova preferência "De quais empresas quero receber"**, no mesmo cartão de notificações em Configurações:
   - *Somente a empresa em que estou logado* (padrão)
   - *Todas as empresas que participo*
   O bloco só aparece para quem tem mais de uma empresa; para quem tem uma só, nada muda na tela.

2. **Aplicar a escolha no envio**: cada alerta passa a carregar a empresa de origem. Se a pessoa escolheu "somente a empresa logada" e o alerta veio de outra, ele simplesmente não é enviado.

3. **Aplicar também no sininho dentro do app**: a notificação passa a guardar a empresa de origem e a lista respeita a mesma preferência. Notificações antigas (sem empresa registrada) continuam aparecendo normalmente.

4. **Trocar de empresa** no seletor já atualiza o que chega, sem precisar mexer em nada.

## Detalhes técnicos

- Migration: coluna `push_org_scope text not null default 'current'` (valores `current` | `all`) em `user_notification_settings`; coluna `organization_id uuid` (nullable) em `notifications`, com índice `(user_id, organization_id)`.
- `supabase/functions/_shared/push.ts`: `sendPushToUsers` ganha parâmetro opcional `organizationId`. Quando informado, além do filtro de preferência atual, carrega `profiles.organization_id` (empresa ativa) dos candidatos e descarta quem tem `push_org_scope='current'` com empresa ativa diferente. Sem `organizationId` o comportamento segue igual (compatibilidade).
- Passar a empresa nos chamadores que já a possuem: `evolution-webhook` (`convo.organization_id`), `_shared/push-conversation.ts`, `booking-submit`, `manual-booking-create`, `hotmart-webhook`, `alert-inactive-human-attendants`, e `push-dispatch` (novo campo opcional `organization_id` no body). `vapid-admin` (push de teste) fica sem escopo.
- Frontend: `useNotificationSettings` inclui `push_org_scope`; `PushNotificationsCard` ganha o seletor, exibido quando `useUserOrganizations()` retorna mais de uma empresa; `useNotifications`/`useUnreadNotificationsCount` filtram por `organization_id` da empresa ativa (ou nulo) quando o escopo é `current`, incluindo a chave da empresa na queryKey.
- `useAdminNotifications` passa a gravar `organization_id` nas linhas de `notifications` que cria.
- Regenerar `types.ts`, rodar `tsgo --noEmit` e build, e reimplantar apenas as funções alteradas.

## Fora do escopo

Sem mudanças em sidebar, rotas, permissões, inbox, pipeline ou qualquer outra função.
