-- ============================================================
-- Standalone AI Chat + Standalone Assets: database foundation
-- ============================================================

-- ---------- 1. ai_chat_conversations ----------
CREATE TABLE public.ai_chat_conversations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  title text NOT NULL DEFAULT 'New chat',
  selected_avatar_id uuid REFERENCES public.avatars(id) ON DELETE SET NULL,
  selected_product_id uuid REFERENCES public.products(id) ON DELETE SET NULL,
  selected_brand_kit_id uuid REFERENCES public.brand_kits(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

GRANT SELECT, INSERT, UPDATE, DELETE ON public.ai_chat_conversations TO authenticated;
GRANT ALL ON public.ai_chat_conversations TO service_role;
ALTER TABLE public.ai_chat_conversations ENABLE ROW LEVEL SECURITY;

CREATE POLICY "own conversations select" ON public.ai_chat_conversations
  FOR SELECT TO authenticated USING (user_id = auth.uid());
CREATE POLICY "own conversations insert" ON public.ai_chat_conversations
  FOR INSERT TO authenticated WITH CHECK (user_id = auth.uid());
CREATE POLICY "own conversations update" ON public.ai_chat_conversations
  FOR UPDATE TO authenticated USING (user_id = auth.uid()) WITH CHECK (user_id = auth.uid());
CREATE POLICY "own conversations delete" ON public.ai_chat_conversations
  FOR DELETE TO authenticated USING (user_id = auth.uid());

CREATE INDEX idx_ai_chat_conversations_user_updated
  ON public.ai_chat_conversations (user_id, updated_at DESC);

-- ---------- 2. ai_chat_messages ----------
CREATE TABLE public.ai_chat_messages (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  conversation_id uuid NOT NULL REFERENCES public.ai_chat_conversations(id) ON DELETE CASCADE,
  role text NOT NULL CHECK (role IN ('user','assistant','system')),
  message_kind text NOT NULL DEFAULT 'text' CHECK (message_kind IN ('text','asset')),
  content text NOT NULL DEFAULT '',
  asset_type text CHECK (asset_type IN (
    'ad_copy','banner_graphics','blog_post','campaign_brief','metadata',
    'cta_variations','email_copy','image_prompts','landing_page_copy',
    'offer_variations','social_captions','video_script')),
  structured_content jsonb,
  generation_status text NOT NULL DEFAULT 'completed'
    CHECK (generation_status IN ('pending','generating','completed','failed')),
  error_message text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT ai_chat_messages_text_shape CHECK (
    message_kind <> 'text'
    OR (asset_type IS NULL AND structured_content IS NULL)
  ),
  CONSTRAINT ai_chat_messages_asset_shape CHECK (
    message_kind <> 'asset'
    OR generation_status <> 'completed'
    OR (asset_type IS NOT NULL AND structured_content IS NOT NULL
        AND jsonb_typeof(structured_content) = 'object')
  )
);

GRANT SELECT, INSERT, UPDATE, DELETE ON public.ai_chat_messages TO authenticated;
GRANT ALL ON public.ai_chat_messages TO service_role;
ALTER TABLE public.ai_chat_messages ENABLE ROW LEVEL SECURITY;

CREATE OR REPLACE FUNCTION public.owns_ai_chat_conversation(_conversation_id uuid, _uid uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.ai_chat_conversations c
    WHERE c.id = _conversation_id AND c.user_id = _uid
  );
$$;

CREATE POLICY "own messages select" ON public.ai_chat_messages
  FOR SELECT TO authenticated
  USING (public.owns_ai_chat_conversation(conversation_id, auth.uid()));
CREATE POLICY "own messages insert" ON public.ai_chat_messages
  FOR INSERT TO authenticated
  WITH CHECK (public.owns_ai_chat_conversation(conversation_id, auth.uid()));
CREATE POLICY "own messages update" ON public.ai_chat_messages
  FOR UPDATE TO authenticated
  USING (public.owns_ai_chat_conversation(conversation_id, auth.uid()))
  WITH CHECK (public.owns_ai_chat_conversation(conversation_id, auth.uid()));
CREATE POLICY "own messages delete" ON public.ai_chat_messages
  FOR DELETE TO authenticated
  USING (public.owns_ai_chat_conversation(conversation_id, auth.uid()));

CREATE INDEX idx_ai_chat_messages_conv_created
  ON public.ai_chat_messages (conversation_id, created_at);

-- ---------- 3. ai_chat_attachments ----------
CREATE TABLE public.ai_chat_attachments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  conversation_id uuid NOT NULL REFERENCES public.ai_chat_conversations(id) ON DELETE CASCADE,
  uploaded_by uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  file_name text NOT NULL,
  file_path text NOT NULL,
  mime_type text,
  size_bytes bigint NOT NULL DEFAULT 0,
  extracted_text text,
  extraction_status text NOT NULL DEFAULT 'pending'
    CHECK (extraction_status IN ('pending','complete','failed','unsupported')),
  extraction_error text,
  created_at timestamptz NOT NULL DEFAULT now()
);

