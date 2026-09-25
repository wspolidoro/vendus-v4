ALTER TABLE public.quick_replies
  ADD COLUMN IF NOT EXISTS attachments jsonb NOT NULL DEFAULT '[]'::jsonb;

ALTER TABLE public.quick_replies
  ALTER COLUMN content DROP NOT NULL;