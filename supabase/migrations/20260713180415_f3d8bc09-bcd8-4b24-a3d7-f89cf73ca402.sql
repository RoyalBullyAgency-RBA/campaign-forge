-- Fix Phase 0: Emergency hotfix for storage RLS regression.
--
-- The two "block ... on social-publishing-media" policies were written as
-- permissive ALLOW policies (FOR ALL ... USING (bucket_id <> 'social-publishing-media')).
-- In Postgres RLS, permissive policies are combined with OR, so these effectively
-- granted anon and authenticated roles access to every OTHER storage bucket,
-- bypassing per-owner policies on campaign-inputs, campaign-assets, campaign-zips,
-- avatar-files, product-files, team-files, brand-assets, etc.
--
-- The correct default-deny for the service-only social-publishing-media bucket
-- is simply the absence of any anon/authenticated allow policy. The service role
-- always bypasses RLS, so the publish pipeline continues to work.

DROP POLICY IF EXISTS "block anon on social-publishing-media" ON storage.objects;
DROP POLICY IF EXISTS "block authenticated on social-publishing-media" ON storage.objects;
