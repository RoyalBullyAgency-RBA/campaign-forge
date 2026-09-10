-- Clean up duplicate campaign_asset_images: keep only the best record per (campaign_asset_id, variation_index)
-- Priority: completed > generating > queued > failed, then latest created_at

DELETE FROM public.campaign_asset_images
WHERE id NOT IN (
  SELECT DISTINCT ON (campaign_asset_id, variation_index) id
  FROM public.campaign_asset_images
  ORDER BY campaign_asset_id, variation_index,
    CASE status
      WHEN 'completed' THEN 0
      WHEN 'generating' THEN 1
      WHEN 'queued' THEN 2
      WHEN 'failed' THEN 3
      ELSE 4
    END,
    created_at DESC
);

-- Add unique constraint to prevent future duplicates
ALTER TABLE public.campaign_asset_images
ADD CONSTRAINT unique_asset_variation UNIQUE (campaign_asset_id, variation_index);