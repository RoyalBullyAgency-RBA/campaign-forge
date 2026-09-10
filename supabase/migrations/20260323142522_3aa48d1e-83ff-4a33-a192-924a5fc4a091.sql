UPDATE public.automation_jobs 
SET status = 'succeeded', locked_at = NULL, locked_by = NULL, 
    last_error = 'Cleaned up: campaign already completed'
WHERE id = '9fad850f-5786-433b-9274-f3111160c012' AND status = 'running'