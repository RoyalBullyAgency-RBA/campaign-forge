-- Any of a client's business facts can be marked Not sure, with a note on what's in doubt and the
-- source it came from. The Dashboard lists them under Facts to check, and the Clients list counts
-- them. They're saved with the facts, over the version read, by anyone on the team.

-- Whether these are marks on a client's business facts: one per fact at most, each with a note and
-- a source as text, which may be blank but never long.
create function public.are_doubts(doubts jsonb) returns boolean
  language sql immutable set search_path = ''
  as $$
    select jsonb_typeof(doubts) = 'object' and not exists (
      select 1 from jsonb_each(doubts) as doubt(fact, about)
      where doubt.fact not in ('business_name', 'phone', 'email', 'website', 'address')
        or jsonb_typeof(doubt.about) is distinct from 'object'
        or jsonb_typeof(doubt.about -> 'note') is distinct from 'string'
        or jsonb_typeof(doubt.about -> 'source') is distinct from 'string'
        or doubt.about - 'note' - 'source' <> '{}'::jsonb
        or char_length(doubt.about ->> 'note') > 300
        or char_length(doubt.about ->> 'source') > 300
    )
  $$;

-- The check below calls it as whoever writes the row.
revoke all on function public.are_doubts(jsonb) from public, anon, authenticated;
grant execute on function public.are_doubts(jsonb) to authenticated;

-- The facts marked Not sure, by the column each is held in:
-- { "phone": { "note": "Might be the old office line", "source": "2019 flyer" } }.
-- Only a fact the client has can be in doubt.
alter table public.clients
  add column doubts jsonb not null default '{}'::jsonb
  constraint doubts_are_about_facts_held check (
    public.are_doubts(doubts)
    and (business_name is not null or not doubts ? 'business_name')
    and (phone is not null or not doubts ? 'phone')
    and (email is not null or not doubts ? 'email')
    and (website is not null or not doubts ? 'website')
    and (address is not null or not doubts ? 'address')
  );

grant update (doubts) on public.clients to authenticated;
