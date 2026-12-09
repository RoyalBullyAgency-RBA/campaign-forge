-- The first Owner, made outside the app, as production's will be.
insert into auth.users (id, instance_id, aud, role, email, encrypted_password, email_confirmed_at, created_at, updated_at)
values (
  '00000000-0000-4000-8000-000000000001',
  '00000000-0000-0000-0000-000000000000',
  'authenticated',
  'authenticated',
  'owner@rows.local',
  '',
  '2026-12-10 12:00:00+00',
  '2026-12-10 12:00:00+00',
  '2026-12-10 12:00:00+00'
);

insert into public.teammates (user_id, name, role, version, joined_at)
values ('00000000-0000-4000-8000-000000000001', 'First Owner', 'owner', 1, '2026-12-10 12:00:00+00');
