-- Campaign Forge: the agency's team, and its clients with their business facts, brand,
-- people and reference objects. Every table is readable only by team members.

-- ---------------------------------------------------------------- team

create type public.role as enum ('owner', 'admin', 'member');

create table public.members (
  user_id uuid primary key references auth.users (id) on delete cascade,
  name text not null check (length(btrim(name)) between 1 and 120),
  role public.role not null,
  joined_at timestamptz not null default now()
);

create table public.invites (
  id uuid primary key default gen_random_uuid(),
  token text not null unique default encode(extensions.gen_random_bytes(18), 'hex'),
  role public.role not null,
  created_by uuid not null references auth.users (id) on delete cascade,
  created_at timestamptz not null default now()
);

create function public.my_role() returns public.role
language sql stable security definer set search_path = '' as $$
  select role from public.members where user_id = auth.uid()
$$;

create function public.is_member() returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.members where user_id = auth.uid())
$$;

create function public.can_manage() returns boolean
language sql stable security definer set search_path = '' as $$
  select coalesce(public.my_role() in ('owner', 'admin'), false)
$$;

alter table public.members enable row level security;
create policy "members see the team" on public.members for select to authenticated using (public.is_member());

alter table public.invites enable row level security;
create policy "managers see invites" on public.invites for select to authenticated using (public.can_manage());
create policy "managers create invites" on public.invites for insert to authenticated
  with check (
    public.can_manage() and created_by = auth.uid() and (role <> 'owner' or public.my_role() = 'owner')
  );
create policy "managers revoke invites" on public.invites for delete to authenticated
  using (public.can_manage() and (role <> 'owner' or public.my_role() = 'owner'));

-- The team with each member's sign-in email, which lives in auth.users.
create function public.team()
returns table (user_id uuid, name text, email text, role public.role, joined_at timestamptz)
language sql stable security definer set search_path = '' as $$
  select m.user_id, m.name, u.email::text, m.role, m.joined_at
  from public.members m join auth.users u on u.id = m.user_id
  where public.is_member()
  order by m.joined_at, m.name
$$;

-- What an invite link grants, so the join page can say so before anyone signs in.
create function public.invite_role(invite_token text) returns public.role
language sql stable security definer set search_path = '' as $$
  select role from public.invites where token = invite_token
$$;

-- Joins the team with the invite's role. Someone already on the team keeps their role.
create function public.accept_invite(invite_token text, member_name text) returns public.role
language plpgsql security definer set search_path = '' as $$
declare
  granted public.role;
begin
  if auth.uid() is null then
    raise exception 'Sign in before accepting an invite' using errcode = '28000';
  end if;
  select role into granted from public.invites where token = invite_token;
  if granted is null then
    raise exception 'This invite link was revoked or never existed' using errcode = 'P0002';
  end if;
  insert into public.members (user_id, name, role)
  values (auth.uid(), btrim(member_name), granted)
  on conflict (user_id) do nothing;
  return public.my_role();
end
$$;

create function public.set_member_role(member_id uuid, new_role public.role) returns void
language plpgsql security definer set search_path = '' as $$
declare
  current_role_of_member public.role;
begin
  select role into current_role_of_member from public.members where user_id = member_id;
  if member_id = auth.uid() then
    raise exception 'You can''t change your own role' using errcode = '42501';
  end if;
  if not public.can_manage() then
    raise exception 'Only an owner or admin can change roles' using errcode = '42501';
  end if;
  if (current_role_of_member = 'owner' or new_role = 'owner') and public.my_role() <> 'owner' then
    raise exception 'Only an owner can make or change an owner' using errcode = '42501';
  end if;
  update public.members set role = new_role where user_id = member_id;
end
$$;

