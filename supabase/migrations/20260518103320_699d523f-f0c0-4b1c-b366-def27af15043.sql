-- FIX 1: Drop duplicate updated_at triggers
DROP TRIGGER IF EXISTS set_updated_at_app_settings ON public.app_settings;
DROP TRIGGER IF EXISTS set_updated_at_automation_jobs ON public.automation_jobs;
DROP TRIGGER IF EXISTS set_updated_at_avatars ON public.avatars;
DROP TRIGGER IF EXISTS set_updated_at_campaign_assets ON public.campaign_assets;
DROP TRIGGER IF EXISTS set_updated_at_campaigns ON public.campaigns;
DROP TRIGGER IF EXISTS set_updated_at_email_notifications ON public.email_notifications;
DROP TRIGGER IF EXISTS set_updated_at_products ON public.products;
DROP TRIGGER IF EXISTS set_updated_at_profiles ON public.profiles;

-- FIX 2: Allow soft-delete for team_members
ALTER TABLE public.team_members
  DROP CONSTRAINT IF EXISTS team_members_status_check;
ALTER TABLE public.team_members
  ADD CONSTRAINT team_members_status_check
  CHECK (status IN ('active', 'removed'));

-- FIX 3: Add indexes on notifications
CREATE INDEX IF NOT EXISTS idx_notifications_user_id
  ON public.notifications (user_id);
CREATE INDEX IF NOT EXISTS idx_notifications_user_unread
  ON public.notifications (user_id, read)
  WHERE read = false;
CREATE INDEX IF NOT EXISTS idx_notifications_created_at
  ON public.notifications (created_at DESC);

-- FIX 4: Replace pick_next_job to increment attempts on stale recovery
CREATE OR REPLACE FUNCTION public.pick_next_job(worker_id text)
  RETURNS SETOF automation_jobs
  LANGUAGE plpgsql
  SECURITY DEFINER
  SET search_path TO 'public'
AS $$
DECLARE
  picked_job public.automation_jobs;
BEGIN
  SELECT * INTO picked_job
  FROM public.automation_jobs
  WHERE (
    (status = 'queued' AND run_after <= now())
    OR
    (status = 'running' AND locked_at < now() - interval '5 minutes')
  )
  ORDER BY run_after ASC
  LIMIT 1
  FOR UPDATE SKIP LOCKED;

  IF picked_job.id IS NULL THEN
    RETURN;
  END IF;

  IF picked_job.status = 'running' THEN
    IF picked_job.attempts + 1 >= picked_job.max_attempts THEN
      UPDATE public.automation_jobs
      SET status     = 'dead_letter',
          locked_at  = now(),
          locked_by  = worker_id,
          attempts   = picked_job.attempts + 1,
          last_error = 'Dead-lettered by stale-recovery: max_attempts exceeded'
      WHERE id = picked_job.id;
      RETURN;
    END IF;

    UPDATE public.automation_jobs
    SET status    = 'running',
        locked_at = now(),
        locked_by = worker_id,
        attempts  = picked_job.attempts + 1
    WHERE id = picked_job.id;
    picked_job.attempts := picked_job.attempts + 1;
  ELSE
    UPDATE public.automation_jobs
    SET status    = 'running',
        locked_at = now(),
        locked_by = worker_id
    WHERE id = picked_job.id;
  END IF;

  picked_job.status    := 'running';
  picked_job.locked_by := worker_id;
  picked_job.locked_at := now();

  RETURN NEXT picked_job;
END;
$$;

-- FIX 5: Clear active_team_id when member is removed
CREATE OR REPLACE FUNCTION public.clear_active_team_on_member_removal()
  RETURNS trigger
  LANGUAGE plpgsql
  SECURITY DEFINER
  SET search_path TO 'public'
AS $$
BEGIN
  IF TG_OP = 'UPDATE' AND NEW.status = 'removed' AND OLD.status = 'active' THEN
    UPDATE public.profiles
    SET active_team_id = NULL
    WHERE id = NEW.user_id
      AND active_team_id = (SELECT id FROM public.teams WHERE id = NEW.team_id LIMIT 1);
  END IF;

  IF TG_OP = 'DELETE' THEN
    UPDATE public.profiles
    SET active_team_id = NULL
    WHERE id = OLD.user_id
      AND active_team_id = (SELECT id FROM public.teams WHERE id = OLD.team_id LIMIT 1);
  END IF;

  RETURN COALESCE(NEW, OLD);
END;
$$;

DROP TRIGGER IF EXISTS on_team_member_removed ON public.team_members;
CREATE TRIGGER on_team_member_removed
  AFTER UPDATE OR DELETE ON public.team_members
  FOR EACH ROW
  EXECUTE FUNCTION public.clear_active_team_on_member_removal();