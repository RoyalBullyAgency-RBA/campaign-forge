-- Idempotency support for standalone AI chat turns
ALTER TABLE public.ai_chat_messages
  ADD COLUMN IF NOT EXISTS client_request_id text;

CREATE UNIQUE INDEX IF NOT EXISTS ai_chat_messages_client_request_unique
  ON public.ai_chat_messages (conversation_id, client_request_id)
  WHERE client_request_id IS NOT NULL;

-- The reparenting guard must also protect the idempotency key.
CREATE OR REPLACE FUNCTION public.guard_ai_chat_message_parent()
RETURNS trigger
LANGUAGE plpgsql
SET search_path TO 'public'
AS $$
BEGIN
  IF NEW.conversation_id IS DISTINCT FROM OLD.conversation_id THEN
    RAISE EXCEPTION 'Changing conversation_id is not permitted' USING ERRCODE = '42501';
  END IF;
  IF NEW.client_request_id IS DISTINCT FROM OLD.client_request_id
     AND OLD.client_request_id IS NOT NULL THEN
    RAISE EXCEPTION 'Changing client_request_id is not permitted' USING ERRCODE = '42501';
  END IF;
  RETURN NEW;
END;
$$;