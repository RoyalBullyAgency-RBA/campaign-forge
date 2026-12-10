-- The first client's company truck, added on its Profile with one photo.
insert into public.reference_objects (id, client_id, name, photos, version, added_at)
values (
  '00000000-0000-4000-8000-000000000401',
  '00000000-0000-4000-8000-000000000201',
  'Company truck',
  '[{"file": "00000000-0000-4000-8000-000000000201/00000000-0000-4000-8000-000000000402", "name": "truck-front.jpg"}]',
  1,
  '2026-12-10 22:00:00+00'
);
