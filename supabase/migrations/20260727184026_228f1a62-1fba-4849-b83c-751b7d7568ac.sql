-- Image job rows are server-owned: clients may read and delete, never write status.
DROP POLICY IF EXISTS "own message images insert" ON public.ai_chat_message_images;
DROP POLICY IF EXISTS "own message images update" ON public.ai_chat_message_images;
DROP POLICY IF EXISTS "own standalone asset images insert" ON public.standalone_asset_images;
DROP POLICY IF EXISTS "own standalone asset images update" ON public.standalone_asset_images;

REVOKE INSERT, UPDATE ON public.ai_chat_message_images FROM authenticated;
REVOKE INSERT, UPDATE ON public.standalone_asset_images FROM authenticated;
GRANT SELECT, DELETE ON public.ai_chat_message_images TO authenticated;
GRANT SELECT, DELETE ON public.standalone_asset_images TO authenticated;
GRANT ALL ON public.ai_chat_message_images TO service_role;
GRANT ALL ON public.standalone_asset_images TO service_role;

-- Extraction results on chat attachments are written by the extractor (service role) only.
DROP POLICY IF EXISTS "own attachments update" ON public.ai_chat_attachments;
REVOKE UPDATE ON public.ai_chat_attachments FROM authenticated;
GRANT SELECT, INSERT, DELETE ON public.ai_chat_attachments TO authenticated;
GRANT ALL ON public.ai_chat_attachments TO service_role;