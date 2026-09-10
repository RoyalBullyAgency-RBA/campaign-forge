-- Phase 6: atomic edit / restore / regeneration-commit for Standalone Assets.
-- All of these snapshot the current state into standalone_asset_versions and
-- bump version_number in a single transaction, so history is never overwritten.

CREATE OR REPLACE FUNCTION public.standalone_asset_commit_version(
  p_asset_id uuid,
  p_content jsonb,
  p_text_content text,
  p_actor uuid,
  p_source text
)
RETURNS public.standalone_assets
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_asset public.standalone_assets;
  v_next int;
BEGIN
  SELECT * INTO v_asset FROM public.standalone_assets WHERE id = p_asset_id FOR UPDATE;
  IF v_asset.id IS NULL THEN
    RAISE EXCEPTION 'Asset not found' USING ERRCODE = 'P0002';
  END IF;
  IF v_asset.user_id IS DISTINCT FROM p_actor THEN
    RAISE EXCEPTION 'Not authorized to modify this asset' USING ERRCODE = '42501';
  END IF;
  IF p_content IS NULL OR jsonb_typeof(p_content) <> 'object' THEN
    RAISE EXCEPTION 'Asset content must be a JSON object' USING ERRCODE = '22023';
  END IF;

  -- Snapshot the state being replaced (idempotent if it is already recorded).
  INSERT INTO public.standalone_asset_versions (
    standalone_asset_id, version_number, content, text_content, created_by
  ) VALUES (
    v_asset.id, v_asset.version_number, v_asset.content, v_asset.text_content, p_actor
  )
  ON CONFLICT (standalone_asset_id, version_number) DO NOTHING;

  v_next := v_asset.version_number + 1;

  UPDATE public.standalone_assets
     SET content = p_content,
         text_content = p_text_content,
         version_number = v_next,
         status = 'completed',
         updated_at = now()
   WHERE id = v_asset.id
  RETURNING * INTO v_asset;

  INSERT INTO public.standalone_asset_versions (
    standalone_asset_id, version_number, content, text_content, created_by
  ) VALUES (v_asset.id, v_next, p_content, p_text_content, p_actor)
  ON CONFLICT (standalone_asset_id, version_number) DO NOTHING;

  INSERT INTO public.activity_logs (actor_user_id, entity_type, entity_id, action, metadata)
  VALUES (p_actor, 'standalone_asset', v_asset.id, COALESCE(p_source, 'edited'),
          jsonb_build_object('asset_type', v_asset.asset_type, 'new_version', v_next));

  RETURN v_asset;
END;
$$;

-- Owner-facing manual edit.
CREATE OR REPLACE FUNCTION public.standalone_asset_save_edit(
  p_asset_id uuid,
  p_content jsonb,
  p_text_content text
)
RETURNS public.standalone_assets
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid uuid := auth.uid();
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Not authenticated' USING ERRCODE = '42501';
  END IF;
  RETURN public.standalone_asset_commit_version(p_asset_id, p_content, p_text_content, v_uid, 'edited');
END;
$$;

-- Restore: replays an older version forward as a NEW version (history intact).
CREATE OR REPLACE FUNCTION public.standalone_asset_restore_version(
  p_asset_id uuid,
  p_version_number integer
)
RETURNS public.standalone_assets
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_version public.standalone_asset_versions;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Not authenticated' USING ERRCODE = '42501';
  END IF;
  IF NOT public.owns_standalone_asset(p_asset_id, v_uid) THEN
    RAISE EXCEPTION 'Not authorized to modify this asset' USING ERRCODE = '42501';
  END IF;

  SELECT * INTO v_version
    FROM public.standalone_asset_versions
   WHERE standalone_asset_id = p_asset_id AND version_number = p_version_number;
  IF v_version.id IS NULL THEN
    RAISE EXCEPTION 'Version not found' USING ERRCODE = 'P0002';
  END IF;

  RETURN public.standalone_asset_commit_version(
    p_asset_id,
    v_version.content || jsonb_build_object('restored_from', p_version_number),
    v_version.text_content,
    v_uid,
    'restored'
  );
END;
$$;

REVOKE ALL ON FUNCTION public.standalone_asset_commit_version(uuid, jsonb, text, uuid, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.standalone_asset_commit_version(uuid, jsonb, text, uuid, text) TO service_role;

REVOKE ALL ON FUNCTION public.standalone_asset_save_edit(uuid, jsonb, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.standalone_asset_save_edit(uuid, jsonb, text) TO authenticated, service_role;

REVOKE ALL ON FUNCTION public.standalone_asset_restore_version(uuid, integer) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.standalone_asset_restore_version(uuid, integer) TO authenticated, service_role;