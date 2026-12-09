-- Undoes retire-legacy.sql: moves everything in `legacy` back to `public` and restores the
-- old sign-up trigger, hourly job and realtime tables. Run it only after removing whatever
-- the new app created in public under the same names.
begin;

do $$
declare r record;
begin
  for r in
    select c.relname, c.relkind from pg_class c
    where c.relnamespace = 'legacy'::regnamespace and c.relkind in ('r', 'p', 'v', 'm')
  loop
    execute format('alter %s legacy.%I set schema public',
      case r.relkind when 'v' then 'view' when 'm' then 'materialized view' else 'table' end, r.relname);
  end loop;
  for r in select c.relname from pg_class c where c.relnamespace = 'legacy'::regnamespace and c.relkind = 'S'
  loop
    execute format('alter sequence legacy.%I set schema public', r.relname);
  end loop;
  for r in
    select p.proname, pg_get_function_identity_arguments(p.oid) as args, p.prokind from pg_proc p
    where p.pronamespace = 'legacy'::regnamespace
  loop
    execute format('alter %s legacy.%I(%s) set schema public',
      case r.prokind when 'p' then 'procedure' when 'a' then 'aggregate' else 'function' end, r.proname, r.args);
  end loop;
  for r in
    select t.typname from pg_type t
    where t.typnamespace = 'legacy'::regnamespace and t.typtype in ('e', 'd', 'c')
      and not exists (select 1 from pg_class c where c.reltype = t.oid)
  loop
    execute format('alter type legacy.%I set schema public', r.typname);
  end loop;
end $$;

alter publication supabase_realtime add table
  public.campaigns, public.campaign_assets, public.campaign_asset_versions, public.automation_jobs,
  public.generation_logs, public.campaign_asset_images, public.chat_messages, public.notifications;

create trigger on_auth_user_created after insert on auth.users
  for each row execute function public.handle_new_user();

select cron.schedule('people-profile-reconcile-hourly', '7 * * * *',
  'SELECT public.trigger_people_profile_reconcile();');

drop schema legacy;

commit;
