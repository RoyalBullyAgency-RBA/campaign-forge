-- A reel's cover History: every picture generated for the reel, which reel_pictures already keeps,
-- and every picture that was in use when the cover was saved, by Save or Looks good, which this
-- keeps. Clicking around without saving leaves no trace: only a save of the cover writes here, and
-- the database writes it itself, from what was saved.

-- A picture that was in use in a reel's saved cover, once for each picture, with how it sat in
-- the frame and when the cover was last saved with it. It belongs to its reel and goes with it.
create table public.reel_cover_saves (
  reel_id uuid not null references public.reels (id) on delete cascade,
  picture jsonb not null,
  crop jsonb not null,
  saved_at timestamptz not null,
  primary key (reel_id, picture),
  constraint picture_is_a_picture check (
    coalesce(
      jsonb_typeof(picture) = 'object'
        and picture - 'from' - 'file' = '{}'::jsonb
        and picture ->> 'from' in ('profile', 'upload', 'generated')
        and jsonb_typeof(picture -> 'file') = 'string',
      false
    )
  ),
  constraint crop_is_a_crop check (
    coalesce(
      jsonb_typeof(crop) = 'object'
        and crop - 'x' - 'y' - 'zoom' = '{}'::jsonb
        and jsonb_typeof(crop -> 'x') = 'number'
        and jsonb_typeof(crop -> 'y') = 'number'
        and jsonb_typeof(crop -> 'zoom') = 'number',
      false
    )
  )
);

-- A reel's History is read the last saved first.
create index reel_cover_saves_by_reel on public.reel_cover_saves (reel_id, saved_at desc);

alter table public.reel_cover_saves enable row level security;

create policy "Teammates read every reel's saved covers"
  on public.reel_cover_saves for select to authenticated
  using (public.my_role() is not null);

-- Only a save of the cover writes here, through the trigger below.
revoke all on public.reel_cover_saves from anon, authenticated;
grant select on public.reel_cover_saves to authenticated;

-- Each save of a reel's cover keeps its picture, how it sat and when, past row level security,
-- which lets no one write a saved cover by hand. The same picture saved again keeps its latest.
create function public.keep_reel_cover_save() returns trigger
  language plpgsql security definer set search_path = ''
  as $$
    begin
      insert into public.reel_cover_saves (reel_id, picture, crop, saved_at)
      values (
        new.reel_id, new.saved -> 'picture', new.saved -> 'crop', coalesce(new.saved_at, now())
      )
      on conflict (reel_id, picture)
      do update set crop = excluded.crop, saved_at = excluded.saved_at;
      return null;
    end
  $$;

revoke all on function public.keep_reel_cover_save() from public, anon, authenticated;

create trigger keep_reel_cover_save
  after update on public.reel_steps
  for each row
  when (new.step = 'cover' and new.saved <> '{}'::jsonb and new.version <> old.version)
  execute function public.keep_reel_cover_save();

-- A cover saved before History was kept is in its History, as it was saved.
insert into public.reel_cover_saves (reel_id, picture, crop, saved_at)
select reel_id, saved -> 'picture', saved -> 'crop', saved_at
from public.reel_steps
where step = 'cover' and saved <> '{}'::jsonb and saved_at is not null;
