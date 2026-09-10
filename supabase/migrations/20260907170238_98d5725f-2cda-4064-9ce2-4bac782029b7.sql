-- ============================================================
-- Phase 6: revocation, deletion, retention and reconciliation
-- ============================================================

ALTER TABLE public.campaigns
  ADD COLUMN IF NOT EXISTS people_profile_purged_at timestamptz;

-- ---------------------------------------------------------- events
CREATE TABLE public.people_profile_revocation_events (
  id uuid NOT NULL DEFAULT gen_random_uuid() PRIMARY KEY,
  event_key text NOT NULL UNIQUE,
  connection_id uuid NOT NULL REFERENCES public.people_profile_connections(id) ON DELETE CASCADE,
  team_id uuid NOT NULL REFERENCES public.teams(id) ON DELETE CASCADE,
  people_profile_id uuid REFERENCES public.people_profiles(id) ON DELETE SET NULL,
  external_person_id uuid,
  display_name text,
  trigger_source text NOT NULL CHECK (trigger_source IN ('provider_401','absent_from_list','disconnect','manual','webhook')),
  retention_allowed boolean NOT NULL,
  state text NOT NULL DEFAULT 'pending' CHECK (state IN ('pending','awaiting_storage','completed')),
  attempts integer NOT NULL DEFAULT 0,
  last_error text,
  counters jsonb NOT NULL DEFAULT '{}'::jsonb,
  detected_at timestamptz NOT NULL DEFAULT now(),
  completed_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX people_profile_revocation_open_per_person
  ON public.people_profile_revocation_events (people_profile_id)
  WHERE state <> 'completed' AND people_profile_id IS NOT NULL;

CREATE INDEX people_profile_revocation_pending
  ON public.people_profile_revocation_events (state, detected_at)
  WHERE state <> 'completed';

GRANT SELECT ON public.people_profile_revocation_events TO authenticated;
GRANT ALL ON public.people_profile_revocation_events TO service_role;
ALTER TABLE public.people_profile_revocation_events ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Team managers read revocation events"
  ON public.people_profile_revocation_events FOR SELECT TO authenticated
  USING (public.is_team_owner_or_admin(team_id, auth.uid()));

CREATE TRIGGER people_profile_revocation_events_updated_at
  BEFORE UPDATE ON public.people_profile_revocation_events
  FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();

-- ------------------------------------------------- storage purge queue
CREATE TABLE public.people_profile_purge_objects (
  id uuid NOT NULL DEFAULT gen_random_uuid() PRIMARY KEY,
  event_id uuid NOT NULL REFERENCES public.people_profile_revocation_events(id) ON DELETE CASCADE,
  bucket text NOT NULL,
  path text NOT NULL,
  is_prefix boolean NOT NULL DEFAULT false,
  attempts integer NOT NULL DEFAULT 0,
  last_error text,
  deleted_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (event_id, bucket, path)
);

CREATE INDEX people_profile_purge_objects_pending
  ON public.people_profile_purge_objects (event_id) WHERE deleted_at IS NULL;

GRANT ALL ON public.people_profile_purge_objects TO service_role;
ALTER TABLE public.people_profile_purge_objects ENABLE ROW LEVEL SECURITY;

-- ============================================================
-- Record revocations (authoritative detection only)
-- ============================================================
CREATE OR REPLACE FUNCTION public.people_profile_record_revocations(
  p_connection_id uuid,
  p_person_ids uuid[],
  p_trigger text,
  p_connection_revoked boolean DEFAULT false,
  p_event_key text DEFAULT NULL
) RETURNS integer
LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $$
DECLARE
  v_team uuid;
  v_created integer := 0;
  v_profile record;
  v_event_id uuid;
BEGIN
  SELECT team_id INTO v_team FROM public.people_profile_connections WHERE id = p_connection_id;
  IF v_team IS NULL THEN
    RETURN 0;
  END IF;

  IF p_connection_revoked THEN
    UPDATE public.people_profile_connections
       SET status = 'revoked', last_error_code = 'provider_unauthorized',
           last_checked_at = now(), updated_at = now()
     WHERE id = p_connection_id;
  END IF;

  FOR v_profile IN
    SELECT pp.id, pp.external_person_id, pp.display_name, pp.allow_output_retention
      FROM public.people_profiles pp
     WHERE pp.connection_id = p_connection_id
       AND (
         p_connection_revoked
         OR pp.external_person_id = ANY (COALESCE(p_person_ids, ARRAY[]::uuid[]))
       )
  LOOP
    -- 1. Block further use before anything else.
    UPDATE public.people_profiles
       SET availability = 'revoked', updated_at = now()
     WHERE id = v_profile.id AND availability <> 'revoked';

    UPDATE public.campaigns c
       SET people_profile_access_status = 'revoked', updated_at = now()
     WHERE c.people_profile_version_id IN (
             SELECT v.id FROM public.people_profile_versions v WHERE v.people_profile_id = v_profile.id
           )
       AND c.people_profile_access_status <> 'revoked';

    -- 2. Cancel queued / running generation for those campaigns.
    UPDATE public.automation_jobs j
       SET status = 'dead_letter', locked_at = NULL, locked_by = NULL,
           last_error = 'Cancelled: People Profile consent revoked', updated_at = now()
     WHERE j.status IN ('queued','running')
       AND j.campaign_id IN (
             SELECT c.id FROM public.campaigns c
              JOIN public.people_profile_versions v ON v.id = c.people_profile_version_id
             WHERE v.people_profile_id = v_profile.id
           );

    -- 3. Delete synchronized source Markdown, keep audit metadata.
    DELETE FROM public.people_profile_files f
     USING public.people_profile_versions v
     WHERE f.people_profile_version_id = v.id
       AND v.people_profile_id = v_profile.id;

    UPDATE public.people_profiles SET current_version_id = NULL WHERE id = v_profile.id;

    -- 4. Durable event (idempotent: one open event per person).
    IF NOT EXISTS (
      SELECT 1 FROM public.people_profile_revocation_events e
       WHERE e.people_profile_id = v_profile.id AND e.state <> 'completed'
    ) AND NOT EXISTS (
      SELECT 1 FROM public.people_profile_revocation_events e
       WHERE p_event_key IS NOT NULL AND e.event_key = p_event_key
    ) THEN
      INSERT INTO public.people_profile_revocation_events (
        event_key, connection_id, team_id, people_profile_id, external_person_id,
        display_name, trigger_source, retention_allowed
      ) VALUES (
        COALESCE(p_event_key, 'auto:' || v_profile.id::text || ':' || gen_random_uuid()::text),
        p_connection_id, v_team, v_profile.id, v_profile.external_person_id,
        v_profile.display_name, p_trigger, COALESCE(v_profile.allow_output_retention, false)
      )
      RETURNING id INTO v_event_id;
      v_created := v_created + 1;
    END IF;
  END LOOP;

  UPDATE public.people_profile_connections SET last_checked_at = now() WHERE id = p_connection_id;
  RETURN v_created;
END; $$;

-- ============================================================
-- Purge the database side of one event, enqueue storage objects
-- ============================================================
CREATE OR REPLACE FUNCTION public.people_profile_purge_event(p_event_id uuid)
RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $$
DECLARE
  e record;
  v_campaigns uuid[];
  v_counts jsonb;
  n_assets integer := 0; n_versions integer := 0; n_images integer := 0;
  n_custom integer := 0; n_chats integer := 0; n_objects integer := 0;
  v_owner uuid;
BEGIN
  SELECT * INTO e FROM public.people_profile_revocation_events WHERE id = p_event_id FOR UPDATE;
  IF e.id IS NULL THEN RETURN jsonb_build_object('error','not_found'); END IF;
  IF e.state = 'completed' THEN RETURN jsonb_build_object('state','completed'); END IF;

  SELECT owner_id INTO v_owner FROM public.teams WHERE id = e.team_id;

  SELECT COALESCE(array_agg(c.id), ARRAY[]::uuid[]) INTO v_campaigns
    FROM public.campaigns c
    JOIN public.people_profile_versions v ON v.id = c.people_profile_version_id
   WHERE v.people_profile_id = e.people_profile_id;

  IF NOT e.retention_allowed AND array_length(v_campaigns, 1) > 0 THEN
    -- Enqueue every stored object before deleting the rows that name it.
    INSERT INTO public.people_profile_purge_objects (event_id, bucket, path)
    SELECT p_event_id, 'campaign-assets', i.file_path
      FROM public.campaign_asset_images i
     WHERE i.campaign_id = ANY (v_campaigns) AND i.file_path IS NOT NULL
    ON CONFLICT DO NOTHING;

    INSERT INTO public.people_profile_purge_objects (event_id, bucket, path)
    SELECT p_event_id, 'campaign-assets', a.file_path
      FROM public.campaign_assets a
     WHERE a.campaign_id = ANY (v_campaigns) AND a.file_path IS NOT NULL
    ON CONFLICT DO NOTHING;

    INSERT INTO public.people_profile_purge_objects (event_id, bucket, path)
    SELECT p_event_id, 'campaign-assets', av.file_path
      FROM public.campaign_asset_versions av
     WHERE av.campaign_id = ANY (v_campaigns) AND av.file_path IS NOT NULL
    ON CONFLICT DO NOTHING;

    INSERT INTO public.people_profile_purge_objects (event_id, bucket, path)
    SELECT p_event_id, 'campaign-zips', c.latest_zip_path
      FROM public.campaigns c
     WHERE c.id = ANY (v_campaigns) AND c.latest_zip_path IS NOT NULL
    ON CONFLICT DO NOTHING;

    -- Custom (chat-produced) asset images live under a deterministic prefix.
    INSERT INTO public.people_profile_purge_objects (event_id, bucket, path, is_prefix)
    SELECT p_event_id, 'campaign-assets', ca.user_id::text || '/custom/' || ca.id::text, true
      FROM public.custom_assets ca
     WHERE ca.campaign_id = ANY (v_campaigns)
    ON CONFLICT DO NOTHING;

    SELECT count(*) INTO n_objects FROM public.people_profile_purge_objects WHERE event_id = p_event_id;

    DELETE FROM public.campaign_asset_images WHERE campaign_id = ANY (v_campaigns);
    GET DIAGNOSTICS n_images = ROW_COUNT;
    DELETE FROM public.campaign_asset_versions WHERE campaign_id = ANY (v_campaigns);
    GET DIAGNOSTICS n_versions = ROW_COUNT;
    DELETE FROM public.campaign_assets WHERE campaign_id = ANY (v_campaigns);
    GET DIAGNOSTICS n_assets = ROW_COUNT;
    DELETE FROM public.custom_assets WHERE campaign_id = ANY (v_campaigns);
    GET DIAGNOSTICS n_custom = ROW_COUNT;
    DELETE FROM public.chat_messages m
      USING public.chat_conversations cc
     WHERE m.conversation_id = cc.id AND cc.campaign_id = ANY (v_campaigns);
    DELETE FROM public.chat_conversations WHERE campaign_id = ANY (v_campaigns);
    GET DIAGNOSTICS n_chats = ROW_COUNT;

    UPDATE public.campaigns
       SET latest_zip_path = NULL,
           latest_zip_status = 'not_ready',
           status = CASE WHEN status IN ('queued','generating') THEN 'failed' ELSE status END,
           people_profile_purged_at = now(),
           updated_at = now()
     WHERE id = ANY (v_campaigns);
  ELSE
    UPDATE public.campaigns
       SET status = CASE WHEN status IN ('queued','generating') THEN 'failed' ELSE status END,
           updated_at = now()
     WHERE id = ANY (v_campaigns);
  END IF;

  v_counts := jsonb_build_object(
    'campaigns', COALESCE(array_length(v_campaigns,1),0),
    'assets_deleted', n_assets,
    'asset_versions_deleted', n_versions,
    'images_deleted', n_images,
    'custom_assets_deleted', n_custom,
    'chat_conversations_deleted', n_chats,
    'storage_objects_queued', n_objects,
    'retention_allowed', e.retention_allowed
  );

  UPDATE public.people_profile_revocation_events
     SET state = 'awaiting_storage', counters = v_counts, attempts = attempts + 1,
         last_error = NULL, updated_at = now()
   WHERE id = p_event_id;

  IF v_owner IS NOT NULL THEN
    INSERT INTO public.activity_logs (actor_user_id, entity_type, entity_id, action, metadata)
    VALUES (v_owner, 'people_profile', e.people_profile_id, 'people_profile_revoked',
            v_counts || jsonb_build_object('trigger', e.trigger_source, 'event_id', p_event_id));

    INSERT INTO public.notifications (user_id, type, title, message, data)
    SELECT u.uid, 'people_profile_revoked',
           'A People Profile is no longer available',
           CASE WHEN e.retention_allowed
                THEN 'Access to this People Profile was withdrawn. Existing campaign content is kept read-only, and it can no longer be used for new generation.'
                ELSE 'Access to this People Profile was withdrawn. Content generated with it has been removed.'
           END,
           v_counts || jsonb_build_object('event_id', p_event_id)
      FROM (
        SELECT v_owner AS uid
        UNION
        SELECT tm.user_id FROM public.team_members tm
         WHERE tm.team_id = e.team_id AND tm.status = 'active' AND tm.role = 'admin'
      ) u;
  END IF;

  RETURN v_counts;
END; $$;

-- ============================================================
-- Complete an event only when no stored object is still pending
-- ============================================================
CREATE OR REPLACE FUNCTION public.people_profile_complete_event(p_event_id uuid)
RETURNS boolean
LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $$
DECLARE v_pending integer;
BEGIN
  SELECT count(*) INTO v_pending FROM public.people_profile_purge_objects
   WHERE event_id = p_event_id AND deleted_at IS NULL;
  IF v_pending > 0 THEN RETURN false; END IF;

  UPDATE public.people_profile_revocation_events
     SET state = 'completed', completed_at = now(), updated_at = now()
   WHERE id = p_event_id AND state <> 'completed';
  RETURN true;
END; $$;

REVOKE ALL ON FUNCTION public.people_profile_record_revocations(uuid, uuid[], text, boolean, text) FROM anon, authenticated, PUBLIC;
REVOKE ALL ON FUNCTION public.people_profile_purge_event(uuid) FROM anon, authenticated, PUBLIC;
REVOKE ALL ON FUNCTION public.people_profile_complete_event(uuid) FROM anon, authenticated, PUBLIC;