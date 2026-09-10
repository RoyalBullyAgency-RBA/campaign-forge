ALTER TABLE public.profiles
ADD COLUMN IF NOT EXISTS notification_preferences jsonb NOT NULL
DEFAULT '{"campaign_complete": true, "campaign_failed": true, "weekly_summary": false}'::jsonb;