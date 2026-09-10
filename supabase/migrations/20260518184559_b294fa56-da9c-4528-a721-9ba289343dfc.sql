-- Cancel: queued -> dead_letter, owner only
CREATE OR REPLACE FUNCTION public.cancel_user_job(p_job_id uuid)
RETURNS public.automation_jobs
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_job public.automation_jobs;
BEGIN
  UPDATE public.automation_jobs
     SET status = 'dead_letter',
         last_error = COALESCE(last_error, 'Cancelled by user'),
         locked_at = NULL,
         locked_by = NULL,
         updated_at = now()
   WHERE id = p_job_id
     AND user_id = auth.uid()
     AND status = 'queued'
  RETURNING * INTO v_job;
  IF v_job.id IS NULL THEN
    RAISE EXCEPTION 'Job not cancellable (not found, not owned, or not queued)';
  END IF;
  RETURN v_job;
END;
$$;

-- Retry: failed/dead_letter -> queued, owner only
CREATE OR REPLACE FUNCTION public.retry_user_job(p_job_id uuid)
RETURNS public.automation_jobs
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_job public.automation_jobs;
BEGIN
  UPDATE public.automation_jobs
     SET status = 'queued',
         attempts = 0,
         locked_at = NULL,
         locked_by = NULL,
         last_error = NULL,
         run_after = now(),
         updated_at = now()
   WHERE id = p_job_id
     AND user_id = auth.uid()
     AND status IN ('failed','dead_letter')
  RETURNING * INTO v_job;
  IF v_job.id IS NULL THEN
    RAISE EXCEPTION 'Job not retryable (not found, not owned, or not failed)';
  END IF;
  RETURN v_job;
END;
$$;

-- Delete one terminal job, owner only
CREATE OR REPLACE FUNCTION public.delete_user_job(p_job_id uuid)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_count int;
BEGIN
  DELETE FROM public.automation_jobs
   WHERE id = p_job_id
     AND user_id = auth.uid()
     AND status IN ('succeeded','failed','dead_letter');
  GET DIAGNOSTICS v_count = ROW_COUNT;
  IF v_count = 0 THEN
    RAISE EXCEPTION 'Job not deletable (not found, not owned, or still active)';
  END IF;
END;
$$;

-- Clear all succeeded jobs for the calling user
CREATE OR REPLACE FUNCTION public.clear_user_succeeded_jobs()
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_count int;
BEGIN
  DELETE FROM public.automation_jobs
   WHERE user_id = auth.uid()
     AND status = 'succeeded';
  GET DIAGNOSTICS v_count = ROW_COUNT;
  RETURN v_count;
END;
$$;

REVOKE ALL ON FUNCTION public.cancel_user_job(uuid) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.retry_user_job(uuid)  FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.delete_user_job(uuid) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.clear_user_succeeded_jobs() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.cancel_user_job(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.retry_user_job(uuid)  TO authenticated;
GRANT EXECUTE ON FUNCTION public.delete_user_job(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.clear_user_succeeded_jobs() TO authenticated;