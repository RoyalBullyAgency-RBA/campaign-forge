-- A client's Reference objects: things that appear in its content and never speak, such as a roof
-- cricket or the company truck. Each has a name and photos, and no voice. Any teammate adds,
-- renames and deletes them on the client's Profile, a change saved over the version read, as a
-- person is. Their photos' files are in the photos bucket under the client's id, as people's are.

-- An object's photos are in the order the team put them in:
-- [{ "file": "<client id>/<file id>", "name": "cricket-front.png" }].
create table public.reference_objects (
  id uuid primary key default gen_random_uuid(),
  client_id uuid not null references public.clients (id) on delete cascade,
  name text not null check (char_length(btrim(name)) between 1 and 80),
  photos jsonb not null default '[]'::jsonb,
  version integer not null default 1,
  added_at timestamptz not null default now(),
  constraint photos_are_the_clients_own check (public.are_photos(photos, client_id))
);

-- A Profile reads its client's objects in the order they were added.
create index reference_objects_by_client on public.reference_objects (client_id, added_at, id);

alter table public.reference_objects enable row level security;

create policy "Teammates read every reference object"
  on public.reference_objects for select to authenticated
  using (public.my_role() is not null);

create policy "Teammates add reference objects to a client"
  on public.reference_objects for insert to authenticated
  with check (public.my_role() is not null);

create policy "Teammates change reference objects"
  on public.reference_objects for update to authenticated
  using (public.my_role() is not null)
  with check (public.my_role() is not null);

create policy "Teammates delete reference objects"
  on public.reference_objects for delete to authenticated
  using (public.my_role() is not null);

-- An object stays on the client it was added to.
revoke all on public.reference_objects from anon, authenticated;
grant select, delete on public.reference_objects to authenticated;
grant insert (client_id, name, photos) on public.reference_objects to authenticated;
grant update (name, photos, version) on public.reference_objects to authenticated;

-- Adding, changing or deleting an object is a change to its client, as a person's is: whoever made
-- it is the client's last editor, now, and the client's version stays.
create trigger mark_client_of_reference_object_edited
  after insert or update or delete on public.reference_objects
  for each row execute function public.mark_client_of_person_edited();