GRANT SELECT, INSERT, UPDATE, DELETE ON public.ai_chat_attachments TO authenticated;
GRANT ALL ON public.ai_chat_attachments TO service_role;
ALTER TABLE public.ai_chat_attachments ENABLE ROW LEVEL SECURITY;

CREATE POLICY "own attachments select" ON public.ai_chat_attachments
  FOR SELECT TO authenticated
  USING (public.owns_ai_chat_conversation(conversation_id, auth.uid()));
CREATE POLICY "own attachments insert" ON public.ai_chat_attachments
  FOR INSERT TO authenticated
  WITH CHECK (uploaded_by = auth.uid()
              AND public.owns_ai_chat_conversation(conversation_id, auth.uid()));
CREATE POLICY "own attachments update" ON public.ai_chat_attachments
  FOR UPDATE TO authenticated
  USING (public.owns_ai_chat_conversation(conversation_id, auth.uid()))
  WITH CHECK (uploaded_by = auth.uid()
              AND public.owns_ai_chat_conversation(conversation_id, auth.uid()));
CREATE POLICY "own attachments delete" ON public.ai_chat_attachments
  FOR DELETE TO authenticated
  USING (public.owns_ai_chat_conversation(conversation_id, auth.uid()));

CREATE INDEX idx_ai_chat_attachments_conv ON public.ai_chat_attachments (conversation_id, created_at);

-- ---------- 4. ai_chat_message_images ----------
CREATE TABLE public.ai_chat_message_images (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  message_id uuid NOT NULL REFERENCES public.ai_chat_messages(id) ON DELETE CASCADE,
  variation_index integer NOT NULL,
  prompt text NOT NULL,
  file_path text,
  status text NOT NULL DEFAULT 'queued'
    CHECK (status IN ('queued','generating','completed','failed')),
  error_message text,
  width integer,
  height integer,
  mime_type text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT ai_chat_message_images_unique UNIQUE (message_id, variation_index)
);

GRANT SELECT, INSERT, UPDATE, DELETE ON public.ai_chat_message_images TO authenticated;
GRANT ALL ON public.ai_chat_message_images TO service_role;
ALTER TABLE public.ai_chat_message_images ENABLE ROW LEVEL SECURITY;

CREATE OR REPLACE FUNCTION public.owns_ai_chat_message(_message_id uuid, _uid uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.ai_chat_messages m
    JOIN public.ai_chat_conversations c ON c.id = m.conversation_id
    WHERE m.id = _message_id AND c.user_id = _uid
  );
$$;

CREATE POLICY "own message images select" ON public.ai_chat_message_images
  FOR SELECT TO authenticated USING (public.owns_ai_chat_message(message_id, auth.uid()));
