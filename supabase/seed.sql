-- Local and CI only: four sign-ins, each with the password "password123".
-- Owner, admin and member are on the team; outsider has signed up but was never invited.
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
