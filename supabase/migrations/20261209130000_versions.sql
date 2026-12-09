-- Two people editing the same thing: the second save used to replace the first without a word.
-- Now each thing a person opens, changes and saves carries a version. A save says which version
-- its editor read, and is refused when someone else saved in between.
--
-- What has a version: a client's name (clients.version), its business card and its brand card
-- (one each, so two people on different cards don't meet), each person and each reference object.

alter table public.clients
  add column version integer not null default 1,
  add column business_version integer not null default 1,
  add column brand_version integer not null default 1;
alter table public.people add column version integer not null default 1;
alter table public.reference_objects add column version integer not null default 1;

create function public.refuse_stale_save() returns void
language plpgsql set search_path = '' as $$
begin
  raise exception 'Someone else changed this while you were editing. Reload the page to see their change, then make yours again.'
    using errcode = '40001';
end
$$;

-- Replaces every fact of one profile card (business or brand) at once, in the order given.
-- Each element: {field, value, label?, storage_path?, unsure?: {note, source}}.
-- read_version is the card's version when its editor opened it.
drop function public.save_facts(uuid, text, jsonb);
create function public.save_facts(target_client uuid, card text, facts jsonb, read_version integer) returns void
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

  -- This locks the client's row, so two saves of one card queue here and the second sees the
  -- version the first left.
  if card = 'business' then
    update public.clients set business_version = business_version + 1
    where id = target_client and business_version = read_version;
  else
    update public.clients set brand_version = brand_version + 1
    where id = target_client and brand_version = read_version;
  end if;
  if not found then
    if exists (select 1 from public.clients where id = target_client) then
      perform public.refuse_stale_save();
    end if;
    raise exception 'That client no longer exists' using errcode = 'P0002';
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
-- person: {id?, version?, name, title?, sounds_like?, ipa?}; photos: [{storage_path, file_name}].
-- A person who's already there is saved with the version their editor read.
create or replace function public.save_person(target_client uuid, person jsonb, person_photos jsonb) returns uuid
language plpgsql set search_path = '' as $$
declare
  saved uuid;
begin
  if person ? 'id' then
    update public.people set
      name = btrim(person ->> 'name'),
      title = nullif(btrim(person ->> 'title'), ''),
      sounds_like = nullif(btrim(person ->> 'sounds_like'), ''),
      ipa = nullif(btrim(person ->> 'ipa'), ''),
      version = version + 1
    where id = (person ->> 'id')::uuid and client_id = target_client
      and version = (person ->> 'version')::integer
    returning id into saved;
    if saved is null then
      if exists (select 1 from public.people where id = (person ->> 'id')::uuid and client_id = target_client) then
        perform public.refuse_stale_save();
      end if;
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

-- Picking a voice sets that one field and nothing else, so the last pick stands. It leaves the
-- person's version alone: someone with the person open for editing isn't refused over it, and
-- their save doesn't touch the voice.
create function public.set_voice(target_person uuid, new_voice text) returns void
language sql set search_path = '' as $$
  update public.people set voice_id = new_voice where id = target_person
$$;

-- Saves a reference object and replaces its photos. Returns the object's id.
-- An object that's already there is saved with the version its editor read.
drop function public.save_object(uuid, text, jsonb, uuid);
create function public.save_object(
  target_client uuid, object_name text, object_photos jsonb,
  existing_object uuid default null, read_version integer default null
) returns uuid
language plpgsql set search_path = '' as $$
declare
  saved uuid;
begin
  if existing_object is not null then
    update public.reference_objects set name = btrim(object_name), version = version + 1
    where id = existing_object and client_id = target_client and version = read_version
    returning id into saved;
    if saved is null then
      if exists (select 1 from public.reference_objects where id = existing_object and client_id = target_client) then
        perform public.refuse_stale_save();
      end if;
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
