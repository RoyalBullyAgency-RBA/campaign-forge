
-- Fix pick_next_job to also recover stale 'running' jobs (locked > 5 min ago)
CREATE OR REPLACE FUNCTION public.pick_next_job(worker_id text)
 RETURNS SETOF automation_jobs
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  picked_job public.automation_jobs;
BEGIN
  SELECT * INTO picked_job
  FROM public.automation_jobs
  WHERE (
    -- Normal queued jobs ready to run
    (status = 'queued' AND run_after <= now())
    OR
    -- Stale running jobs (worker died/timed out)
    (status = 'running' AND locked_at < now() - interval '5 minutes')
  )
  ORDER BY run_after ASC
  LIMIT 1
  FOR UPDATE SKIP LOCKED;

  IF picked_job.id IS NULL THEN
    RETURN;
  END IF;

  UPDATE public.automation_jobs
  SET status = 'running',
      locked_at = now(),
      locked_by = worker_id
  WHERE id = picked_job.id;

  picked_job.status := 'running';
  picked_job.locked_by := worker_id;
  picked_job.locked_at := now();

  RETURN NEXT picked_job;
END;
$function$;

-- Fix the currently stuck job - mark as queued so it gets picked up
UPDATE public.automation_jobs 
SET status = 'queued', locked_at = NULL, locked_by = NULL 
WHERE status = 'running' AND locked_at < now() - interval '5 minutes';
