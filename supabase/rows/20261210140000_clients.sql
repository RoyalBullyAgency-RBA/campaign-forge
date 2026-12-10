-- A client the first Owner added by its name alone, so it isn't ready yet.
insert into public.clients (id, name, version, added_at, edited_at, edited_by)
values (
  '00000000-0000-4000-8000-000000000201',
  'First Client',
  1,
  '2026-12-10 14:00:00+00',
  '2026-12-10 14:00:00+00',
  '00000000-0000-4000-8000-000000000001'
);
