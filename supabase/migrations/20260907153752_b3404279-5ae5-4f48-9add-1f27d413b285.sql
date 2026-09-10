-- =========================================================
-- People Profiles: Phase 1 database foundation (additive)
-- =========================================================

-- 1. Connections (safe metadata only)
CREATE TABLE public.people_profile_connections (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  team_id uuid NOT NULL UNIQUE REFERENCES public.teams(id) ON DELETE CASCADE,
  created_by uuid NOT NULL REFERENCES public.profiles(id),
  provider text NOT NULL DEFAULT 'people_cloner' CHECK (provider = 'people_cloner'),
  token_prefix text,
  status text NOT NULL DEFAULT 'connected'
    CHECK (status IN ('connected','syncing','error','disconnected','revoked')),
  last_synced_at timestamptz,
  last_checked_at timestamptz,
  last_error_code text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

GRANT SELECT ON public.people_profile_connections TO authenticated;
GRANT ALL ON public.people_profile_connections TO service_role;
ALTER TABLE public.people_profile_connections ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Team members read connection metadata"
ON public.people_profile_connections FOR SELECT TO authenticated
USING (public.is_team_member_or_owner(team_id, auth.uid()));

-- 2. Server-only credential material
CREATE TABLE public.people_profile_connection_secrets (
  connection_id uuid PRIMARY KEY REFERENCES public.people_profile_connections(id) ON DELETE CASCADE,
  credential_ciphertext text NOT NULL,
  credential_iv text NOT NULL,
  credential_key_version integer NOT NULL DEFAULT 1,
  created_at timestamptz NOT NULL DEFAULT now(),
  rotated_at timestamptz
);

REVOKE ALL ON public.people_profile_connection_secrets FROM anon, authenticated, PUBLIC;
GRANT ALL ON public.people_profile_connection_secrets TO service_role;
ALTER TABLE public.people_profile_connection_secrets ENABLE ROW LEVEL SECURITY;
-- Intentionally no policies: service_role only.

-- 3. People profiles
CREATE TABLE public.people_profiles (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  connection_id uuid NOT NULL REFERENCES public.people_profile_connections(id) ON DELETE CASCADE,
  team_id uuid NOT NULL REFERENCES public.teams(id) ON DELETE CASCADE,
  external_person_id uuid NOT NULL,
  display_name text NOT NULL,
  availability text NOT NULL DEFAULT 'active'
    CHECK (availability IN ('active','revoked','deleted','error')),
  current_version_id uuid,
  last_consent_updated_at timestamptz,
  allow_output_retention boolean NOT NULL DEFAULT false,
  last_seen_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (connection_id, external_person_id)
);

CREATE INDEX idx_people_profiles_team ON public.people_profiles (team_id, availability, display_name);
CREATE INDEX idx_people_profiles_connection ON public.people_profiles (connection_id, availability);
CREATE INDEX idx_people_profiles_current_version ON public.people_profiles (current_version_id);

GRANT SELECT ON public.people_profiles TO authenticated;
GRANT ALL ON public.people_profiles TO service_role;
ALTER TABLE public.people_profiles ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Team members read people profiles"
ON public.people_profiles FOR SELECT TO authenticated
USING (public.is_team_member_or_owner(team_id, auth.uid()));

-- 4. Immutable imported versions
CREATE TABLE public.people_profile_versions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  people_profile_id uuid NOT NULL REFERENCES public.people_profiles(id) ON DELETE CASCADE,
  external_profile_id uuid NOT NULL,
  version integer NOT NULL CHECK (version > 0),
  schema_version integer NOT NULL,
  published_at timestamptz,
  imported_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (people_profile_id, version)
);

CREATE INDEX idx_people_profile_versions_profile ON public.people_profile_versions (people_profile_id, version DESC);

