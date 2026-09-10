REVOKE ALL ON public.ai_chat_conversations FROM anon;
REVOKE ALL ON public.ai_chat_messages FROM anon;
REVOKE ALL ON public.ai_chat_attachments FROM anon;
REVOKE ALL ON public.ai_chat_message_images FROM anon;
REVOKE ALL ON public.standalone_assets FROM anon;
REVOKE ALL ON public.standalone_asset_images FROM anon;
REVOKE ALL ON public.standalone_asset_versions FROM anon;

REVOKE UPDATE, DELETE ON public.standalone_asset_versions FROM authenticated;