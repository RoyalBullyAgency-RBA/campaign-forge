# Social Publishing Scheduler — Runbook (Phase 6)

## Architecture

- `pg_cron` fires every minute → calls
  `public.trigger_social_publish_dispatch()` (SECURITY DEFINER, service_role only).
- The function reads two Vault secrets and issues one `net.http_post` to the
  `social-publish-worker` Edge Function.
- The worker authenticates via `INTERNAL_FUNCTION_SECRET`, calls
  `claim_due_social_targets(worker_id, batch_size)` (SKIP LOCKED, batch ≤ 10),
  and invokes `social-publish-target` once per claimed row over HTTPS.
- The worker never self-invokes. If more targets are due, the next Cron tick
  claims them.
- `Publish now` in the UI additionally calls the worker once from the server
  side (`social-schedule-post`) as an optimization; Cron is the reliability
  fallback.

## One-time Vault setup (required before Cron can reach the worker)

The migration deliberately does **not** commit any secrets. After deploying,
create two Vault entries — run once from an admin SQL console:

```sql
select vault.create_secret(
  'https://<project-ref>.supabase.co/functions/v1/social-publish-worker',
  'social_publish_worker_url'
);
select vault.create_secret(
  '<INTERNAL_FUNCTION_SECRET value>',
  'internal_function_secret'
);
```

To rotate:

```sql
select vault.update_secret(
  (select id from vault.secrets where name = 'internal_function_secret'),
  '<new secret value>'
);
```

Rotate `INTERNAL_FUNCTION_SECRET` in Edge Function secrets **at the same time**
so the worker still accepts the token used by the cron dispatcher.

## Inspecting Cron

```sql
-- Confirm the job exists exactly once
select jobid, jobname, schedule, active
  from cron.job
 where jobname = 'social-publish-dispatch-every-minute';

-- Most recent 20 invocations
select start_time, status, return_message
  from cron.job_run_details d
  join cron.job j on j.jobid = d.jobid
 where j.jobname = 'social-publish-dispatch-every-minute'
 order by start_time desc
 limit 20;

-- Outbound HTTP responses (pg_net)
select id, status_code, error_msg, created
  from net._http_response
 order by id desc limit 20;
```

## Pause / resume / remove

```sql
-- Pause (keeps the row, stops firing)
update cron.job set active = false
 where jobname = 'social-publish-dispatch-every-minute';

-- Resume
update cron.job set active = true
 where jobname = 'social-publish-dispatch-every-minute';

-- Remove entirely
select cron.unschedule(
  (select jobid from cron.job where jobname = 'social-publish-dispatch-every-minute')
);
```

**Recreate after an unschedule.** The job was never created by a migration — nothing in
`supabase/migrations/` schedules it — so if the row is removed, this is the only record of
how to put it back:

```sql
select cron.schedule(
  'social-publish-dispatch-every-minute',
  '* * * * *',
  $$select public.trigger_social_publish_dispatch();$$
);
```

> Removed on 2026-09-16 ahead of the first edge-function deploy, so the dispatcher could not
> start hitting a live worker unattended. `update cron.job set active = false` is the gentler
> option but is not granted to the role the Lovable MCP connects as; `cron.unschedule` is.
> Recreate it deliberately once `social-publish-worker` has been invoked by hand and watched.

Pausing Cron **does not** cancel scheduled posts — they stay queued and
resume publishing once Cron is re-enabled.

## Health / manual dispatch (admin only)

- `select * from public.admin_social_publish_health();` — counts of due,
  publishing, stale-locked, retry-wait, failed and scheduled targets, plus
  the last Cron run timestamp/status.
- `select public.admin_run_social_dispatch_now();` — fires a single dispatcher
  invocation immediately. Both functions require `public.is_admin(auth.uid())`
  and never expose tokens or Vault secrets to the caller.

## Recovering stale / stuck targets

Stale locks (a worker that crashed mid-publish) are eligible for reclaim
after 5 minutes; Cron picks them up on the next tick. To force recovery:

```sql
update public.social_post_targets
   set status = 'retry_wait',
       locked_at = null, locked_by = null,
       next_attempt_at = now()
 where status = 'publishing'
   and locked_at < now() - interval '5 minutes';
```

## Meta incident — disable publishing without deleting schedules

```sql
-- Stop dispatching. Schedules stay intact.
update cron.job set active = false
 where jobname = 'social-publish-dispatch-every-minute';
```

Announce the pause in the UI banner if the incident is long-running. Re-enable
by setting `active = true` when Meta recovers.

## Secret rotation checklist

1. Generate a new `INTERNAL_FUNCTION_SECRET` value.
2. Update the Edge Function secret in Project Settings.
3. Update the Vault entry (`vault.update_secret` above).
4. Verify one Cron tick succeeds (`cron.job_run_details.status = 'succeeded'`
   and worker returns HTTP 200 in Edge logs).