GRANT SELECT ON public.people_profile_versions TO authenticated;
GRANT ALL ON public.people_profile_versions TO service_role;
ALTER TABLE public.people_profile_versions ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Team members read active profile versions"
ON public.people_profile_versions FOR SELECT TO authenticated
USING (EXISTS (
  SELECT 1 FROM public.people_profiles pp
  WHERE pp.id = people_profile_id
    AND pp.availability = 'active'
    AND public.is_team_member_or_owner(pp.team_id, auth.uid())
));

ALTER TABLE public.people_profiles
  ADD CONSTRAINT people_profiles_current_version_fk
  FOREIGN KEY (current_version_id) REFERENCES public.people_profile_versions(id) ON DELETE SET NULL;

-- 5. Version files (exactly six per version, enforced by the import RPC)
CREATE TABLE public.people_profile_files (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  people_profile_version_id uuid NOT NULL REFERENCES public.people_profile_versions(id) ON DELETE CASCADE,
  filename text NOT NULL CHECK (filename IN (
    '00-start-here.md','01-personal-background.md','02-writing-style.md',
    '03-speaking-style.md','04-examples.md','05-accuracy-notes.md')),
  content text NOT NULL,
  content_sha256 text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (people_profile_version_id, filename)
);

GRANT SELECT ON public.people_profile_files TO authenticated;
GRANT ALL ON public.people_profile_files TO service_role;
ALTER TABLE public.people_profile_files ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Team members read active profile files"
ON public.people_profile_files FOR SELECT TO authenticated
USING (EXISTS (
  SELECT 1
  FROM public.people_profile_versions v
  JOIN public.people_profiles pp ON pp.id = v.people_profile_id
  WHERE v.id = people_profile_version_id
    AND pp.availability = 'active'
    AND public.is_team_member_or_owner(pp.team_id, auth.uid())
));

-- =========================================================
-- Guards: no reparenting, immutable snapshots
-- =========================================================
CREATE OR REPLACE FUNCTION public.people_profile_connections_guard_update()
RETURNS trigger LANGUAGE plpgsql SET search_path = public AS $$
BEGIN
  IF NEW.team_id <> OLD.team_id OR NEW.created_by <> OLD.created_by OR NEW.provider <> OLD.provider THEN
    RAISE EXCEPTION 'people_profile_connections: team_id, created_by and provider are immutable';
  END IF;
  NEW.updated_at := now();
  RETURN NEW;
END; $$;

CREATE TRIGGER people_profile_connections_guard
BEFORE UPDATE ON public.people_profile_connections
FOR EACH ROW EXECUTE FUNCTION public.people_profile_connections_guard_update();

CREATE OR REPLACE FUNCTION public.people_profiles_guard_update()
RETURNS trigger LANGUAGE plpgsql SET search_path = public AS $$
BEGIN
  IF NEW.team_id <> OLD.team_id
     OR NEW.connection_id <> OLD.connection_id
     OR NEW.external_person_id <> OLD.external_person_id THEN
    RAISE EXCEPTION 'people_profiles: team_id, connection_id and external_person_id are immutable';
  END IF;
  NEW.updated_at := now();
  RETURN NEW;
END; $$;

CREATE TRIGGER people_profiles_guard
BEFORE UPDATE ON public.people_profiles
FOR EACH ROW EXECUTE FUNCTION public.people_profiles_guard_update();

CREATE OR REPLACE FUNCTION public.people_profile_versions_immutable()
RETURNS trigger LANGUAGE plpgsql SET search_path = public AS $$
BEGIN
  RAISE EXCEPTION 'people_profile_versions rows are immutable imported snapshots';
END; $$;

CREATE TRIGGER people_profile_versions_no_update
BEFORE UPDATE ON public.people_profile_versions
FOR EACH ROW EXECUTE FUNCTION public.people_profile_versions_immutable();

CREATE OR REPLACE FUNCTION public.people_profile_files_immutable()
RETURNS trigger LANGUAGE plpgsql SET search_path = public AS $$
BEGIN
  RAISE EXCEPTION 'people_profile_files rows are immutable imported snapshots';
END; $$;

