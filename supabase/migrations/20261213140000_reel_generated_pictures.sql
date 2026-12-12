-- A reel's cover picture can be generated: Leonardo makes it from a prompt, with @ mentions of the
-- client's people and objects, and reference photos from their Profile, on the image model picked.
-- Each picture made is kept for the reel, with what it was made from, and can be put in the cover,
-- moved and zoomed, and saved as any other picture is.

-- A picture Leonardo made for one reel. Its file is kept in the reels bucket under the reel's id,
-- listed in reel_files first as every file of a reel is, so it goes with the reel. It keeps the
-- prompt it was made from, each mention a link to the person or object by id with the name it
-- showed, the image model, and the Profile photos sent as references, so it can be made again. What
-- Leonardo charged for it is kept too, and never read by the app: no one is granted it.
create table public.reel_pictures (
  file text primary key references public.reel_files (file) on delete cascade,
  reel_id uuid not null references public.reels (id) on delete cascade,
  prompt jsonb not null,
  model text not null,
  reference_photos jsonb not null default '[]'::jsonb,
  generation text not null,
  cost_dollars numeric(10, 4) not null,
  made_at timestamptz not null default now(),
  made_by uuid default auth.uid() references auth.users (id) on delete set null,
  constraint made_under_its_reel check (starts_with(file, reel_id::text || '/')),
  constraint prompt_is_parts check (
    jsonb_typeof(prompt) = 'array' and jsonb_array_length(prompt) between 1 and 200
  ),
  constraint a_known_model check (model in ('nano-banana-pro', 'gpt-image-2.6')),
  constraint reference_photos_are_files check (
    jsonb_typeof(reference_photos) = 'array' and jsonb_array_length(reference_photos) <= 16
  ),
  constraint generation_named check (char_length(generation) between 1 and 100),
  constraint cost_not_negative check (cost_dollars >= 0)
);

-- A reel's pictures are read in the order they were made: the first is Picture v1.
create index reel_pictures_by_reel on public.reel_pictures (reel_id, made_at, file);

alter table public.reel_pictures enable row level security;

create policy "Teammates read every reel's generated pictures"
  on public.reel_pictures for select to authenticated
  using (public.my_role() is not null);

create policy "Teammates keep a picture generated for a reel"
  on public.reel_pictures for insert to authenticated
  with check (public.my_role() is not null);

-- Everything but what it cost is read; what it cost is only written, as it was charged.
revoke all on public.reel_pictures from anon, authenticated;
grant select (file, reel_id, prompt, model, reference_photos, generation, made_at, made_by)
  on public.reel_pictures to authenticated;
grant insert (file, reel_id, prompt, model, reference_photos, generation, cost_dollars)
  on public.reel_pictures to authenticated;

-- A saved cover's picture may now be a picture generated for this reel, by its file under the
-- reel's own id, as an upload is: one reel never uses another's.
create or replace function public.is_reel_cover(cover jsonb, reel uuid) returns boolean
  language sql immutable set search_path = ''
  as $$
    select coalesce(
      jsonb_typeof(cover) = 'object'
        and cover - 'picture' - 'crop' = '{}'::jsonb
        and jsonb_typeof(cover -> 'picture') = 'object'
        and (cover -> 'picture') - 'from' - 'file' = '{}'::jsonb
        and jsonb_typeof(cover -> 'picture' -> 'file') = 'string'
        and case cover -> 'picture' ->> 'from'
          when 'profile' then
            (cover -> 'picture' ->> 'file') ~ '^[0-9a-f-]{36}/[0-9a-f-]{36}$'
          when 'upload' then
            starts_with(cover -> 'picture' ->> 'file', reel::text || '/')
          when 'generated' then
            starts_with(cover -> 'picture' ->> 'file', reel::text || '/')
          else false
        end
        and jsonb_typeof(cover -> 'crop') = 'object'
        and (cover -> 'crop') - 'x' - 'y' - 'zoom' = '{}'::jsonb
        and jsonb_typeof(cover -> 'crop' -> 'x') = 'number'
        and jsonb_typeof(cover -> 'crop' -> 'y') = 'number'
        and jsonb_typeof(cover -> 'crop' -> 'zoom') = 'number'
        and (cover -> 'crop' ->> 'x')::numeric between 0 and 100
        and (cover -> 'crop' ->> 'y')::numeric between 0 and 100
        and (cover -> 'crop' ->> 'zoom')::numeric between 1 and 3,
      false
    )
  $$;
