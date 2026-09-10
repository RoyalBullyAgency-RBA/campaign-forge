
-- Allow admins to delete automation_jobs
CREATE POLICY "Admins can delete all jobs"
ON public.automation_jobs
FOR DELETE
TO public
USING (is_admin(auth.uid()));

-- Allow admins to delete generation_logs
CREATE POLICY "Admins can delete all generation logs"
ON public.generation_logs
FOR DELETE
TO public
USING (is_admin(auth.uid()));
