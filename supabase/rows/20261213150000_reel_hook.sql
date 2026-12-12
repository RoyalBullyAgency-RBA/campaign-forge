-- Lettering generated for the first client's reel's hook from its saved words, with the upload in
-- its cover sent so its colours fit, kept under the reel as its listed file, and the reel's cover
-- saved again with it on, moved down a little and made wider.
insert into public.reel_files (file, reel_id, kept_at)
values (
  '00000000-0000-4000-8000-000000000501/00000000-0000-4000-8000-000000000504',
  '00000000-0000-4000-8000-000000000501',
  '2026-12-13 12:30:00+00'
);

insert into public.reel_hooks (
  file, reel_id, source, words, look, picture, generation, cost_dollars, made_at, made_by
)
values (
  '00000000-0000-4000-8000-000000000501/00000000-0000-4000-8000-000000000504',
  '00000000-0000-4000-8000-000000000501',
  'generated',
  'Your gutters are not the problem.',
  'Big bold white letters, the key word in yellow',
  '{"from": "upload", "file": "00000000-0000-4000-8000-000000000501/00000000-0000-4000-8000-000000000502"}',
  '2b6c1f0e-5d3a-4c7e-9f21-8a4d6e0b7c13',
  0.0530,
  '2026-12-13 12:30:00+00',
  '00000000-0000-4000-8000-000000000001'
);

update public.reel_steps
set
  saved = '{"picture": {"from": "upload", "file": "00000000-0000-4000-8000-000000000501/00000000-0000-4000-8000-000000000502"}, "crop": {"x": 50, "y": 40, "zoom": 1.2}, "hook": {"on": true, "source": "generate", "look": "Big bold white letters, the key word in yellow", "generated": "00000000-0000-4000-8000-000000000501/00000000-0000-4000-8000-000000000504", "uploaded": null, "x": 50, "y": 34, "size": 80}}',
  version = 3,
  saved_at = '2026-12-13 12:35:00+00',
  saved_by = '00000000-0000-4000-8000-000000000001'
where reel_id = '00000000-0000-4000-8000-000000000501' and step = 'cover';
