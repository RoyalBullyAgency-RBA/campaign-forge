-- Moves the old Campaign Forge database out of the app's way, into the schema `legacy`.
-- Ran once against Lovable Cloud on 2026-12-09. restore-legacy.sql undoes it exactly.
-- Auth users, storage buckets and their files stay where they are.
begin;

create schema legacy;

-- The hourly job posted to the old People Cloner edge function.
select cron.unschedule('people-profile-reconcile-hourly');

-- The old sign-up trigger inserted into public.profiles.
drop trigger on_auth_user_created on auth.users;

alter publication supabase_realtime drop table
  public.campaigns, public.campaign_assets, public.campaign_asset_versions, public.automation_jobs,
  public.generation_logs, public.campaign_asset_images, public.chat_messages, public.notifications;

do $$
declare r record;
begin
  for r in
    select c.relname, c.relkind from pg_class c
    where c.relnamespace = 'public'::regnamespace and c.relkind in ('r', 'p', 'v', 'm')
  loop
    execute format('alter %s public.%I set schema legacy',
      case r.relkind when 'v' then 'view' when 'm' then 'materialized view' else 'table' end, r.relname);
  end loop;

  -- Sequences a table owns moved with it; this moves any left on their own.
  for r in select c.relname from pg_class c where c.relnamespace = 'public'::regnamespace and c.relkind = 'S'
  loop
    execute format('alter sequence public.%I set schema legacy', r.relname);
  end loop;

  for r in
    select p.proname, pg_get_function_identity_arguments(p.oid) as args, p.prokind from pg_proc p
    where p.pronamespace = 'public'::regnamespace
      and not exists (select 1 from pg_depend d where d.objid = p.oid and d.deptype = 'e')
  loop
    execute format('alter %s public.%I(%s) set schema legacy',
      case r.prokind when 'p' then 'procedure' when 'a' then 'aggregate' else 'function' end, r.proname, r.args);
  end loop;

  for r in
    select t.typname from pg_type t
    where t.typnamespace = 'public'::regnamespace and t.typtype in ('e', 'd', 'c')
      and not exists (select 1 from pg_class c where c.reltype = t.oid)
  loop
    execute format('alter type public.%I set schema legacy', r.typname);
  end loop;
end $$;

commit;
