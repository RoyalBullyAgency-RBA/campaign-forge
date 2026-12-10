-- Owners and Admins run the team: they make invite links with a role and revoke them, change a
-- teammate's role and remove a teammate. Only an Owner makes, changes or removes an Owner, and
-- nobody changes their own role or removes themselves, so the team always keeps an Owner. A new
-- teammate joins by opening a link while signed in to their account.

-- The role of the person asking, or null when they aren't on the team. It reads the team past its
-- row level security, so the team's own policies can ask it.
create function public.my_role() returns public.team_role
  language sql stable security definer set search_path = ''
  as $$ select t.role from public.teammates t where t.user_id = (select auth.uid()) $$;

-- Whether the person asking may make, change or remove a teammate or a link with this role.
create function public.may_manage(target public.team_role) returns boolean
  language sql stable set search_path = ''
  as $$
    select coalesce(
      public.my_role() = 'owner' or (public.my_role() = 'admin' and target <> 'owner'),
      false
    )
  $$;

-- An invite link: anyone who opens it while signed in joins with its role, until it's revoked.
-- Revoking deletes it, so a revoked link and a mistyped one are the same: no row.
create table public.invites (
  id uuid primary key default gen_random_uuid(),
  token text not null unique
    default translate(encode(extensions.gen_random_bytes(18), 'base64'), '+/', '-_'),
  role public.team_role not null,
  made_by uuid default auth.uid() references auth.users (id) on delete set null,
  made_at timestamptz not null default now()
);

alter table public.invites enable row level security;

-- Team lists the links. An Admin doesn't see an Owner's link, which would make an Owner.
create policy "Owners and admins read the links they may make"
  on public.invites for select to authenticated
  using (public.may_manage(role));

create policy "Owners and admins make links, an Admin none for an Owner"
  on public.invites for insert to authenticated
  with check (public.may_manage(role) and made_by = (select auth.uid()));

create policy "Owners and admins revoke the links they may make"
  on public.invites for delete to authenticated
  using (public.may_manage(role));

revoke all on public.invites from anon, authenticated;
grant select, delete on public.invites to authenticated;
grant insert (role) on public.invites to authenticated;

-- Everyone on the team with their email, for Team. Emails live with the accounts, which nobody
-- reads but the auth server, so this reads them for Owners and Admins only.
create function public.team()
  returns table (
    user_id uuid,
    name text,
    email text,
    role public.team_role,
    version integer,
    joined_at timestamptz
  )
  language plpgsql stable security definer set search_path = ''
  as $$
  begin
    if public.my_role() is null or public.my_role() = 'member' then
      raise exception 'Only an owner or admin sees the team.' using errcode = '42501';
    end if;
    return query
      select t.user_id, t.name, u.email::text, t.role, t.version, t.joined_at
      from public.teammates t
      join auth.users u on u.id = t.user_id;
  end
  $$;

-- Changes another teammate's role, once for the version the page read: false when someone else
-- changed them first, or they're no longer on the team.
create function public.set_role(teammate uuid, new_role public.team_role, read_version integer)
  returns boolean
  language plpgsql security definer set search_path = ''
  as $$
  declare
    was public.team_role;
  begin
    if public.my_role() is null or public.my_role() = 'member' then
      raise exception 'Only an owner or admin changes a role.' using errcode = '42501';
    end if;
    if teammate = (select auth.uid()) then
      raise exception 'Nobody changes their own role.' using errcode = '42501';
    end if;
    select t.role into was from public.teammates t where t.user_id = teammate for update;
    if not found then
      return false;
    end if;
    if not (public.may_manage(was) and public.may_manage(new_role)) then
      raise exception 'Only an owner makes or changes an owner.' using errcode = '42501';
    end if;
    update public.teammates t
      set role = new_role, version = t.version + 1
      where t.user_id = teammate and t.version = read_version;
    return found;
  end
  $$;

-- Takes another teammate off the team: they can still sign in, and see only that they aren't on
-- it. False when they'd already gone.
create function public.remove_teammate(teammate uuid) returns boolean
  language plpgsql security definer set search_path = ''
  as $$
  declare
    was public.team_role;
  begin
    if public.my_role() is null or public.my_role() = 'member' then
      raise exception 'Only an owner or admin removes a teammate.' using errcode = '42501';
    end if;
    if teammate = (select auth.uid()) then
      raise exception 'Nobody removes themselves.' using errcode = '42501';
    end if;
    select t.role into was from public.teammates t where t.user_id = teammate for update;
    if not found then
      return false;
    end if;
    if not public.may_manage(was) then
      raise exception 'Only an owner removes an owner.' using errcode = '42501';
    end if;
    delete from public.teammates t where t.user_id = teammate;
    return true;
  end
  $$;

-- The role a link gives, or null when there's no such link: it was revoked, or it's mistyped.
-- Anyone may ask, signed in or not: the link is the secret.
create function public.invite_role(link text) returns public.team_role
  language sql stable security definer set search_path = ''
  as $$ select i.role from public.invites i where i.token = link $$;

-- Puts the person asking on the team with the link's role, under this name. Answers with their
-- role on the team, which stays as it was for someone already on it, or null when there's no such
-- link.
create function public.join_team(link text, name text) returns public.team_role
  language plpgsql security definer set search_path = ''
  as $$
  declare
    given public.team_role;
  begin
    if (select auth.uid()) is null then
      raise exception 'Sign in to join the team.' using errcode = '42501';
    end if;
    select i.role into given from public.invites i where i.token = link;
    if not found then
      return null;
    end if;
    insert into public.teammates (user_id, name, role)
      values ((select auth.uid()), btrim(join_team.name), given)
      on conflict (user_id) do nothing;
    return public.my_role();
  end
  $$;

revoke all on function public.my_role() from public, anon, authenticated;
revoke all on function public.may_manage(public.team_role) from public, anon, authenticated;
revoke all on function public.team() from public, anon, authenticated;
revoke all on function public.set_role(uuid, public.team_role, integer) from public, anon, authenticated;
revoke all on function public.remove_teammate(uuid) from public, anon, authenticated;
revoke all on function public.invite_role(text) from public, anon, authenticated;
revoke all on function public.join_team(text, text) from public, anon, authenticated;

grant execute on function public.my_role() to authenticated;
grant execute on function public.may_manage(public.team_role) to authenticated;
grant execute on function public.team() to authenticated;
grant execute on function public.set_role(uuid, public.team_role, integer) to authenticated;
grant execute on function public.remove_teammate(uuid) to authenticated;
grant execute on function public.invite_role(text) to anon, authenticated;
grant execute on function public.join_team(text, text) to authenticated;
