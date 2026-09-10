-- Prepare custom_assets for structured chat-generated content
ALTER TABLE public.custom_assets
  ADD COLUMN IF NOT EXISTS structured_content JSONB,
  ADD COLUMN IF NOT EXISTS custom_type_label TEXT,
  ADD COLUMN IF NOT EXISTS source TEXT NOT NULL DEFAULT 'chat_manual',
  ADD COLUMN IF NOT EXISTS images_status TEXT NOT NULL DEFAULT 'none';

CREATE INDEX IF NOT EXISTS idx_custom_assets_campaign_id
  ON public.custom_assets (campaign_id);

CREATE INDEX IF NOT EXISTS idx_custom_assets_user_id
  ON public.custom_assets (user_id);