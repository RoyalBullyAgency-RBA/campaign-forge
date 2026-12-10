-- A client's Settings: its name, the voice model every voice-over and Hear it for it uses, and
-- deleting it. Only Owners and Admins change them; a Member still sees every client and fills in
-- its business facts on its Profile.

-- The ElevenLabs models a client's voice can use. Each reads how a name is said.
create type public.voice_model as enum ('eleven_v4', 'eleven_v4_turbo', 'eleven_v3');

alter table public.clients
  add column voice_model public.voice_model not null default 'eleven_v4';

-- Renaming and picking the voice model are saves over the version read, like the business facts.
grant update (name, voice_model) on public.clients to authenticated;

-- Whether the person asking may change a client's Settings.
create function public.runs_clients() returns boolean
  language sql stable set search_path = ''
  as $$ select coalesce(public.my_role() in ('owner', 'admin'), false) $$;

revoke all on function public.runs_clients() from public, anon, authenticated;
grant execute on function public.runs_clients() to authenticated;

-- Row level security lets every teammate update a client, for its business facts. Its name and
-- voice model are Settings, which a Member doesn't change, however they ask. A change made past
-- row level security, as a test sets its world up, changes what it names.
create function public.guard_client_settings() returns trigger
  language plpgsql set search_path = ''
  as $$
    begin
      if (select auth.uid()) is not null
        and (new.name is distinct from old.name or new.voice_model is distinct from old.voice_model)
        and not public.runs_clients() then
        raise exception 'Only an owner or admin changes a client''s settings.' using errcode = '42501';
      end if;
      return new;
    end
  $$;

revoke all on function public.guard_client_settings() from public, anon, authenticated;

create trigger guard_client_settings
  before update on public.clients
  for each row execute function public.guard_client_settings();

-- Deleting a client removes it for the whole team, with everything it holds: every table that
-- holds a client's things references it with on delete cascade.
create policy "Owners and admins delete clients"
  on public.clients for delete to authenticated
  using (public.runs_clients());

grant delete on public.clients to authenticated;
