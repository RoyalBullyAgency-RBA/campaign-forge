-- A client's People: everyone who speaks in its content, a mascot included. Each has a name, a
-- title if they're introduced by one, photos, and a voice from the agency's ElevenLabs account.
-- Any teammate adds, changes and removes them on the client's Profile, a change saved over the
-- version read, as a client's business facts are. Their photos' files are kept in Storage, in the
-- photos bucket, each under its client's id: <client id>/<file id>.

-- What kind a voice is, by how it came to be in the ElevenLabs account: cloned from a recording,
-- one of ElevenLabs' own stock voices, designed from a description, or added from its Voice Library.
create type public.voice_kind as enum ('cloned', 'default', 'designed', 'library');

-- Only the team sees the photos, through links the server signs for each read of a Profile. A
-- file the bucket takes is a photo of at most 10 MB.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('photos', 'photos', false, 10485760, array['image/png', 'image/jpeg', 'image/webp']);

-- A Profile signs a link to each of its people's photos.
create policy "Teammates read photos"
  on storage.objects for select to authenticated
  using (bucket_id = 'photos' and public.my_role() is not null);

-- A save keeps each new photo under the client its person is on.
create policy "Teammates add photos to a client"
  on storage.objects for insert to authenticated
  with check (
    bucket_id = 'photos'
    and public.my_role() is not null
    and (storage.foldername(name))[1] in (select c.id::text from public.clients c)
  );

-- A save removes the photos it lets go of, and removing a person or deleting a client removes theirs.
create policy "Teammates remove photos"
  on storage.objects for delete to authenticated
  using (bucket_id = 'photos' and public.my_role() is not null);

-- Whether these are a person's photos on this client: a list of at most 10, each its file in the
-- photos bucket under the client's id, once, and the name it was picked with, which isn't blank
-- or long.
create function public.are_photos(photos jsonb, client uuid) returns boolean
  language sql immutable set search_path = ''
  as $$
    select case when jsonb_typeof(photos) is distinct from 'array' then false else
      jsonb_array_length(photos) <= 10
      and not exists (
        select 1 from jsonb_array_elements(photos) as photo(about)
        where jsonb_typeof(photo.about) is distinct from 'object'
          or jsonb_typeof(photo.about -> 'file') is distinct from 'string'
          or jsonb_typeof(photo.about -> 'name') is distinct from 'string'
          or photo.about - 'file' - 'name' <> '{}'::jsonb
          or not starts_with(photo.about ->> 'file', client::text || '/')
          or char_length(btrim(photo.about ->> 'name')) not between 1 and 200
      )
      and (
        select count(distinct photo.about ->> 'file') from jsonb_array_elements(photos) as photo(about)
      ) = jsonb_array_length(photos)
    end
  $$;

-- The check below calls it as whoever writes the row.
revoke all on function public.are_photos(jsonb, uuid) from public, anon, authenticated;
grant execute on function public.are_photos(jsonb, uuid) to authenticated;

-- A person's voice is ElevenLabs' id for it, with its name and kind as they were when it was
-- picked, which the person's card shows. Their photos are in the order the team put them in:
-- [{ "file": "<client id>/<file id>", "name": "nora-front.png" }].
create table public.people (
  id uuid primary key default gen_random_uuid(),
  client_id uuid not null references public.clients (id) on delete cascade,
  name text not null check (char_length(btrim(name)) between 1 and 80),
  title text check (char_length(btrim(title)) between 1 and 80),
  voice_id text not null check (voice_id ~ '^[A-Za-z0-9_-]{1,100}$'),
  voice_name text not null check (char_length(btrim(voice_name)) between 1 and 200),
  voice_kind public.voice_kind not null,
  photos jsonb not null default '[]'::jsonb,
  version integer not null default 1,
  added_at timestamptz not null default now(),
  constraint photos_are_the_clients_own check (public.are_photos(photos, client_id))
);

-- A Profile reads its client's people in the order they were added.
create index people_by_client on public.people (client_id, added_at, id);

alter table public.people enable row level security;

create policy "Teammates read every person"
  on public.people for select to authenticated
  using (public.my_role() is not null);

create policy "Teammates add people to a client"
  on public.people for insert to authenticated
  with check (public.my_role() is not null);

create policy "Teammates change people"
  on public.people for update to authenticated
  using (public.my_role() is not null)
  with check (public.my_role() is not null);

create policy "Teammates remove people"
  on public.people for delete to authenticated
  using (public.my_role() is not null);

-- A person stays on the client they were added to.
revoke all on public.people from anon, authenticated;
grant select, delete on public.people to authenticated;
grant insert (client_id, name, title, voice_id, voice_name, voice_kind, photos)
  on public.people to authenticated;
grant update (name, title, voice_id, voice_name, voice_kind, photos, version)
  on public.people to authenticated;

-- Adding, changing or removing a person is a change to their client: whoever made it is the
-- client's last editor, now. The client's version stays, so a teammate changing its business
-- facts meanwhile still saves. Past row level security, which lets every teammate change a client.
create function public.mark_client_of_person_edited() returns trigger
  language plpgsql security definer set search_path = ''
  as $$
    begin
      update public.clients set edited_at = now()
      where id = coalesce(new.client_id, old.client_id);
      return null;
    end
  $$;

revoke all on function public.mark_client_of_person_edited() from public, anon, authenticated;

create trigger mark_client_of_person_edited
  after insert or update or delete on public.people
  for each row execute function public.mark_client_of_person_edited();
