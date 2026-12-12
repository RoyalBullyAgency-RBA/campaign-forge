-- A reel the first Owner started for the first client, with its words saved and its cover still to
-- do. Starting it gave it its five steps, none saved; saving its words saved the first.
insert into public.reels (id, client_id, added_at, edited_at, edited_by)
values (
  '00000000-0000-4000-8000-000000000501',
  '00000000-0000-4000-8000-000000000201',
  '2026-12-13 12:00:00+00',
  '2026-12-13 12:00:00+00',
  '00000000-0000-4000-8000-000000000001'
);

insert into public.reel_steps (reel_id, step, saved, version, saved_at, saved_by)
values
  (
    '00000000-0000-4000-8000-000000000501',
    'words',
    '{"title": "Why gutters overflow", "hook": "Your gutters are not the problem.", "caption": "Most overflowing gutters are clogged downspouts. We clear both."}',
    2,
    '2026-12-13 12:05:00+00',
    '00000000-0000-4000-8000-000000000001'
  ),
  ('00000000-0000-4000-8000-000000000501', 'cover', '{}', 1, null, null),
  ('00000000-0000-4000-8000-000000000501', 'video', '{}', 1, null, null),
  ('00000000-0000-4000-8000-000000000501', 'overlay', '{}', 1, null, null),
  ('00000000-0000-4000-8000-000000000501', 'finish', '{}', 1, null, null);

-- One file kept for it, as a later step keeps what it makes.
insert into public.reel_files (file, reel_id, kept_at)
values (
  '00000000-0000-4000-8000-000000000501/00000000-0000-4000-8000-000000000502',
  '00000000-0000-4000-8000-000000000501',
  '2026-12-13 12:05:00+00'
);
