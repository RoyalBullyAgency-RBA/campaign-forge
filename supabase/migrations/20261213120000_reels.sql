-- A client's Reels: short vertical videos, each made in five steps, Words, Cover, Video, Overlay
-- and Finish. Any teammate starts a reel, saves its steps and deletes it. Each step is saved on its
-- own, over the version of it that was read, so two teammates on two steps never clash, and a late
-- save on the same step changes nothing. Each step remembers who saved it last and when, so the
-- late one can be told. What a step holds until it's saved is a draft, kept only in the browser.

-- The five steps, in the order a reel goes through them.
create type public.reel_step as enum ('words', 'cover', 'video', 'overlay', 'finish');

-- A reel. Its title is in its Words step. It was last edited when any of its steps was last saved,
-- by whoever saved it, or when it was started, by whoever started it.
create table public.reels (
  id uuid primary key default gen_random_uuid(),
  client_id uuid not null references public.clients (id) on delete cascade,
  added_at timestamptz not null default now(),
  edited_at timestamptz not null default now(),
  edited_by uuid default auth.uid() references auth.users (id) on delete set null
);

-- The reels list reads a client's reels, the last edited first.
create index reels_by_client on public.reels (client_id, edited_at desc, id);

alter table public.reels enable row level security;

create policy "Teammates read every reel"
  on public.reels for select to authenticated
  using (public.my_role() is not null);

create policy "Teammates delete reels"
  on public.reels for delete to authenticated
  using (public.my_role() is not null);

-- A reel is started with start_reel(), below, which gives it its steps. It stays on the client it
-- was started for, and its times are the database's.
revoke all on public.reels from anon, authenticated;
grant select, delete on public.reels to authenticated;

-- Whether these are a reel's words as saved: its title, which only names the reel in the app, its
-- hook, written on the cover, and its post caption, which isn't in the video. Each is there and
-- isn't blank or long, and nothing else is. A word missing makes it false, never unknown, which
-- a check would let through.
create function public.are_reel_words(words jsonb) returns boolean
  language sql immutable set search_path = ''
  as $$
    select coalesce(
      jsonb_typeof(words) = 'object'
        and words - 'title' - 'hook' - 'caption' = '{}'::jsonb
        and jsonb_typeof(words -> 'title') = 'string'
        and jsonb_typeof(words -> 'hook') = 'string'
        and jsonb_typeof(words -> 'caption') = 'string'
        and char_length(btrim(words ->> 'title')) between 1 and 120
        and char_length(btrim(words ->> 'hook')) between 1 and 200
        and char_length(btrim(words ->> 'caption')) between 1 and 2200,
      false
    )
  $$;

revoke all on function public.are_reel_words(jsonb) from public, anon, authenticated;
grant execute on function public.are_reel_words(jsonb) to authenticated;

-- One step of a reel, as it was last saved. A step that was never saved holds {} and no time. Each
-- save sends the version it read, one higher, and changes nothing once someone else saved first.
create table public.reel_steps (
  reel_id uuid not null references public.reels (id) on delete cascade,
  step public.reel_step not null,
  saved jsonb not null default '{}'::jsonb,
  version integer not null default 1,
  saved_at timestamptz,
  saved_by uuid references auth.users (id) on delete set null,
  primary key (reel_id, step),
  constraint saved_words_are_words check (
    step <> 'words' or saved = '{}'::jsonb or public.are_reel_words(saved)
  ),
  constraint saved_once_it_has_a_time check ((saved_at is null) = (saved = '{}'::jsonb))
);

alter table public.reel_steps enable row level security;

create policy "Teammates read every reel's steps"
  on public.reel_steps for select to authenticated
  using (public.my_role() is not null);

create policy "Teammates save a reel's steps"
  on public.reel_steps for update to authenticated
  using (public.my_role() is not null)
  with check (public.my_role() is not null);

-- A reel has its five steps from the start (start_reel()), and a step stays on its reel.
revoke all on public.reel_steps from anon, authenticated;
grant select on public.reel_steps to authenticated;
grant update (saved, version) on public.reel_steps to authenticated;

-- Starts a reel for a client, as whoever calls it, with each of its five steps, none of them saved
-- yet. Its id. Past row level security, which lets no one add a reel or a step, so a reel always
-- has its five steps: only someone on the team starts one.
create function public.start_reel(client uuid) returns uuid
  language plpgsql security definer set search_path = ''
  as $$
    declare
      started uuid;
    begin
      if public.my_role() is null then
        raise exception 'Only someone on the team starts a reel.' using errcode = '42501';
      end if;
      insert into public.reels (client_id, edited_by) values (client, (select auth.uid()))
      returning id into started;
      insert into public.reel_steps (reel_id, step)
      select started, step from unnest(enum_range(null::public.reel_step)) as step;
      return started;
    end
  $$;

