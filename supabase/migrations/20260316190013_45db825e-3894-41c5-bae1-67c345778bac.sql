CREATE TABLE public.campaign_asset_images (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  campaign_asset_id uuid NOT NULL REFERENCES public.campaign_assets(id) ON DELETE CASCADE,
  campaign_id uuid NOT NULL REFERENCES public.campaigns(id) ON DELETE CASCADE,
  variation_index integer NOT NULL DEFAULT 0,
  prompt text,
  file_path text,
  public_url text,
  status text NOT NULL DEFAULT 'queued',
  error_message text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.campaign_asset_images ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Users can view own asset images"
  ON public.campaign_asset_images FOR SELECT
  USING (EXISTS (
    SELECT 1 FROM campaigns c WHERE c.id = campaign_asset_images.campaign_id AND c.user_id = auth.uid()
  ));

CREATE POLICY "Admins can view all asset images"
  ON public.campaign_asset_images FOR SELECT
  USING (is_admin(auth.uid()));

CREATE POLICY "Users can insert own asset images"
  ON public.campaign_asset_images FOR INSERT
  WITH CHECK (EXISTS (
    SELECT 1 FROM campaigns c WHERE c.id = campaign_asset_images.campaign_id AND c.user_id = auth.uid()
  ));

CREATE POLICY "Users can update own asset images"
  ON public.campaign_asset_images FOR UPDATE
  USING (EXISTS (
    SELECT 1 FROM campaigns c WHERE c.id = campaign_asset_images.campaign_id AND c.user_id = auth.uid()
  ));

CREATE POLICY "Users can delete own asset images"
  ON public.campaign_asset_images FOR DELETE
  USING (EXISTS (
    SELECT 1 FROM campaigns c WHERE c.id = campaign_asset_images.campaign_id AND c.user_id = auth.uid()
  ));

CREATE TRIGGER update_campaign_asset_images_updated_at
  BEFORE UPDATE ON public.campaign_asset_images
  FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();