CREATE TRIGGER people_profile_files_no_update
BEFORE UPDATE ON public.people_profile_files
FOR EACH ROW EXECUTE FUNCTION public.people_profile_files_immutable();

-- =========================================================
-- Campaign pin
-- =========================================================
ALTER TABLE public.campaigns
  ADD COLUMN people_profile_version_id uuid REFERENCES public.people_profile_versions(id) ON DELETE SET NULL,
  ADD COLUMN people_profile_access_status text NOT NULL DEFAULT 'not_selected'
    CHECK (people_profile_access_status IN ('not_selected','active','revoked'));

CREATE INDEX idx_campaigns_people_profile_version ON public.campaigns (people_profile_version_id);

CREATE OR REPLACE FUNCTION public.campaigns_validate_people_profile_version()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_team uuid;
  v_availability text;
BEGIN
  IF NEW.people_profile_version_id IS NULL THEN
    RETURN NEW;
  END IF;

  IF TG_OP = 'UPDATE' AND NEW.people_profile_version_id IS NOT DISTINCT FROM OLD.people_profile_version_id THEN
    RETURN NEW;
  END IF;

  SELECT pp.team_id, pp.availability
    INTO v_team, v_availability
  FROM public.people_profile_versions v
  JOIN public.people_profiles pp ON pp.id = v.people_profile_id
  WHERE v.id = NEW.people_profile_version_id;

  IF v_team IS NULL THEN
    RAISE EXCEPTION 'Selected People Profile version does not exist';
  END IF;

  IF v_availability <> 'active' THEN
    RAISE EXCEPTION 'Selected People Profile is not available';
  END IF;

  IF NOT public.is_team_member_or_owner(v_team, NEW.user_id) THEN
    RAISE EXCEPTION 'Selected People Profile belongs to another team';
  END IF;

  RETURN NEW;
END; $$;

REVOKE ALL ON FUNCTION public.campaigns_validate_people_profile_version() FROM PUBLIC, anon, authenticated;

CREATE TRIGGER campaigns_validate_people_profile_version
BEFORE INSERT OR UPDATE ON public.campaigns
FOR EACH ROW EXECUTE FUNCTION public.campaigns_validate_people_profile_version();

-- =========================================================
-- Atomic service-role-only interfaces
-- =========================================================
CREATE OR REPLACE FUNCTION public.people_profile_import_snapshot(
  p_connection_id uuid,
  p_external_person_id uuid,
  p_display_name text,
  p_external_profile_id uuid,
  p_version integer,
  p_schema_version integer,
  p_files jsonb,
  p_published_at timestamptz DEFAULT NULL,
  p_last_consent_updated_at timestamptz DEFAULT NULL,
  p_allow_output_retention boolean DEFAULT false
) RETURNS uuid
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_team uuid;
  v_profile_id uuid;
  v_version_id uuid;
  v_expected text[] := ARRAY['00-start-here.md','01-personal-background.md','02-writing-style.md','03-speaking-style.md','04-examples.md','05-accuracy-notes.md'];
  v_names text[];
  v_file jsonb;
