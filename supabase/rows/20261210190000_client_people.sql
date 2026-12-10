-- The first client's owner, added on its Profile with one photo and one of ElevenLabs' stock voices.
insert into public.people (
  id, client_id, name, title, voice_id, voice_name, voice_kind, photos, version, added_at
)
values (
  '00000000-0000-4000-8000-000000000301',
  '00000000-0000-4000-8000-000000000201',
  'Dale Whitaker',
  'Owner',
  'cjVigY5qzO86Huf0OWal',
  'Eric - Smooth, Trustworthy',
  'default',
  '[{"file": "00000000-0000-4000-8000-000000000201/00000000-0000-4000-8000-000000000302", "name": "dale-front.jpg"}]',
  1,
  '2026-12-10 19:00:00+00'
);
