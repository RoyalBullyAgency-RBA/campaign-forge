-- How a person's name is said. Hear it reads their name in their voice, with the client's voice
-- model; when it's said wrong, a teammate types the whole name the way it sounds ("mar-ee-SOLE
-- VAY-guh", capitals for the loud part), and that respelling is what the voice reads in place of
-- the name from then on. None means the name is read as written.
alter table public.people
  add column say_as text check (char_length(btrim(say_as)) between 1 and 120);

-- A teammate types it when adding a person, changes it on their card, or clears it. Row level
-- security already lets every teammate add and change people.
grant insert (say_as) on public.people to authenticated;
grant update (say_as) on public.people to authenticated;