revoke all on function public.start_reel(uuid) from public, anon, authenticated;
grant execute on function public.start_reel(uuid) to authenticated;

-- Whoever saves a step saved it, now. A save made past row level security, as a test sets its
-- world up, keeps the time and the teammate it names.
create function public.mark_reel_step_saved() returns trigger
  language plpgsql set search_path = ''
  as $$
    begin
      if (select auth.uid()) is not null then
        new.saved_at := now();
        new.saved_by := (select auth.uid());
      end if;
      return new;
    end
  $$;

revoke all on function public.mark_reel_step_saved() from public, anon, authenticated;

create trigger mark_reel_step_saved
  before update on public.reel_steps
  for each row execute function public.mark_reel_step_saved();

-- Saving a step edits its reel: the reel was last edited then, by whoever saved it. Past row level security,
-- which lets no one change a reel's row.
create function public.mark_reel_edited() returns trigger
  language plpgsql security definer set search_path = ''
  as $$
    begin
      if new.saved_at is not null then
        update public.reels set edited_at = new.saved_at, edited_by = new.saved_by
        where id = new.reel_id;
      end if;
      return null;
    end
  $$;

revoke all on function public.mark_reel_edited() from public, anon, authenticated;

create trigger mark_reel_edited
  after update on public.reel_steps
  for each row execute function public.mark_reel_edited();

-- The name of the teammate a reel was last edited by, or a step last saved by, read as one of its
-- columns (.select("last_editor_name"), .select("saved_by_name")). Teammates' names are read past
-- their row level security, which shows each teammate only their own row, so it answers only
-- someone on the team. Null once that teammate has left the team.
create function public.last_editor_name(reel public.reels) returns text
  language sql stable security definer set search_path = ''
  as $$
    select t.name from public.teammates t
    where t.user_id = reel.edited_by and public.my_role() is not null
  $$;

revoke all on function public.last_editor_name(public.reels) from public, anon, authenticated;
grant execute on function public.last_editor_name(public.reels) to authenticated;

create function public.saved_by_name(step public.reel_steps) returns text
  language sql stable security definer set search_path = ''
  as $$
    select t.name from public.teammates t
    where t.user_id = step.saved_by and public.my_role() is not null
  $$;

revoke all on function public.saved_by_name(public.reel_steps) from public, anon, authenticated;
grant execute on function public.saved_by_name(public.reel_steps) to authenticated;

-- Everything made for a reel is kept in the reels bucket under the reel's id: <reel id>/<file>.
-- Only the team reaches it, through links the server signs. Each file is listed here before it's
-- kept, and the bucket takes only a listed file, so deleting a reel finds every one of its files to
-- remove: the list goes with the reel, and the server removes what it held.
create table public.reel_files (
  file text primary key,
  reel_id uuid not null references public.reels (id) on delete cascade,
  kept_at timestamptz not null default now(),
  constraint kept_under_its_reel check (
    starts_with(file, reel_id::text || '/') and char_length(file) between 38 and 300
  )
);

create index reel_files_by_reel on public.reel_files (reel_id, file);

alter table public.reel_files enable row level security;

create policy "Teammates read every reel's files"
  on public.reel_files for select to authenticated
  using (public.my_role() is not null);

create policy "Teammates list a file for a reel"
  on public.reel_files for insert to authenticated
  with check (public.my_role() is not null);

revoke all on public.reel_files from anon, authenticated;
grant select on public.reel_files to authenticated;
grant insert (file, reel_id) on public.reel_files to authenticated;

insert into storage.buckets (id, name, public)
values ('reels', 'reels', false);

create policy "Teammates read reels' files"
  on storage.objects for select to authenticated
  using (bucket_id = 'reels' and public.my_role() is not null);

create policy "Teammates keep a reel's listed files"
  on storage.objects for insert to authenticated
  with check (
    bucket_id = 'reels'
    and public.my_role() is not null
    and name in (select f.file from public.reel_files f)
  );

create policy "Teammates remove reels' files"
  on storage.objects for delete to authenticated
  using (bucket_id = 'reels' and public.my_role() is not null);
