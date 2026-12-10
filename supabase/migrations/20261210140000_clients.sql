-- The agency's clients. Anyone on the team adds one, by its name alone, and every teammate sees
-- every client. A client is ready for content once it has its name as content writes it and a
-- phone number; the rest of its business facts are optional.
create table public.clients (
  id uuid primary key default gen_random_uuid(),
  -- What the team calls the client inside the app.
  name text not null check (char_length(btrim(name)) between 1 and 80),
  -- The business's facts, exactly as content should write them. Null until someone adds them.
  business_name text check (char_length(btrim(business_name)) between 1 and 200),
  phone text check (char_length(btrim(phone)) between 1 and 40),
  email text check (char_length(btrim(email)) between 1 and 200),
  website text check (char_length(btrim(website)) between 1 and 200),
  address text check (char_length(btrim(address)) between 1 and 300),
  version integer not null default 1,
  added_at timestamptz not null default now(),
  edited_at timestamptz not null default now(),
  -- Who last changed it: whoever added it, until someone edits it.
  edited_by uuid default auth.uid() references auth.users (id) on delete set null
);

alter table public.clients enable row level security;

-- Every page that lists or opens a client reads it, and adding one reads back its id.
create policy "Teammates read every client"
  on public.clients for select to authenticated
  using (public.my_role() is not null);

create policy "Teammates add clients, as themselves"
  on public.clients for insert to authenticated
  with check (public.my_role() is not null and edited_by = (select auth.uid()));

revoke all on public.clients from anon, authenticated;
grant select on public.clients to authenticated;
grant insert (name) on public.clients to authenticated;

-- The name of the teammate who last edited a client, read as one of its columns
-- (.select("edited_by_name")). Teammates' names are read past their row level security, which
-- shows each teammate only their own row, so it answers only someone on the team. Null once that
-- teammate has left the team, and for anyone who isn't on it.
create function public.edited_by_name(client public.clients) returns text
  language sql stable security definer set search_path = ''
  as $$
    select t.name from public.teammates t
    where t.user_id = client.edited_by and public.my_role() is not null
  $$;

revoke all on function public.edited_by_name(public.clients) from public, anon, authenticated;
grant execute on function public.edited_by_name(public.clients) to authenticated;
