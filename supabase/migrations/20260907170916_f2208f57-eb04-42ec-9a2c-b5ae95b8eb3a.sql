CREATE OR REPLACE FUNCTION public.trigger_people_profile_reconcile()
RETURNS bigint
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_url text;
  v_secret text;
  v_request_id bigint;
BEGIN
  SELECT decrypted_secret INTO v_url
    FROM vault.decrypted_secrets
   WHERE name = 'people_cloner_reconcile_url'
   LIMIT 1;

  SELECT decrypted_secret INTO v_secret
    FROM vault.decrypted_secrets
   WHERE name = 'internal_function_secret'
   LIMIT 1;

  IF v_url IS NULL OR v_secret IS NULL THEN
    RAISE NOTICE 'people-profile reconcile: vault secrets missing; skipping';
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

REVOKE ALL ON FUNCTION public.trigger_people_profile_reconcile() FROM PUBLIC, anon, authenticated;

SELECT cron.unschedule('people-profile-reconcile-hourly')
WHERE EXISTS (SELECT 1 FROM cron.job WHERE jobname = 'people-profile-reconcile-hourly');

SELECT cron.schedule(
  'people-profile-reconcile-hourly',
  '7 * * * *',
  $$SELECT public.trigger_people_profile_reconcile();$$
);