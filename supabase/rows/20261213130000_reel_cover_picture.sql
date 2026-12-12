-- An image uploaded for the first client's reel, kept under the reel as its listed file, and the
-- reel's cover saved with it, zoomed in a little and moved up.
insert into public.reel_uploads (file, reel_id, name, uploaded_at)
values (
  '00000000-0000-4000-8000-000000000501/00000000-0000-4000-8000-000000000502',
  '00000000-0000-4000-8000-000000000501',
  'gutter-close-up.png',
  '2026-12-13 12:05:00+00'
);

update public.reel_steps
set
  saved = '{"picture": {"from": "upload", "file": "00000000-0000-4000-8000-000000000501/00000000-0000-4000-8000-000000000502"}, "crop": {"x": 50, "y": 40, "zoom": 1.2}}',
  version = 2,
  saved_at = '2026-12-13 12:10:00+00',
  saved_by = '00000000-0000-4000-8000-000000000001'
where reel_id = '00000000-0000-4000-8000-000000000501' and step = 'cover';