CREATE POLICY "own message images insert" ON public.ai_chat_message_images
  FOR INSERT TO authenticated WITH CHECK (public.owns_ai_chat_message(message_id, auth.uid()));
CREATE POLICY "own message images update" ON public.ai_chat_message_images
  FOR UPDATE TO authenticated
  USING (public.owns_ai_chat_message(message_id, auth.uid()))
  WITH CHECK (public.owns_ai_chat_message(message_id, auth.uid()));
CREATE POLICY "own message images delete" ON public.ai_chat_message_images
  FOR DELETE TO authenticated USING (public.owns_ai_chat_message(message_id, auth.uid()));

CREATE INDEX idx_ai_chat_message_images_message ON public.ai_chat_message_images (message_id, variation_index);

-- ---------- 5. standalone_assets ----------
CREATE TABLE public.standalone_assets (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  source_conversation_id uuid REFERENCES public.ai_chat_conversations(id) ON DELETE SET NULL,
  source_message_id uuid REFERENCES public.ai_chat_messages(id) ON DELETE SET NULL,
  asset_type text NOT NULL CHECK (asset_type IN (
    'ad_copy','banner_graphics','blog_post','campaign_brief','metadata',
    'cta_variations','email_copy','image_prompts','landing_page_copy',
    'offer_variations','social_captions','video_script')),
  title text NOT NULL,
  content jsonb NOT NULL,
  text_content text,
  version_number integer NOT NULL DEFAULT 1,
  status text NOT NULL DEFAULT 'completed' CHECK (status IN ('completed','failed')),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

GRANT SELECT, INSERT, UPDATE, DELETE ON public.standalone_assets TO authenticated;
GRANT ALL ON public.standalone_assets TO service_role;
ALTER TABLE public.standalone_assets ENABLE ROW LEVEL SECURITY;

CREATE POLICY "own standalone assets select" ON public.standalone_assets
  FOR SELECT TO authenticated USING (user_id = auth.uid());
CREATE POLICY "own standalone assets insert" ON public.standalone_assets
  FOR INSERT TO authenticated WITH CHECK (user_id = auth.uid());
CREATE POLICY "own standalone assets update" ON public.standalone_assets
  FOR UPDATE TO authenticated USING (user_id = auth.uid()) WITH CHECK (user_id = auth.uid());
CREATE POLICY "own standalone assets delete" ON public.standalone_assets
  FOR DELETE TO authenticated USING (user_id = auth.uid());

CREATE UNIQUE INDEX idx_standalone_assets_source_message
  ON public.standalone_assets (source_message_id) WHERE source_message_id IS NOT NULL;
CREATE INDEX idx_standalone_assets_user_updated
  ON public.standalone_assets (user_id, updated_at DESC);
CREATE INDEX idx_standalone_assets_user_type
  ON public.standalone_assets (user_id, asset_type);

-- ---------- 6. standalone_asset_images ----------
CREATE TABLE public.standalone_asset_images (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  standalone_asset_id uuid NOT NULL REFERENCES public.standalone_assets(id) ON DELETE CASCADE,
  variation_index integer NOT NULL,
  prompt text,
  file_path text,
  status text NOT NULL DEFAULT 'queued'
    CHECK (status IN ('queued','generating','completed','failed')),
  error_message text,
  width integer,
  height integer,
  mime_type text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT standalone_asset_images_unique UNIQUE (standalone_asset_id, variation_index)
);

GRANT SELECT, INSERT, UPDATE, DELETE ON public.standalone_asset_images TO authenticated;
GRANT ALL ON public.standalone_asset_images TO service_role;
ALTER TABLE public.standalone_asset_images ENABLE ROW LEVEL SECURITY;

CREATE OR REPLACE FUNCTION public.owns_standalone_asset(_asset_id uuid, _uid uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.standalone_assets a
    WHERE a.id = _asset_id AND a.user_id = _uid
  );
$$;

CREATE POLICY "own standalone asset images select" ON public.standalone_asset_images
  FOR SELECT TO authenticated USING (public.owns_standalone_asset(standalone_asset_id, auth.uid()));
CREATE POLICY "own standalone asset images insert" ON public.standalone_asset_images
  FOR INSERT TO authenticated WITH CHECK (public.owns_standalone_asset(standalone_asset_id, auth.uid()));
CREATE POLICY "own standalone asset images update" ON public.standalone_asset_images
  FOR UPDATE TO authenticated
  USING (public.owns_standalone_asset(standalone_asset_id, auth.uid()))
  WITH CHECK (public.owns_standalone_asset(standalone_asset_id, auth.uid()));
CREATE POLICY "own standalone asset images delete" ON public.standalone_asset_images
  FOR DELETE TO authenticated USING (public.owns_standalone_asset(standalone_asset_id, auth.uid()));

CREATE INDEX idx_standalone_asset_images_asset
  ON public.standalone_asset_images (standalone_asset_id, variation_index);

-- ---------- 7. standalone_asset_versions ----------
CREATE TABLE public.standalone_asset_versions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  standalone_asset_id uuid NOT NULL REFERENCES public.standalone_assets(id) ON DELETE CASCADE,
  version_number integer NOT NULL,
  content jsonb NOT NULL,
  text_content text,
  created_by uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT standalone_asset_versions_unique UNIQUE (standalone_asset_id, version_number)
);

