DROP POLICY IF EXISTS "Users can update own jobs" ON public.automation_jobs;

CREATE POLICY "Users can cancel own queued jobs"
  ON public.automation_jobs
  AS PERMISSIVE FOR UPDATE TO public
  USING (auth.uid() = user_id AND status = 'queued')
  WITH CHECK (auth.uid() = user_id AND status = 'dead_letter');