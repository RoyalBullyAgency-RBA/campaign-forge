DROP TRIGGER IF EXISTS guard_ai_chat_conversations ON public.ai_chat_conversations;
DROP TRIGGER IF EXISTS guard_ai_chat_messages ON public.ai_chat_messages;
DROP TRIGGER IF EXISTS guard_ai_chat_attachments ON public.ai_chat_attachments;
DROP TRIGGER IF EXISTS guard_ai_chat_message_images ON public.ai_chat_message_images;
DROP TRIGGER IF EXISTS guard_standalone_assets ON public.standalone_assets;
DROP TRIGGER IF EXISTS guard_standalone_asset_images ON public.standalone_asset_images;
DROP FUNCTION IF EXISTS public.ai_chat_guard_reparent();

CREATE OR REPLACE FUNCTION public.guard_ai_chat_conversation_owner()
RETURNS trigger LANGUAGE plpgsql SET search_path = public AS $$
BEGIN
  IF NEW.user_id IS DISTINCT FROM OLD.user_id THEN
    RAISE EXCEPTION 'Changing user_id is not permitted' USING ERRCODE = '42501';
  END IF;
  RETURN NEW;
END; $$;

CREATE OR REPLACE FUNCTION public.guard_ai_chat_message_parent()
RETURNS trigger LANGUAGE plpgsql SET search_path = public AS $$
BEGIN
  IF NEW.conversation_id IS DISTINCT FROM OLD.conversation_id THEN
    RAISE EXCEPTION 'Changing conversation_id is not permitted' USING ERRCODE = '42501';
  END IF;
  RETURN NEW;
END; $$;

CREATE OR REPLACE FUNCTION public.guard_ai_chat_attachment_parent()
RETURNS trigger LANGUAGE plpgsql SET search_path = public AS $$
BEGIN
  IF NEW.conversation_id IS DISTINCT FROM OLD.conversation_id
     OR NEW.uploaded_by IS DISTINCT FROM OLD.uploaded_by THEN
    RAISE EXCEPTION 'Changing attachment ownership is not permitted' USING ERRCODE = '42501';
  END IF;
  RETURN NEW;
END; $$;

CREATE OR REPLACE FUNCTION public.guard_ai_chat_message_image_parent()
RETURNS trigger LANGUAGE plpgsql SET search_path = public AS $$
BEGIN
  IF NEW.message_id IS DISTINCT FROM OLD.message_id THEN
    RAISE EXCEPTION 'Changing message_id is not permitted' USING ERRCODE = '42501';
  END IF;
  RETURN NEW;
END; $$;

CREATE OR REPLACE FUNCTION public.guard_standalone_asset_owner()
RETURNS trigger LANGUAGE plpgsql SET search_path = public AS $$
BEGIN
  IF NEW.user_id IS DISTINCT FROM OLD.user_id
     OR NEW.source_message_id IS DISTINCT FROM OLD.source_message_id
     OR NEW.source_conversation_id IS DISTINCT FROM OLD.source_conversation_id THEN
    RAISE EXCEPTION 'Changing standalone asset ownership or source is not permitted' USING ERRCODE = '42501';
  END IF;
  RETURN NEW;
END; $$;

CREATE OR REPLACE FUNCTION public.guard_standalone_asset_image_parent()
RETURNS trigger LANGUAGE plpgsql SET search_path = public AS $$
BEGIN
  IF NEW.standalone_asset_id IS DISTINCT FROM OLD.standalone_asset_id THEN
    RAISE EXCEPTION 'Changing standalone_asset_id is not permitted' USING ERRCODE = '42501';
  END IF;
  RETURN NEW;
END; $$;

CREATE TRIGGER guard_ai_chat_conversations BEFORE UPDATE ON public.ai_chat_conversations
  FOR EACH ROW EXECUTE FUNCTION public.guard_ai_chat_conversation_owner();
CREATE TRIGGER guard_ai_chat_messages BEFORE UPDATE ON public.ai_chat_messages
  FOR EACH ROW EXECUTE FUNCTION public.guard_ai_chat_message_parent();
CREATE TRIGGER guard_ai_chat_attachments BEFORE UPDATE ON public.ai_chat_attachments
  FOR EACH ROW EXECUTE FUNCTION public.guard_ai_chat_attachment_parent();
CREATE TRIGGER guard_ai_chat_message_images BEFORE UPDATE ON public.ai_chat_message_images
  FOR EACH ROW EXECUTE FUNCTION public.guard_ai_chat_message_image_parent();
CREATE TRIGGER guard_standalone_assets BEFORE UPDATE ON public.standalone_assets
  FOR EACH ROW EXECUTE FUNCTION public.guard_standalone_asset_owner();
CREATE TRIGGER guard_standalone_asset_images BEFORE UPDATE ON public.standalone_asset_images
  FOR EACH ROW EXECUTE FUNCTION public.guard_standalone_asset_image_parent();