-- The first client's reel was saved once with its generated picture, before its upload went in:
-- that picture is in its cover's History, tagged Generated · saved, beside the upload it was saved
-- with last.
insert into public.reel_cover_saves (reel_id, picture, crop, saved_at)
values (
  '00000000-0000-4000-8000-000000000501',
  '{"from": "generated", "file": "00000000-0000-4000-8000-000000000501/00000000-0000-4000-8000-000000000503"}',
  '{"x": 50, "y": 50, "zoom": 1}',
  '2026-12-13 12:25:00+00'
);
