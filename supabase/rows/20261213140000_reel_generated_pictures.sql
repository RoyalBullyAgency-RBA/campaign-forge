-- A picture generated for the first client's reel from a prompt that mentions no one, kept under
-- the reel as its listed file, as the Cover step's Generate keeps one.
insert into public.reel_files (file, reel_id, kept_at)
values (
  '00000000-0000-4000-8000-000000000501/00000000-0000-4000-8000-000000000503',
  '00000000-0000-4000-8000-000000000501',
  '2026-12-13 12:20:00+00'
);

insert into public.reel_pictures (
  file, reel_id, prompt, model, reference_photos, generation, cost_dollars, made_at, made_by
)
values (
  '00000000-0000-4000-8000-000000000501/00000000-0000-4000-8000-000000000503',
  '00000000-0000-4000-8000-000000000501',
  '[{"text": "A clogged downspout on a white house after rain, close up."}]',
  'nano-banana-pro',
  '[]',
  '1f1ef3f8-407a-6e30-8acb-5a948176c38a',
  0.2093,
  '2026-12-13 12:20:00+00',
  '00000000-0000-4000-8000-000000000001'
);
