
-- Extensions (safe if already installed)
CREATE EXTENSION IF NOT EXISTS pg_cron;
CREATE EXTENSION IF NOT EXISTS pg_net;

-- ── Dispatcher function ───────────────────────────────────────────────
-- Reads the worker URL + internal secret from Vault and issues a single
-- fire-and-forget HTTP POST to the social-publish-worker Edge Function.
-- Owned by postgres and marked SECURITY DEFINER so vault.decrypted_secrets
-- remains inaccessible to app roles.
CREATE OR REPLACE FUNCTION public.trigger_social_publish_dispatch()
RETURNS bigint
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions
AS $$
DECLARE
  v_url text;
  v_secret text;
  v_request_id bigint;
BEGIN
  SELECT decrypted_secret INTO v_url
    FROM vault.decrypted_secrets
   WHERE name = 'social_publish_worker_url'
   LIMIT 1;

  SELECT decrypted_secret INTO v_secret
    FROM vault.decrypted_secrets
   WHERE name = 'internal_function_secret'
   LIMIT 1;

  IF v_url IS NULL OR v_secret IS NULL THEN
    RAISE NOTICE 'social-publish dispatcher: vault secrets missing; skipping';
    RETURN NULL;
  END IF;

  SELECT net.http_post(
    url     := v_url,
    headers := jsonb_build_object(
                 'Content-Type', 'application/json',
                 'Authorization', 'Bearer ' || v_secret
               ),
    body    := jsonb_build_object('source', 'pg_cron', 'invoked_at', now())
  ) INTO v_request_id;

  RETURN v_request_id;
END;
$$;

REVOKE EXECUTE ON FUNCTION public.trigger_social_publish_dispatch() FROM PUBLIC, anon, authenticated;
GRANT  EXECUTE ON FUNCTION public.trigger_social_publish_dispatch() TO service_role;

-- ── Cron schedule (idempotent) ────────────────────────────────────────
DO $$
DECLARE v_id bigint;
BEGIN
  SELECT jobid INTO v_id FROM cron.job
   WHERE jobname = 'social-publish-dispatch-every-minute';
  IF v_id IS NOT NULL THEN
    PERFORM cron.unschedule(v_id);
  END IF;
  PERFORM cron.schedule(
    'social-publish-dispatch-every-minute',
    '* * * * *',
    $cron$SELECT public.trigger_social_publish_dispatch();$cron$
  );
END $$;

-- ── Admin health view ─────────────────────────────────────────────────
CREATE OR REPLACE VIEW public.social_publish_health AS
SELECT
  (SELECT count(*) FROM public.social_post_targets
     WHERE status IN ('scheduled','retry_wait') AND next_attempt_at <= now())  AS due_count,
  (SELECT count(*) FROM public.social_post_targets WHERE status = 'publishing') AS publishing_count,
  (SELECT count(*) FROM public.social_post_targets
     WHERE status = 'publishing' AND locked_at < now() - interval '5 minutes')  AS stale_lock_count,
  (SELECT count(*) FROM public.social_post_targets WHERE status = 'retry_wait') AS retry_wait_count,
  (SELECT count(*) FROM public.social_post_targets WHERE status = 'failed')     AS failed_count,
  (SELECT count(*) FROM public.social_post_targets WHERE status = 'scheduled')  AS scheduled_count,
  (SELECT jobname FROM cron.job WHERE jobname = 'social-publish-dispatch-every-minute') AS cron_job_name,
  (SELECT schedule FROM cron.job WHERE jobname = 'social-publish-dispatch-every-minute') AS cron_schedule,
  (SELECT max(start_time) FROM cron.job_run_details d
     JOIN cron.job j ON j.jobid = d.jobid
    WHERE j.jobname = 'social-publish-dispatch-every-minute') AS cron_last_run_at,
  (SELECT status FROM cron.job_run_details d
     JOIN cron.job j ON j.jobid = d.jobid
    WHERE j.jobname = 'social-publish-dispatch-every-minute'
    ORDER BY start_time DESC LIMIT 1) AS cron_last_run_status;

REVOKE ALL ON public.social_publish_health FROM PUBLIC, anon, authenticated;

-- Admin-only accessor (RLS-safe: view is not directly grantable via policies).
CREATE OR REPLACE FUNCTION public.admin_social_publish_health()
RETURNS TABLE (
  due_count bigint,
  publishing_count bigint,
  stale_lock_count bigint,
  retry_wait_count bigint,
  failed_count bigint,
  scheduled_count bigint,
  cron_job_name text,
  cron_schedule text,
  cron_last_run_at timestamptz,
  cron_last_run_status text
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF NOT public.is_admin(auth.uid()) THEN
    RAISE EXCEPTION 'Admins only' USING ERRCODE = '42501';
  END IF;
  RETURN QUERY SELECT * FROM public.social_publish_health;
END;
$$;

REVOKE EXECUTE ON FUNCTION public.admin_social_publish_health() FROM PUBLIC, anon;
GRANT  EXECUTE ON FUNCTION public.admin_social_publish_health() TO authenticated, service_role;

-- Admin-only manual dispatch trigger (does not expose secrets to caller).
CREATE OR REPLACE FUNCTION public.admin_run_social_dispatch_now()
RETURNS bigint
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE v_req bigint;
BEGIN
  IF NOT public.is_admin(auth.uid()) THEN
    RAISE EXCEPTION 'Admins only' USING ERRCODE = '42501';
  END IF;
  SELECT public.trigger_social_publish_dispatch() INTO v_req;
  INSERT INTO public.activity_logs (actor_user_id, entity_type, entity_id, action, metadata)
  VALUES (auth.uid(), 'system', gen_random_uuid(), 'manual_social_dispatch', jsonb_build_object('request_id', v_req));
  RETURN v_req;
END;
$$;

REVOKE EXECUTE ON FUNCTION public.admin_run_social_dispatch_now() FROM PUBLIC, anon;
GRANT  EXECUTE ON FUNCTION public.admin_run_social_dispatch_now() TO authenticated, service_role;
