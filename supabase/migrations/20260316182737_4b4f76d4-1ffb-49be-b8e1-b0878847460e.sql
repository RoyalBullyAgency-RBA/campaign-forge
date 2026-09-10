-- Create handle_new_user trigger if it doesn't exist
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_trigger WHERE tgname = 'on_auth_user_created'
  ) THEN
    CREATE TRIGGER on_auth_user_created
      AFTER INSERT ON auth.users
      FOR EACH ROW EXECUTE FUNCTION public.handle_new_user();
  END IF;
END $$;

-- Create updated_at triggers for tables that need them
DO $$
DECLARE
  tbl TEXT;
BEGIN
  FOR tbl IN SELECT unnest(ARRAY['campaigns', 'campaign_assets', 'products', 'avatars', 'profiles', 'automation_jobs', 'email_notifications', 'app_settings']) LOOP
    IF NOT EXISTS (
      SELECT 1 FROM pg_trigger WHERE tgname = 'set_updated_at_' || tbl AND tgrelid = ('public.' || tbl)::regclass
    ) THEN
      EXECUTE format(
        'CREATE TRIGGER set_updated_at_%I BEFORE UPDATE ON public.%I FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column()',
        tbl, tbl
      );
    END IF;
  END LOOP;
END $$;

-- Add sending status to StatusBadge coverage
-- Add missing index for job queue performance
CREATE INDEX IF NOT EXISTS idx_automation_jobs_queue_pickup
  ON public.automation_jobs (status, run_after, locked_at)
  WHERE status = 'queued';

-- Add index for generation_logs by job
CREATE INDEX IF NOT EXISTS idx_generation_logs_job
  ON public.generation_logs (automation_job_id, created_at);

-- Add index for activity_logs by actor
CREATE INDEX IF NOT EXISTS idx_activity_logs_actor
  ON public.activity_logs (actor_user_id, created_at DESC);

-- Add index for campaign_assets by campaign
CREATE INDEX IF NOT EXISTS idx_campaign_assets_campaign
  ON public.campaign_assets (campaign_id, asset_type);