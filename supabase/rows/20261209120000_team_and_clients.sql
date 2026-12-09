-- Rows as the app made them right after 20261209120000_team_and_clients: the team, and one client
-- with one of everything. Every later migration runs over these before any test does, the way it
-- will meet production's rows. Local and CI only.
--
-- The four sign-ins all have the password "password123". Owner, admin and member are on the team;
-- outsider signed up but was never invited.
insert into auth.users (
  instance_id, id, aud, role, email, encrypted_password, email_confirmed_at,
  raw_app_meta_data, raw_user_meta_data, created_at, updated_at,
  confirmation_token, recovery_token, email_change, email_change_token_new
)
select
  '00000000-0000-0000-0000-000000000000', u.id, 'authenticated', 'authenticated', u.email,
  extensions.crypt('password123', extensions.gen_salt('bf')), now(),
  '{"provider":"email","providers":["email"]}', jsonb_build_object('full_name', u.name), now(), now(),
  '', '', '', ''
from (values
  ('00000000-0000-4000-8000-000000000001'::uuid, 'owner@campaign-forge.test', 'Olivia Owner'),
  ('00000000-0000-4000-8000-000000000002'::uuid, 'admin@campaign-forge.test', 'Adam Admin'),
  ('00000000-0000-4000-8000-000000000003'::uuid, 'member@campaign-forge.test', 'Mia Member'),
  ('00000000-0000-4000-8000-000000000004'::uuid, 'outsider@campaign-forge.test', 'Otto Outsider')
) as u (id, email, name);

insert into auth.identities (id, user_id, provider_id, identity_data, provider, last_sign_in_at, created_at, updated_at)
select gen_random_uuid(), id, id::text, jsonb_build_object('sub', id::text, 'email', email), 'email', now(), now(), now()
from auth.users;

insert into public.members (user_id, name, role) values
  ('00000000-0000-4000-8000-000000000001', 'Olivia Owner', 'owner'),
  ('00000000-0000-4000-8000-000000000002', 'Adam Admin', 'admin'),
  ('00000000-0000-4000-8000-000000000003', 'Mia Member', 'member');

insert into public.invites (role, created_by) values
  ('member', '00000000-0000-4000-8000-000000000001');

insert into public.clients (id, name) values
  ('00000000-0000-4000-9000-000000000001', 'Harbor Dental');

insert into public.client_facts (client_id, field, position, value, label, unsure, unsure_note, unsure_source) values
  ('00000000-0000-4000-9000-000000000001', 'name_in_content', 0, 'Harbor Dental', null, false, null, null),
  ('00000000-0000-4000-9000-000000000001', 'phone', 0, '(555) 010-0199', 'Front desk', false, null, null),
  ('00000000-0000-4000-9000-000000000001', 'city', 0, 'Lakeside', null, true, 'They may have moved', 'Their old website'),
  ('00000000-0000-4000-9000-000000000001', 'color', 0, '#0F766E', 'Teal', false, null, null);

insert into public.people (id, client_id, name, title) values
  ('00000000-0000-4000-9000-000000000002', '00000000-0000-4000-9000-000000000001', 'Ana Reyes', 'Dentist');

insert into public.reference_objects (id, client_id, name) values
  ('00000000-0000-4000-9000-000000000003', '00000000-0000-4000-9000-000000000001', 'Front sign');

-- The row only: its file isn't in storage. Rows are here for migrations to run over.
insert into public.photos (client_id, object_id, position, storage_path, file_name) values
  ('00000000-0000-4000-9000-000000000001', '00000000-0000-4000-9000-000000000003', 0,
   '00000000-0000-4000-9000-000000000001/front-sign.jpg', 'front-sign.jpg');