create function public.remove_member(member_id uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if member_id = auth.uid() then
    raise exception 'You can''t remove yourself' using errcode = '42501';
  end if;
  if not public.can_manage() then
    raise exception 'Only an owner or admin can remove someone' using errcode = '42501';
  end if;
  if (select role from public.members where user_id = member_id) = 'owner' and public.my_role() <> 'owner' then
    raise exception 'Only an owner can remove an owner' using errcode = '42501';
  end if;
  delete from public.members where user_id = member_id;
end
$$;

create function public.rename_me(new_name text) returns void
language sql security definer set search_path = '' as $$
  update public.members set name = btrim(new_name) where user_id = auth.uid()
$$;

-- ---------------------------------------------------------------- clients

create table public.clients (
  id uuid primary key default gen_random_uuid(),
  name text not null check (length(btrim(name)) between 1 and 200),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  -- A snapshot, so "last edited by" survives the editor leaving the team. stamp_client sets it.
  updated_by_name text not null default 'Campaign Forge'
);

-- One fact about a client's business or brand. A logo is a fact whose value is its file name.
create type public.fact_field as enum (
  'name_in_content', 'phone', 'email', 'website', 'service', 'city', 'offer', 'logo', 'color', 'tagline'
);

create table public.client_facts (
  id uuid primary key default gen_random_uuid(),
  client_id uuid not null references public.clients (id) on delete cascade,
  field public.fact_field not null,
  position integer not null check (position >= 0),
  value text not null check (length(btrim(value)) between 1 and 500),
  label text check (label is null or length(btrim(label)) between 1 and 60),
  storage_path text unique,
  unsure boolean not null default false,
  unsure_note text,
  unsure_source text,
  unique (client_id, field, position),
  constraint only_unsure_has_notes check (unsure or (unsure_note is null and unsure_source is null)),
  constraint only_phones_logos_colors_have_labels check (label is null or field in ('phone', 'logo', 'color')),
  constraint logos_and_only_logos_have_files check ((field = 'logo') = (storage_path is not null)),
  constraint colors_are_hex check (field <> 'color' or value ~ '^#[0-9A-F]{6}$')
);

create unique index client_facts_one_name_in_content on public.client_facts (client_id) where field = 'name_in_content';
create unique index client_facts_one_tagline on public.client_facts (client_id) where field = 'tagline';

create table public.people (
  id uuid primary key default gen_random_uuid(),
  client_id uuid not null references public.clients (id) on delete cascade,
  name text not null check (length(btrim(name)) between 1 and 120),
  title text check (title is null or length(btrim(title)) between 1 and 120),
  -- An ElevenLabs voice_id. The voice itself lives in the agency's ElevenLabs account.
  voice_id text check (voice_id is null or voice_id ~ '^[A-Za-z0-9]{1,64}$'),
  sounds_like text check (sounds_like is null or length(btrim(sounds_like)) between 1 and 200),
  ipa text check (ipa is null or length(btrim(ipa)) between 1 and 200),
  created_at timestamptz not null default now(),
  unique (id, client_id)
);

create table public.reference_objects (
  id uuid primary key default gen_random_uuid(),
  client_id uuid not null references public.clients (id) on delete cascade,
  name text not null check (length(btrim(name)) between 1 and 120),
  created_at timestamptz not null default now(),
  unique (id, client_id)
);

-- A photo of exactly one person or one reference object, of the same client.
create table public.photos (
  id uuid primary key default gen_random_uuid(),
  client_id uuid not null references public.clients (id) on delete cascade,
  person_id uuid,
  object_id uuid,
  position integer not null check (position >= 0),
  storage_path text not null unique,
  file_name text not null check (length(btrim(file_name)) between 1 and 255),
  foreign key (person_id, client_id) references public.people (id, client_id) on delete cascade,
  foreign key (object_id, client_id) references public.reference_objects (id, client_id) on delete cascade,
  constraint one_owner check (num_nonnulls(person_id, object_id) = 1)
);

create index on public.client_facts (client_id);
create index on public.people (client_id);
create index on public.reference_objects (client_id);
create index on public.photos (person_id);
create index on public.photos (object_id);

-- Any change to a client or what it holds marks the client edited, by whoever made it.
create function public.editor_name() returns text
language sql stable security definer set search_path = '' as $$
  select coalesce((select name from public.members where user_id = auth.uid()), 'Campaign Forge')
$$;

create function public.stamp_client() returns trigger
language plpgsql set search_path = '' as $$
begin
  new.updated_at := now();
  new.updated_by_name := public.editor_name();
  return new;
end
$$;

create trigger stamp_client before insert or update on public.clients
  for each row execute function public.stamp_client();

create function public.touch_client() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  update public.clients set updated_at = now()
  where id = coalesce(new.client_id, old.client_id);
  return null;
end
$$;

create trigger touch_client after insert or update or delete on public.client_facts
  for each row execute function public.touch_client();
create trigger touch_client after insert or update or delete on public.people
  for each row execute function public.touch_client();
create trigger touch_client after insert or update or delete on public.reference_objects
  for each row execute function public.touch_client();
create trigger touch_client after insert or update or delete on public.photos
  for each row execute function public.touch_client();

alter table public.clients enable row level security;
create policy "members see clients" on public.clients for select to authenticated using (public.is_member());
create policy "members add clients" on public.clients for insert to authenticated with check (public.is_member());
create policy "members edit clients" on public.clients for update to authenticated
  using (public.is_member()) with check (public.is_member());
create policy "managers delete clients" on public.clients for delete to authenticated using (public.can_manage());

do $$
declare t text;
begin
  foreach t in array array['client_facts', 'people', 'reference_objects', 'photos'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format(
      'create policy "members use %s" on public.%I for all to authenticated using (public.is_member()) with check (public.is_member())',
      t, t);
  end loop;
end $$;

-- Replaces every fact of one profile card (business or brand) at once, in the order given.
-- Each element: {field, value, label?, storage_path?, unsure?: {note, source}}.
create function public.save_facts(target_client uuid, card text, facts jsonb) returns void
language plpgsql set search_path = '' as $$
declare
  card_fields public.fact_field[];
begin
  card_fields := case card
    when 'business' then array['name_in_content', 'phone', 'email', 'website', 'service', 'city', 'offer']::public.fact_field[]
    when 'brand' then array['logo', 'color', 'tagline']::public.fact_field[]
  end;
  if card_fields is null then
    raise exception 'Unknown profile card %', card using errcode = '22023';
  end if;
  if exists (
    select 1 from jsonb_array_elements(facts) f where (f ->> 'field')::public.fact_field <> all (card_fields)
  ) then
    raise exception 'A % fact can only be one of %', card, card_fields using errcode = '22023';
  end if;

  delete from public.client_facts where client_id = target_client and field = any (card_fields);
  insert into public.client_facts (client_id, field, position, value, label, storage_path, unsure, unsure_note, unsure_source)
  select
    target_client,
    (f ->> 'field')::public.fact_field,
    (row_number() over (partition by f ->> 'field' order by ord)) - 1,
    btrim(f ->> 'value'),
    nullif(btrim(f ->> 'label'), ''),
    f ->> 'storage_path',
    f ? 'unsure',
    case when f ? 'unsure' then nullif(btrim(f -> 'unsure' ->> 'note'), '') end,
    case when f ? 'unsure' then nullif(btrim(f -> 'unsure' ->> 'source'), '') end
  from jsonb_array_elements(facts) with ordinality as e (f, ord);
end
$$;

-- Saves a person and replaces their photos. Returns the person's id.
-- person: {id?, name, title?, sounds_like?, ipa?}; photos: [{storage_path, file_name}].
create function public.save_person(target_client uuid, person jsonb, person_photos jsonb) returns uuid
language plpgsql set search_path = '' as $$
declare
  saved uuid;
begin
  if person ? 'id' then
    update public.people set
      name = btrim(person ->> 'name'),
      title = nullif(btrim(person ->> 'title'), ''),
      sounds_like = nullif(btrim(person ->> 'sounds_like'), ''),
      ipa = nullif(btrim(person ->> 'ipa'), '')
    where id = (person ->> 'id')::uuid and client_id = target_client
    returning id into saved;
    if saved is null then
      raise exception 'That person is no longer on this client' using errcode = 'P0002';
    end if;
  else
    insert into public.people (client_id, name, title, sounds_like, ipa)
    values (
      target_client, btrim(person ->> 'name'), nullif(btrim(person ->> 'title'), ''),
      nullif(btrim(person ->> 'sounds_like'), ''), nullif(btrim(person ->> 'ipa'), '')
    )
    returning id into saved;
  end if;

  delete from public.photos where person_id = saved;
  insert into public.photos (client_id, person_id, position, storage_path, file_name)
  select target_client, saved, (ord - 1)::integer, p ->> 'storage_path', p ->> 'file_name'
  from jsonb_array_elements(person_photos) with ordinality as e (p, ord);
  return saved;
end
$$;

-- Saves a reference object and replaces its photos. Returns the object's id.
create function public.save_object(
  target_client uuid, object_name text, object_photos jsonb, existing_object uuid default null
) returns uuid
language plpgsql set search_path = '' as $$
declare
  saved uuid;
begin
  if existing_object is not null then
    update public.reference_objects set name = btrim(object_name)
    where id = existing_object and client_id = target_client
    returning id into saved;
    if saved is null then
      raise exception 'That object is no longer on this client' using errcode = 'P0002';
    end if;
  else
    insert into public.reference_objects (client_id, name) values (target_client, btrim(object_name))
    returning id into saved;
  end if;

  delete from public.photos p where p.object_id = saved;
  insert into public.photos (client_id, object_id, position, storage_path, file_name)
  select target_client, saved, (ord - 1)::integer, ph ->> 'storage_path', ph ->> 'file_name'
  from jsonb_array_elements(object_photos) with ordinality as e (ph, ord);
  return saved;
end
$$;

-- ---------------------------------------------------------------- files

insert into storage.buckets (id, name, public) values ('client-files', 'client-files', false);

create policy "members read client files" on storage.objects for select to authenticated
  using (bucket_id = 'client-files' and public.is_member());
create policy "members upload client files" on storage.objects for insert to authenticated
  with check (bucket_id = 'client-files' and public.is_member());
create policy "members delete client files" on storage.objects for delete to authenticated
  using (bucket_id = 'client-files' and public.is_member());