GRANT SELECT, INSERT ON public.standalone_asset_versions TO authenticated;
GRANT ALL ON public.standalone_asset_versions TO service_role;
ALTER TABLE public.standalone_asset_versions ENABLE ROW LEVEL SECURITY;

CREATE POLICY "own standalone asset versions select" ON public.standalone_asset_versions
  FOR SELECT TO authenticated USING (public.owns_standalone_asset(standalone_asset_id, auth.uid()));
CREATE POLICY "own standalone asset versions insert" ON public.standalone_asset_versions
  FOR INSERT TO authenticated
  WITH CHECK (public.owns_standalone_asset(standalone_asset_id, auth.uid())
              AND (created_by IS NULL OR created_by = auth.uid()));

CREATE INDEX idx_standalone_asset_versions_asset
  ON public.standalone_asset_versions (standalone_asset_id, version_number DESC);

-- ---------- Reparenting guards ----------
CREATE OR REPLACE FUNCTION public.ai_chat_guard_reparent()
RETURNS trigger LANGUAGE plpgsql SET search_path = public AS $$
BEGIN
  IF TG_TABLE_NAME = 'ai_chat_conversations' AND NEW.user_id IS DISTINCT FROM OLD.user_id THEN
    RAISE EXCEPTION 'Changing user_id is not permitted' USING ERRCODE = '42501';
  END IF;
  IF TG_TABLE_NAME = 'ai_chat_messages' AND NEW.conversation_id IS DISTINCT FROM OLD.conversation_id THEN
    RAISE EXCEPTION 'Changing conversation_id is not permitted' USING ERRCODE = '42501';
  END IF;
  IF TG_TABLE_NAME = 'ai_chat_attachments'
     AND (NEW.conversation_id IS DISTINCT FROM OLD.conversation_id
          OR NEW.uploaded_by IS DISTINCT FROM OLD.uploaded_by) THEN
    RAISE EXCEPTION 'Changing attachment ownership is not permitted' USING ERRCODE = '42501';
  END IF;
  IF TG_TABLE_NAME = 'ai_chat_message_images' AND NEW.message_id IS DISTINCT FROM OLD.message_id THEN
    RAISE EXCEPTION 'Changing message_id is not permitted' USING ERRCODE = '42501';
  END IF;
  IF TG_TABLE_NAME = 'standalone_assets'
     AND (NEW.user_id IS DISTINCT FROM OLD.user_id
          OR NEW.source_message_id IS DISTINCT FROM OLD.source_message_id
          OR NEW.source_conversation_id IS DISTINCT FROM OLD.source_conversation_id) THEN
    RAISE EXCEPTION 'Changing standalone asset ownership or source is not permitted' USING ERRCODE = '42501';
  END IF;
  IF TG_TABLE_NAME = 'standalone_asset_images'
     AND NEW.standalone_asset_id IS DISTINCT FROM OLD.standalone_asset_id THEN
    RAISE EXCEPTION 'Changing standalone_asset_id is not permitted' USING ERRCODE = '42501';
  END IF;
  RETURN NEW;
