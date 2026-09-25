ALTER TABLE public.user_notification_settings
  ADD COLUMN IF NOT EXISTS push_org_scope text NOT NULL DEFAULT 'current';

ALTER TABLE public.notifications
  ADD COLUMN IF NOT EXISTS organization_id uuid;

CREATE INDEX IF NOT EXISTS idx_notifications_user_org
  ON public.notifications (user_id, organization_id);