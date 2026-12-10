-- Every table the data API can reach has row level security on. Without it, the publishable key
-- reads and writes the whole table. Each table's policies get tests of their own in tests/db/.
begin;
select plan(1);

select is_empty(
  $$
    select c.relname::text
    from pg_class c
    join pg_namespace n on n.oid = c.relnamespace
    where n.nspname = 'public' and c.relkind in ('r', 'p') and not c.relrowsecurity
  $$,
  'Every table in public has row level security on: add "alter table public.<table> enable row level security" and a policy for each way the app uses it'
);

select * from finish();
rollback;