END;
$$;

CREATE TRIGGER guard_ai_chat_conversations BEFORE UPDATE ON public.ai_chat_conversations
  FOR EACH ROW EXECUTE FUNCTION public.ai_chat_guard_reparent();
CREATE TRIGGER guard_ai_chat_messages BEFORE UPDATE ON public.ai_chat_messages
  FOR EACH ROW EXECUTE FUNCTION public.ai_chat_guard_reparent();
CREATE TRIGGER guard_ai_chat_attachments BEFORE UPDATE ON public.ai_chat_attachments
  FOR EACH ROW EXECUTE FUNCTION public.ai_chat_guard_reparent();
CREATE TRIGGER guard_ai_chat_message_images BEFORE UPDATE ON public.ai_chat_message_images
  FOR EACH ROW EXECUTE FUNCTION public.ai_chat_guard_reparent();
CREATE TRIGGER guard_standalone_assets BEFORE UPDATE ON public.standalone_assets
  FOR EACH ROW EXECUTE FUNCTION public.ai_chat_guard_reparent();
CREATE TRIGGER guard_standalone_asset_images BEFORE UPDATE ON public.standalone_asset_images
  FOR EACH ROW EXECUTE FUNCTION public.ai_chat_guard_reparent();

-- ---------- updated_at triggers ----------
CREATE TRIGGER set_updated_at_ai_chat_conversations BEFORE UPDATE ON public.ai_chat_conversations
  FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();
CREATE TRIGGER set_updated_at_ai_chat_messages BEFORE UPDATE ON public.ai_chat_messages
  FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();
CREATE TRIGGER set_updated_at_ai_chat_message_images BEFORE UPDATE ON public.ai_chat_message_images
  FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();
CREATE TRIGGER set_updated_at_standalone_assets BEFORE UPDATE ON public.standalone_assets
  FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();
CREATE TRIGGER set_updated_at_standalone_asset_images BEFORE UPDATE ON public.standalone_asset_images
  FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();

-- ---------- Touch conversation on message activity ----------
CREATE OR REPLACE FUNCTION public.touch_ai_chat_conversation()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  UPDATE public.ai_chat_conversations
     SET updated_at = now()
   WHERE id = NEW.conversation_id;
  RETURN NEW;
END;
$$;

CREATE TRIGGER touch_conversation_on_message
AFTER INSERT OR UPDATE ON public.ai_chat_messages
FOR EACH ROW EXECUTE FUNCTION public.touch_ai_chat_conversation();

