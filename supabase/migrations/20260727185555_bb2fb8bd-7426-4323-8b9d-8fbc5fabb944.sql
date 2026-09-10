-- One saved Standalone Asset per source Chat Output (defense in depth for the RPC).
CREATE UNIQUE INDEX IF NOT EXISTS standalone_assets_source_message_unique
  ON public.standalone_assets (source_message_id)
  WHERE source_message_id IS NOT NULL;

-- Images that complete AFTER the output was saved get attached to the saved
-- asset exactly once (unique (standalone_asset_id, variation_index) + DO NOTHING).
CREATE OR REPLACE FUNCTION public.sync_saved_asset_image()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_asset_id uuid;
BEGIN
  IF NEW.status <> 'completed' OR NEW.file_path IS NULL THEN
    RETURN NEW;
  END IF;

  SELECT id INTO v_asset_id
    FROM public.standalone_assets
   WHERE source_message_id = NEW.message_id;

  IF v_asset_id IS NULL THEN
    RETURN NEW;
  END IF;

  INSERT INTO public.standalone_asset_images (
    standalone_asset_id, variation_index, prompt, file_path,
    status, width, height, mime_type
  ) VALUES (
    v_asset_id, NEW.variation_index, NEW.prompt, NEW.file_path,
    'completed', NEW.width, NEW.height, NEW.mime_type
  )
  ON CONFLICT (standalone_asset_id, variation_index) DO NOTHING;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS sync_saved_asset_image_trg ON public.ai_chat_message_images;
CREATE TRIGGER sync_saved_asset_image_trg
AFTER INSERT OR UPDATE OF status, file_path ON public.ai_chat_message_images
FOR EACH ROW EXECUTE FUNCTION public.sync_saved_asset_image();