-- Who is on the team. An account with no row here can sign in but sees only that it isn't on the
-- team. The first Owner's row is made outside the app; invites add the rest.
create type public.team_role as enum ('owner', 'admin', 'member');

create table public.teammates (
  user_id uuid primary key references auth.users (id) on delete cascade,
  name text not null check (char_length(btrim(name)) between 1 and 80),
  role public.team_role not null,
  version integer not null default 1,
  joined_at timestamptz not null default now()
);

alter table public.teammates enable row level security;

-- The app reads a teammate's own row, to know they're on the team and how they appear.
create policy "A teammate reads their own row"
  on public.teammates for select to authenticated
  using (user_id = (select auth.uid()));

-- A teammate changes their own name in Account. The column grants below keep it to the name.
create policy "A teammate changes their own row"
  on public.teammates for update to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));

revoke all on public.teammates from anon, authenticated;
grant select on public.teammates to authenticated;
grant update (name, version) on public.teammates to authenticated;