-- ---------- Atomic save RPC ----------
CREATE OR REPLACE FUNCTION public.save_ai_chat_output_as_asset(p_message_id uuid)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_msg public.ai_chat_messages;
  v_conv public.ai_chat_conversations;
  v_existing uuid;
  v_asset_id uuid;
  v_title text;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Not authenticated' USING ERRCODE = '42501';
  END IF;

  SELECT * INTO v_msg FROM public.ai_chat_messages WHERE id = p_message_id FOR UPDATE;
  IF v_msg.id IS NULL THEN
    RAISE EXCEPTION 'Message not found' USING ERRCODE = 'P0002';
  END IF;

  SELECT * INTO v_conv FROM public.ai_chat_conversations WHERE id = v_msg.conversation_id;
  IF v_conv.user_id IS DISTINCT FROM v_uid THEN
    RAISE EXCEPTION 'Not authorized to save this message' USING ERRCODE = '42501';
  END IF;

  SELECT id INTO v_existing
    FROM public.standalone_assets
   WHERE source_message_id = p_message_id AND user_id = v_uid;
  IF v_existing IS NOT NULL THEN
    RETURN v_existing;
  END IF;

  IF v_msg.message_kind <> 'asset' THEN
    RAISE EXCEPTION 'Only asset messages can be saved' USING ERRCODE = '55000';
  END IF;
  IF v_msg.generation_status <> 'completed' THEN
    RAISE EXCEPTION 'Only completed outputs can be saved (current: %)', v_msg.generation_status
      USING ERRCODE = '55000';
  END IF;
  IF v_msg.asset_type IS NULL
     OR v_msg.structured_content IS NULL
     OR jsonb_typeof(v_msg.structured_content) <> 'object' THEN
    RAISE EXCEPTION 'Message does not contain a valid structured asset' USING ERRCODE = '22023';
  END IF;

  v_title := COALESCE(
    NULLIF(trim(v_msg.structured_content->>'title'), ''),
    initcap(replace(v_msg.asset_type, '_', ' '))
  );

  INSERT INTO public.standalone_assets (
    user_id, source_conversation_id, source_message_id,
    asset_type, title, content, text_content, version_number, status
  ) VALUES (
    v_uid, v_msg.conversation_id, v_msg.id,
    v_msg.asset_type, v_title, v_msg.structured_content,
    NULLIF(v_msg.content, ''), 1, 'completed'
  )
  RETURNING id INTO v_asset_id;

  INSERT INTO public.standalone_asset_images (
    standalone_asset_id, variation_index, prompt, file_path,
    status, width, height, mime_type
  )
  SELECT v_asset_id, i.variation_index, i.prompt, i.file_path,
         'completed', i.width, i.height, i.mime_type
    FROM public.ai_chat_message_images i
   WHERE i.message_id = p_message_id
     AND i.status = 'completed'
     AND i.file_path IS NOT NULL
  ON CONFLICT (standalone_asset_id, variation_index) DO NOTHING;

  INSERT INTO public.standalone_asset_versions (
    standalone_asset_id, version_number, content, text_content, created_by
  ) VALUES (
    v_asset_id, 1, v_msg.structured_content, NULLIF(v_msg.content, ''), v_uid
  );

  RETURN v_asset_id;
END;
$$;

REVOKE ALL ON FUNCTION public.save_ai_chat_output_as_asset(uuid) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.save_ai_chat_output_as_asset(uuid) FROM anon;
GRANT EXECUTE ON FUNCTION public.save_ai_chat_output_as_asset(uuid) TO authenticated;

-- ---------- Private storage policies for ai-chat-files ----------
CREATE POLICY "ai chat files own read" ON storage.objects
  FOR SELECT TO authenticated
  USING (bucket_id = 'ai-chat-files' AND (storage.foldername(name))[1] = auth.uid()::text);
CREATE POLICY "ai chat files own insert" ON storage.objects
  FOR INSERT TO authenticated
  WITH CHECK (bucket_id = 'ai-chat-files' AND (storage.foldername(name))[1] = auth.uid()::text);
CREATE POLICY "ai chat files own update" ON storage.objects
  FOR UPDATE TO authenticated
  USING (bucket_id = 'ai-chat-files' AND (storage.foldername(name))[1] = auth.uid()::text)
  WITH CHECK (bucket_id = 'ai-chat-files' AND (storage.foldername(name))[1] = auth.uid()::text);
CREATE POLICY "ai chat files own delete" ON storage.objects
  FOR DELETE TO authenticated
  USING (bucket_id = 'ai-chat-files' AND (storage.foldername(name))[1] = auth.uid()::text);