BEGIN
  SELECT team_id INTO v_team FROM public.people_profile_connections WHERE id = p_connection_id;
  IF v_team IS NULL THEN
    RAISE EXCEPTION 'Unknown connection %', p_connection_id;
  END IF;

  IF p_files IS NULL OR jsonb_typeof(p_files) <> 'array' THEN
    RAISE EXCEPTION 'p_files must be a JSON array of {filename, content}';
  END IF;

  SELECT array_agg(DISTINCT (f->>'filename') ORDER BY (f->>'filename'))
    INTO v_names
  FROM jsonb_array_elements(p_files) f;

  IF v_names IS DISTINCT FROM (SELECT array_agg(n ORDER BY n) FROM unnest(v_expected) n) THEN
    RAISE EXCEPTION 'Snapshot must contain exactly the six expected profile files';
  END IF;

  INSERT INTO public.people_profiles AS pp (
    connection_id, team_id, external_person_id, display_name, availability,
    last_consent_updated_at, allow_output_retention, last_seen_at
  ) VALUES (
    p_connection_id, v_team, p_external_person_id, p_display_name, 'active',
    p_last_consent_updated_at, COALESCE(p_allow_output_retention, false), now()
  )
  ON CONFLICT (connection_id, external_person_id) DO UPDATE
    SET display_name = EXCLUDED.display_name,
        availability = 'active',
        last_consent_updated_at = EXCLUDED.last_consent_updated_at,
        allow_output_retention = EXCLUDED.allow_output_retention,
        last_seen_at = now()
  RETURNING pp.id INTO v_profile_id;

  SELECT id INTO v_version_id
  FROM public.people_profile_versions
  WHERE people_profile_id = v_profile_id AND version = p_version;

  IF v_version_id IS NULL THEN
    INSERT INTO public.people_profile_versions (
      people_profile_id, external_profile_id, version, schema_version, published_at
    ) VALUES (
      v_profile_id, p_external_profile_id, p_version, p_schema_version, p_published_at
    ) RETURNING id INTO v_version_id;
  END IF;

  FOR v_file IN SELECT * FROM jsonb_array_elements(p_files) LOOP
    INSERT INTO public.people_profile_files (
      people_profile_version_id, filename, content, content_sha256
    ) VALUES (
      v_version_id,
      v_file->>'filename',
      COALESCE(v_file->>'content',''),
      encode(sha256(convert_to(COALESCE(v_file->>'content',''), 'UTF8')), 'hex')
    )
    ON CONFLICT (people_profile_version_id, filename) DO NOTHING;
  END LOOP;

  IF (SELECT count(*) FROM public.people_profile_files WHERE people_profile_version_id = v_version_id) <> 6 THEN
    RAISE EXCEPTION 'Incomplete snapshot: expected six files';
  END IF;

  UPDATE public.people_profiles
     SET current_version_id = v_version_id
   WHERE id = v_profile_id;

  RETURN v_version_id;
END; $$;

REVOKE ALL ON FUNCTION public.people_profile_import_snapshot(uuid,uuid,text,uuid,integer,integer,jsonb,timestamptz,timestamptz,boolean) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.people_profile_import_snapshot(uuid,uuid,text,uuid,integer,integer,jsonb,timestamptz,timestamptz,boolean) TO service_role;

CREATE OR REPLACE FUNCTION public.people_profile_reconcile(
  p_connection_id uuid,
  p_external_person_ids uuid[],
  p_listing_complete boolean
) RETURNS integer
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_marked integer := 0;
BEGIN
  IF NOT p_listing_complete THEN
    RETURN 0;
  END IF;

  UPDATE public.people_profiles
     SET availability = 'revoked'
   WHERE connection_id = p_connection_id
     AND availability = 'active'
     AND NOT (external_person_id = ANY (COALESCE(p_external_person_ids, ARRAY[]::uuid[])));
  GET DIAGNOSTICS v_marked = ROW_COUNT;

  DELETE FROM public.people_profile_files f
   USING public.people_profile_versions v, public.people_profiles pp
   WHERE f.people_profile_version_id = v.id
     AND v.people_profile_id = pp.id
     AND pp.connection_id = p_connection_id
     AND pp.availability = 'revoked';

  UPDATE public.campaigns c
     SET people_profile_access_status = 'revoked'
   WHERE c.people_profile_version_id IS NOT NULL
     AND EXISTS (
       SELECT 1 FROM public.people_profile_versions v
       JOIN public.people_profiles pp ON pp.id = v.people_profile_id
       WHERE v.id = c.people_profile_version_id
         AND pp.connection_id = p_connection_id
         AND pp.availability <> 'active'
     );

  UPDATE public.people_profile_connections
     SET last_checked_at = now()
   WHERE id = p_connection_id;

  RETURN v_marked;
END; $$;

REVOKE ALL ON FUNCTION public.people_profile_reconcile(uuid,uuid[],boolean) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.people_profile_reconcile(uuid,uuid[],boolean) TO service_role;