REVOKE ALL ON FUNCTION public.owns_ai_chat_conversation(uuid, uuid) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.owns_ai_chat_conversation(uuid, uuid) FROM anon;
GRANT EXECUTE ON FUNCTION public.owns_ai_chat_conversation(uuid, uuid) TO authenticated, service_role;

REVOKE ALL ON FUNCTION public.owns_ai_chat_message(uuid, uuid) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.owns_ai_chat_message(uuid, uuid) FROM anon;
GRANT EXECUTE ON FUNCTION public.owns_ai_chat_message(uuid, uuid) TO authenticated, service_role;

REVOKE ALL ON FUNCTION public.owns_standalone_asset(uuid, uuid) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.owns_standalone_asset(uuid, uuid) FROM anon;
GRANT EXECUTE ON FUNCTION public.owns_standalone_asset(uuid, uuid) TO authenticated, service_role;

REVOKE ALL ON FUNCTION public.touch_ai_chat_conversation() FROM PUBLIC;
REVOKE ALL ON FUNCTION public.touch_ai_chat_conversation() FROM anon;