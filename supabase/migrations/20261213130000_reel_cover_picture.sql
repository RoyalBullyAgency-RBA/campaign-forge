-- A reel's cover picture: one of the client's Profile photos, or an image uploaded for this reel
-- only, moved and zoomed inside the 9:16 frame. The Cover step saves which picture and how it sits
-- in the frame, over the version of the step that was read, as every step is saved.

-- An image a teammate uploaded for one reel, with the name it was picked with. Its file is kept in
-- the reels bucket under the reel's id, listed in reel_files first as every file of a reel is, so
-- it goes with the reel. No other reel sees it.
create table public.reel_uploads (
  file text primary key references public.reel_files (file) on delete cascade,
  reel_id uuid not null references public.reels (id) on delete cascade,
  name text not null,
  uploaded_at timestamptz not null default now(),
  constraint uploaded_under_its_reel check (starts_with(file, reel_id::text || '/')),
  constraint named check (char_length(btrim(name)) between 1 and 200)
);

-- A reel's uploads are read in the order they were uploaded.
create index reel_uploads_by_reel on public.reel_uploads (reel_id, uploaded_at, file);

alter table public.reel_uploads enable row level security;

create policy "Teammates read every reel's uploads"
  on public.reel_uploads for select to authenticated
  using (public.my_role() is not null);

create policy "Teammates upload an image for a reel"
  on public.reel_uploads for insert to authenticated
  with check (public.my_role() is not null);

revoke all on public.reel_uploads from anon, authenticated;
grant select on public.reel_uploads to authenticated;
grant insert (file, reel_id, name) on public.reel_uploads to authenticated;

-- Whether this is a reel's cover as saved: its picture and how it sits in the frame, and nothing
-- else. The picture is a Profile photo, by its file in the photos bucket (<client id>/<file id>),
-- or an upload, by its file under this reel's own id, so one reel never uses another's upload. The
-- crop is the point of the picture kept in the middle, x and y from 0 to 100, and its zoom, from 1,
-- filling the frame, to 3. Anything missing makes it false, never unknown, which a check would let
-- through.
create function public.is_reel_cover(cover jsonb, reel uuid) returns boolean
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

revoke all on function public.is_reel_cover(jsonb, uuid) from public, anon, authenticated;
grant execute on function public.is_reel_cover(jsonb, uuid) to authenticated;

alter table public.reel_steps
  add constraint saved_cover_is_a_cover check (
    step <> 'cover' or saved = '{}'::jsonb or public.is_reel_cover(saved, reel_id)
  );
