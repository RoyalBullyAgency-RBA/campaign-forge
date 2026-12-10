-- A client's Brand: a logo for light backgrounds and one for dark, and its colours, each with its
-- role. Any teammate changes it on the client's Profile, saved over the version read, as its
-- business facts are. The logos' files are kept in Storage, in the logos bucket, each under its
-- client's id: <client id>/<file id>.

-- Only the team reads the logos, through links the server signs for each read of a Profile. A
-- file the bucket takes is an image of at most 5 MB.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'logos',
  'logos',
  false,
  5242880,
  array['image/png', 'image/jpeg', 'image/webp', 'image/svg+xml']
);

-- A Profile signs a link to each of its client's logos.
create policy "Teammates read logos"
  on storage.objects for select to authenticated
  using (bucket_id = 'logos' and public.my_role() is not null);

-- A save keeps each new logo under the client it's for.
create policy "Teammates add logos to a client"
  on storage.objects for insert to authenticated
  with check (
    bucket_id = 'logos'
    and public.my_role() is not null
    and (storage.foldername(name))[1] in (select c.id::text from public.clients c)
  );

-- A save removes the logos it replaces, and deleting a client removes its logos.
create policy "Teammates remove logos"
  on storage.objects for delete to authenticated
  using (bucket_id = 'logos' and public.my_role() is not null);

-- Whether these are a client's colours: a list of at most 12, each a colour as #RRGGBB in capitals
-- and its role in the brand ("Main", "Accent"), which isn't blank or long.
create function public.are_colours(colours jsonb) returns boolean
  language sql immutable set search_path = ''
  as $$
    select jsonb_typeof(colours) = 'array' and jsonb_array_length(colours) <= 12 and not exists (
      select 1 from jsonb_array_elements(colours) as colour(about)
      where jsonb_typeof(colour.about) is distinct from 'object'
        or jsonb_typeof(colour.about -> 'hex') is distinct from 'string'
        or jsonb_typeof(colour.about -> 'role') is distinct from 'string'
        or colour.about - 'hex' - 'role' <> '{}'::jsonb
        or colour.about ->> 'hex' !~ '^#[0-9A-F]{6}$'
        or char_length(btrim(colour.about ->> 'role')) not between 1 and 40
    )
  $$;

-- The check below calls it as whoever writes the row.
revoke all on function public.are_colours(jsonb) from public, anon, authenticated;
grant execute on function public.are_colours(jsonb) to authenticated;

-- Each logo is its file in the logos bucket, under this client's id, and the name it was picked
-- with, which the Brand card shows. A client has both or neither of each. Its colours are in the
-- order the team put them in: [{ "hex": "#0E7490", "role": "Main" }].
alter table public.clients
  add column logo_light_file text,
  add column logo_light_name text,
  add column logo_dark_file text,
  add column logo_dark_name text,
  add column colours jsonb not null default '[]'::jsonb,
  add constraint logo_light_is_whole check (
    (logo_light_file is null) = (logo_light_name is null)
  ),
  add constraint logo_dark_is_whole check (
    (logo_dark_file is null) = (logo_dark_name is null)
  ),
  add constraint logos_are_the_clients_own check (
    starts_with(logo_light_file, id::text || '/') is not false
    and starts_with(logo_dark_file, id::text || '/') is not false
  ),
  add constraint logo_names_fit check (
    char_length(btrim(logo_light_name)) between 1 and 200
    and char_length(btrim(logo_dark_name)) between 1 and 200
  ),
  add constraint colours_have_roles check (public.are_colours(colours));

grant update (logo_light_file, logo_light_name, logo_dark_file, logo_dark_name, colours)
  on public.clients to authenticated;
