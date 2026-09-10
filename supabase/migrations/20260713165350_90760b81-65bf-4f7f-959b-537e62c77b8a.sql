-- Phase 5: prepared-media table + storage RLS for social-publishing-media bucket.
-- The bucket holds server-generated JPEG derivatives used only during publish.
-- No authenticated/anon access is granted; only the service role reads/writes,
-- and Meta fetches the fresh signed URL we mint at publish time.

CREATE TABLE public.social_post_prepared_media (
  id UUID NOT NULL DEFAULT gen_random_uuid() PRIMARY KEY,
  social_post_id UUID NOT NULL REFERENCES public.social_posts(id) ON DELETE CASCADE,
  source_image_id UUID NOT NULL REFERENCES public.campaign_asset_images(id) ON DELETE CASCADE,
  source_hash TEXT NOT NULL,
  bucket TEXT NOT NULL,
  path TEXT NOT NULL,
  mime_type TEXT NOT NULL,
  width INTEGER NOT NULL,
  height INTEGER NOT NULL,
  byte_size INTEGER NOT NULL,
  ai_generated BOOLEAN NOT NULL DEFAULT true,
  prepared_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  retention_until TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (social_post_id, source_hash)
);

CREATE INDEX ix_prepared_media_post ON public.social_post_prepared_media(social_post_id);

-- Service role only. No client-facing access.
GRANT ALL ON public.social_post_prepared_media TO service_role;
ALTER TABLE public.social_post_prepared_media ENABLE ROW LEVEL SECURITY;

-- Deliberately no CREATE POLICY: default deny for anon/authenticated. Reads
-- happen only via service role in the social-publish-target edge function.

CREATE TRIGGER trg_prepared_media_updated_at
BEFORE UPDATE ON public.social_post_prepared_media
FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();

-- storage.objects policies: block all authenticated/anon paths into the
-- social-publishing-media bucket. Service role always bypasses RLS.
CREATE POLICY "block anon on social-publishing-media"
ON storage.objects FOR ALL TO anon
USING (bucket_id <> 'social-publishing-media')
WITH CHECK (bucket_id <> 'social-publishing-media');

CREATE POLICY "block authenticated on social-publishing-media"
ON storage.objects FOR ALL TO authenticated
USING (bucket_id <> 'social-publishing-media')
WITH CHECK (bucket_id <> 'social-publishing-media');