
-- ───────────────────────────────────────────────
-- brand_kits table
-- ───────────────────────────────────────────────
CREATE TABLE public.brand_kits (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  name text NOT NULL,
  is_default boolean NOT NULL DEFAULT false,
  logo_path text NULL,
  colors jsonb NOT NULL DEFAULT '[]'::jsonb,
  fonts jsonb NOT NULL DEFAULT '{}'::jsonb,
  voice_tone text NULL,
  banned_words jsonb NOT NULL DEFAULT '[]'::jsonb,
  tagline text NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

GRANT SELECT, INSERT, UPDATE, DELETE ON public.brand_kits TO authenticated;
GRANT ALL ON public.brand_kits TO service_role;

ALTER TABLE public.brand_kits ENABLE ROW LEVEL SECURITY;

CREATE POLICY "brand_kits_select"
  ON public.brand_kits FOR SELECT
  USING (
    auth.uid() = owner_id
    OR public.is_admin(auth.uid())
    OR public.is_team_owner_or_admin_of_member(auth.uid(), owner_id)
  );

CREATE POLICY "brand_kits_insert"
  ON public.brand_kits FOR INSERT
  WITH CHECK (auth.uid() = owner_id);

CREATE POLICY "brand_kits_update"
  ON public.brand_kits FOR UPDATE
  USING (auth.uid() = owner_id OR public.is_admin(auth.uid()))
  WITH CHECK (auth.uid() = owner_id OR public.is_admin(auth.uid()));

CREATE POLICY "brand_kits_delete"
  ON public.brand_kits FOR DELETE
  USING (auth.uid() = owner_id OR public.is_admin(auth.uid()));

-- updated_at trigger (reuse existing helper)
CREATE TRIGGER trg_brand_kits_updated_at
  BEFORE UPDATE ON public.brand_kits
  FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();

-- Only one default brand kit per owner
CREATE OR REPLACE FUNCTION public.brand_kits_enforce_single_default()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
BEGIN
  IF NEW.is_default IS TRUE THEN
    UPDATE public.brand_kits
       SET is_default = false
     WHERE owner_id = NEW.owner_id
       AND id <> NEW.id
       AND is_default = true;
  END IF;
  RETURN NEW;
END;
$$;

CREATE TRIGGER trg_brand_kits_single_default
  AFTER INSERT OR UPDATE OF is_default ON public.brand_kits
  FOR EACH ROW
  WHEN (NEW.is_default IS TRUE)
  EXECUTE FUNCTION public.brand_kits_enforce_single_default();

CREATE INDEX brand_kits_owner_id_idx ON public.brand_kits(owner_id);

-- ───────────────────────────────────────────────
-- campaigns.brand_kit_id
-- ───────────────────────────────────────────────
ALTER TABLE public.campaigns
  ADD COLUMN brand_kit_id uuid NULL REFERENCES public.brand_kits(id) ON DELETE SET NULL;

CREATE INDEX campaigns_brand_kit_id_idx ON public.campaigns(brand_kit_id);

-- ───────────────────────────────────────────────
-- Storage policies for brand-assets bucket
-- (bucket already created via the storage tool)
-- ───────────────────────────────────────────────
CREATE POLICY "brand_assets_insert_own"
  ON storage.objects FOR INSERT TO authenticated
  WITH CHECK (
    bucket_id = 'brand-assets'
    AND auth.uid()::text = (storage.foldername(name))[1]
  );

CREATE POLICY "brand_assets_update_own"
  ON storage.objects FOR UPDATE TO authenticated
  USING (
    bucket_id = 'brand-assets'
    AND auth.uid()::text = (storage.foldername(name))[1]
  )
  WITH CHECK (
    bucket_id = 'brand-assets'
    AND auth.uid()::text = (storage.foldername(name))[1]
  );

CREATE POLICY "brand_assets_delete_own"
  ON storage.objects FOR DELETE TO authenticated
  USING (
    bucket_id = 'brand-assets'
    AND auth.uid()::text = (storage.foldername(name))[1]
  );

-- Any authenticated user can read brand assets (logos shown to team viewers etc.)
CREATE POLICY "brand_assets_read_authenticated"
  ON storage.objects FOR SELECT TO authenticated
  USING (bucket_id = 'brand-assets');
