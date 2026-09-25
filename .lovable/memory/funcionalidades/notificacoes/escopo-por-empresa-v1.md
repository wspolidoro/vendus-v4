---
name: Escopo de notificações por empresa
description: Usuário multi-empresa escolhe receber push/sino só da empresa logada ou de todas (user_notification_settings.push_org_scope)
type: feature
---

- `user_notification_settings.push_org_scope` ('current' padrão | 'all') define se o usuário recebe alertas só da empresa ativa (`profiles.organization_id`) ou de todas em que participa (`user_organizations`).
- `_shared/push.ts → sendPushToUsers(supabase, userIds, payload, preferenceKey, organizationId?)`: quando `organizationId` é passado, descarta usuários com escopo `current` cuja empresa ativa é diferente. Todo novo chamador DEVE passar a empresa de origem.
- `notifications.organization_id` (nullable) guarda a empresa de origem; `useNotifications`/`useUnreadNotificationsCount` filtram `organization_id.eq.<ativa>,organization_id.is.null` quando o escopo é `current`. Inserts novos devem preencher a coluna.
- Seletor aparece em `PushNotificationsCard` apenas quando o usuário tem mais de uma empresa.
