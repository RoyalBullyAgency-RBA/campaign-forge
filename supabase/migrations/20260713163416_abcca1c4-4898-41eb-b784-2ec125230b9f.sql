
-- =========================================================================
-- Phase 2: Meta connections & social scheduling foundation
-- =========================================================================

-- -------------------------------------------------------------------------
-- 1) meta_connections
-- -------------------------------------------------------------------------
CREATE TABLE public.meta_connections (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  team_id uuid NULL REFERENCES public.teams(id) ON DELETE CASCADE,
  meta_user_id text NOT NULL,
  meta_display_name text NULL,
  granted_scopes text[] NOT NULL DEFAULT '{}',
  declined_scopes text[] NOT NULL DEFAULT '{}',
  status text NOT NULL DEFAULT 'active'
    CHECK (status IN ('active','reconnect_required','revoked','disconnected')),
  allow_team_admin_publishing boolean NOT NULL DEFAULT false,
  token_expires_at timestamptz NULL,
  last_validated_at timestamptz NULL,
  disconnected_at timestamptz NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

GRANT SELECT, INSERT, UPDATE, DELETE ON public.meta_connections TO authenticated;
GRANT ALL ON public.meta_connections TO service_role;

ALTER TABLE public.meta_connections ENABLE ROW LEVEL SECURITY;

-- Partial unique indexes preventing duplicate active grants
CREATE UNIQUE INDEX meta_connections_unique_active_individual
  ON public.meta_connections (user_id, meta_user_id)
  WHERE team_id IS NULL AND status = 'active';

CREATE UNIQUE INDEX meta_connections_unique_active_team
  ON public.meta_connections (team_id, meta_user_id)
  WHERE team_id IS NOT NULL AND status = 'active';

CREATE INDEX idx_meta_connections_user ON public.meta_connections (user_id);
CREATE INDEX idx_meta_connections_team ON public.meta_connections (team_id) WHERE team_id IS NOT NULL;

-- Trigger: for team connections, user_id must equal the current team owner at INSERT.
CREATE OR REPLACE FUNCTION public.meta_connections_validate_team_owner()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_owner uuid;
BEGIN
  IF NEW.team_id IS NOT NULL THEN
    SELECT owner_id INTO v_owner FROM public.teams WHERE id = NEW.team_id;
    IF v_owner IS NULL THEN
      RAISE EXCEPTION 'Team not found' USING ERRCODE = '23503';
    END IF;
    IF NEW.user_id <> v_owner THEN
      RAISE EXCEPTION 'Team connection user_id must equal current team owner' USING ERRCODE = '42501';
    END IF;
  END IF;
  RETURN NEW;
END;
$$;

CREATE TRIGGER trg_meta_connections_validate_team_owner
  BEFORE INSERT ON public.meta_connections
  FOR EACH ROW EXECUTE FUNCTION public.meta_connections_validate_team_owner();

-- Prevent tenant boundary escape on UPDATE (user_id, team_id immutable)
CREATE OR REPLACE FUNCTION public.meta_connections_prevent_tenant_change()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public
AS $$
BEGIN
  IF NEW.user_id IS DISTINCT FROM OLD.user_id THEN
    RAISE EXCEPTION 'Changing user_id is not permitted' USING ERRCODE = '42501';
  END IF;
  IF NEW.team_id IS DISTINCT FROM OLD.team_id THEN
    RAISE EXCEPTION 'Changing team_id is not permitted' USING ERRCODE = '42501';
  END IF;
  RETURN NEW;
END;
$$;

CREATE TRIGGER trg_meta_connections_prevent_tenant_change
  BEFORE UPDATE ON public.meta_connections
  FOR EACH ROW EXECUTE FUNCTION public.meta_connections_prevent_tenant_change();

CREATE TRIGGER trg_meta_connections_updated_at
  BEFORE UPDATE ON public.meta_connections
  FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();

-- RLS policies for meta_connections
CREATE POLICY "meta_connections select individual owner"
  ON public.meta_connections FOR SELECT TO authenticated
  USING (team_id IS NULL AND user_id = auth.uid());

CREATE POLICY "meta_connections select team members"
  ON public.meta_connections FOR SELECT TO authenticated
  USING (team_id IS NOT NULL AND public.is_team_member_or_owner(team_id, auth.uid()));

CREATE POLICY "meta_connections select app admins"
  ON public.meta_connections FOR SELECT TO authenticated
  USING (public.is_admin(auth.uid()));

CREATE POLICY "meta_connections insert individual"
  ON public.meta_connections FOR INSERT TO authenticated
  WITH CHECK (team_id IS NULL AND user_id = auth.uid());

CREATE POLICY "meta_connections insert team owner"
  ON public.meta_connections FOR INSERT TO authenticated
  WITH CHECK (
    team_id IS NOT NULL
    AND user_id = auth.uid()
    AND public.is_owner_of_team(auth.uid(), team_id)
  );

CREATE POLICY "meta_connections update individual owner"
  ON public.meta_connections FOR UPDATE TO authenticated
  USING (team_id IS NULL AND user_id = auth.uid())
  WITH CHECK (team_id IS NULL AND user_id = auth.uid());

CREATE POLICY "meta_connections update team owner"
  ON public.meta_connections FOR UPDATE TO authenticated
  USING (team_id IS NOT NULL AND public.is_owner_of_team(auth.uid(), team_id))
  WITH CHECK (team_id IS NOT NULL AND public.is_owner_of_team(auth.uid(), team_id));

-- Team admins may update but ONLY when allow_team_admin_publishing is already true
-- (they cannot flip the flag themselves; the WITH CHECK enforces it remains true).
CREATE POLICY "meta_connections update team admin when allowed"
  ON public.meta_connections FOR UPDATE TO authenticated
  USING (
    team_id IS NOT NULL
    AND allow_team_admin_publishing = true
    AND public.is_team_owner_or_admin(team_id, auth.uid())
    AND NOT public.is_owner_of_team(auth.uid(), team_id)
  )
  WITH CHECK (
    team_id IS NOT NULL
    AND allow_team_admin_publishing = true
    AND public.is_team_owner_or_admin(team_id, auth.uid())
  );

CREATE POLICY "meta_connections delete individual owner"
  ON public.meta_connections FOR DELETE TO authenticated
  USING (team_id IS NULL AND user_id = auth.uid());

CREATE POLICY "meta_connections delete team owner"
  ON public.meta_connections FOR DELETE TO authenticated
  USING (team_id IS NOT NULL AND public.is_owner_of_team(auth.uid(), team_id));


-- -------------------------------------------------------------------------
-- 2) meta_accounts
-- -------------------------------------------------------------------------
CREATE TABLE public.meta_accounts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  connection_id uuid NOT NULL REFERENCES public.meta_connections(id) ON DELETE CASCADE,
  platform text NOT NULL CHECK (platform IN ('facebook_page','instagram')),
  external_account_id text NOT NULL,
  facebook_page_id text NULL,
  instagram_user_id text NULL,
  account_name text NOT NULL,
  username text NULL,
  profile_picture_url text NULL,
  account_type text NULL,
  tasks text[] NOT NULL DEFAULT '{}',
  can_publish boolean NOT NULL DEFAULT false,
  is_selected boolean NOT NULL DEFAULT false,
  status text NOT NULL DEFAULT 'active'
    CHECK (status IN ('active','permission_missing','revoked','disconnected')),
  last_validated_at timestamptz NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT meta_accounts_unique_destination
    UNIQUE (connection_id, platform, external_account_id)
);

GRANT SELECT, INSERT, UPDATE, DELETE ON public.meta_accounts TO authenticated;
GRANT ALL ON public.meta_accounts TO service_role;

ALTER TABLE public.meta_accounts ENABLE ROW LEVEL SECURITY;

CREATE INDEX idx_meta_accounts_connection ON public.meta_accounts (connection_id);
CREATE INDEX idx_meta_accounts_selected ON public.meta_accounts (connection_id, is_selected) WHERE is_selected = true;

CREATE TRIGGER trg_meta_accounts_updated_at
  BEFORE UPDATE ON public.meta_accounts
  FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();

-- Prevent connection_id change
CREATE OR REPLACE FUNCTION public.meta_accounts_prevent_reparent()
RETURNS trigger LANGUAGE plpgsql SET search_path = public AS $$
BEGIN
  IF NEW.connection_id IS DISTINCT FROM OLD.connection_id THEN
    RAISE EXCEPTION 'Changing connection_id is not permitted' USING ERRCODE = '42501';
  END IF;
  RETURN NEW;
END; $$;

CREATE TRIGGER trg_meta_accounts_prevent_reparent
  BEFORE UPDATE ON public.meta_accounts
  FOR EACH ROW EXECUTE FUNCTION public.meta_accounts_prevent_reparent();

-- Helper: does the caller have read access to the parent connection?
CREATE OR REPLACE FUNCTION public.can_read_meta_connection(_conn_id uuid, _uid uuid)
RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.meta_connections c
    WHERE c.id = _conn_id
      AND (
        (c.team_id IS NULL AND c.user_id = _uid)
        OR (c.team_id IS NOT NULL AND public.is_team_member_or_owner(c.team_id, _uid))
        OR public.is_admin(_uid)
      )
  );
$$;
REVOKE EXECUTE ON FUNCTION public.can_read_meta_connection(uuid, uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.can_read_meta_connection(uuid, uuid) TO authenticated, service_role;

-- Helper: can the caller manage (write) accounts under this connection?
CREATE OR REPLACE FUNCTION public.can_manage_meta_connection(_conn_id uuid, _uid uuid)
RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.meta_connections c
    WHERE c.id = _conn_id
      AND (
        (c.team_id IS NULL AND c.user_id = _uid)
        OR (c.team_id IS NOT NULL AND public.is_owner_of_team(_uid, c.team_id))
        OR (
          c.team_id IS NOT NULL
          AND c.allow_team_admin_publishing = true
          AND public.is_team_owner_or_admin(c.team_id, _uid)
        )
      )
  );
$$;
REVOKE EXECUTE ON FUNCTION public.can_manage_meta_connection(uuid, uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.can_manage_meta_connection(uuid, uuid) TO authenticated, service_role;

CREATE POLICY "meta_accounts select via connection"
  ON public.meta_accounts FOR SELECT TO authenticated
  USING (public.can_read_meta_connection(connection_id, auth.uid()));

CREATE POLICY "meta_accounts insert via connection"
  ON public.meta_accounts FOR INSERT TO authenticated
  WITH CHECK (public.can_manage_meta_connection(connection_id, auth.uid()));

CREATE POLICY "meta_accounts update via connection"
  ON public.meta_accounts FOR UPDATE TO authenticated
  USING (public.can_manage_meta_connection(connection_id, auth.uid()))
  WITH CHECK (public.can_manage_meta_connection(connection_id, auth.uid()));

CREATE POLICY "meta_accounts delete via connection"
  ON public.meta_accounts FOR DELETE TO authenticated
  USING (public.can_manage_meta_connection(connection_id, auth.uid()));


-- -------------------------------------------------------------------------
-- 3) meta_credentials  (server-only)
-- -------------------------------------------------------------------------
CREATE TABLE public.meta_credentials (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  connection_id uuid NOT NULL REFERENCES public.meta_connections(id) ON DELETE CASCADE,
  meta_account_id uuid NULL REFERENCES public.meta_accounts(id) ON DELETE CASCADE,
  credential_kind text NOT NULL CHECK (credential_kind IN ('facebook_user','facebook_page','instagram_user')),
  token_ciphertext text NOT NULL,
  token_iv text NOT NULL,
  encryption_version integer NOT NULL DEFAULT 1,
  token_expires_at timestamptz NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

REVOKE ALL ON public.meta_credentials FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.meta_credentials TO service_role;

ALTER TABLE public.meta_credentials ENABLE ROW LEVEL SECURITY;
-- No policies for authenticated/anon: RLS-deny by default. service_role bypasses RLS.

CREATE INDEX idx_meta_credentials_connection ON public.meta_credentials (connection_id);
CREATE INDEX idx_meta_credentials_account ON public.meta_credentials (meta_account_id) WHERE meta_account_id IS NOT NULL;

CREATE TRIGGER trg_meta_credentials_updated_at
  BEFORE UPDATE ON public.meta_credentials
  FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();


-- -------------------------------------------------------------------------
-- 4) meta_oauth_states  (server-only)
-- -------------------------------------------------------------------------
CREATE TABLE public.meta_oauth_states (
  state_hash text PRIMARY KEY,
  user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  team_id uuid NULL REFERENCES public.teams(id) ON DELETE CASCADE,
  return_path text NOT NULL DEFAULT '/settings'
    CHECK (return_path LIKE '/%' AND return_path NOT LIKE '//%' AND return_path NOT LIKE '%\\%%' ESCAPE '\'),
  expires_at timestamptz NOT NULL,
  used_at timestamptz NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

REVOKE ALL ON public.meta_oauth_states FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.meta_oauth_states TO service_role;

ALTER TABLE public.meta_oauth_states ENABLE ROW LEVEL SECURITY;
-- No client policies.

CREATE INDEX idx_meta_oauth_states_expires ON public.meta_oauth_states (expires_at);

-- Cleanup function for expired OAuth states (service_role only)
CREATE OR REPLACE FUNCTION public.cleanup_expired_meta_oauth_states()
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_count int;
BEGIN
  DELETE FROM public.meta_oauth_states
   WHERE expires_at < now() - interval '1 hour';
  GET DIAGNOSTICS v_count = ROW_COUNT;
  RETURN v_count;
END;
$$;
REVOKE EXECUTE ON FUNCTION public.cleanup_expired_meta_oauth_states() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.cleanup_expired_meta_oauth_states() TO service_role;


-- -------------------------------------------------------------------------
-- 5) social_posts
-- -------------------------------------------------------------------------
CREATE TABLE public.social_posts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  team_id uuid NULL REFERENCES public.teams(id) ON DELETE CASCADE,
  campaign_id uuid NULL REFERENCES public.campaigns(id) ON DELETE SET NULL,
  campaign_asset_id uuid NULL REFERENCES public.campaign_assets(id) ON DELETE SET NULL,
  campaign_asset_image_id uuid NULL REFERENCES public.campaign_asset_images(id) ON DELETE SET NULL,
  title text NULL,
  caption_snapshot text NOT NULL,
  media_bucket text NOT NULL,
  media_path text NOT NULL,
  media_mime_type text NULL,
  ai_generated boolean NOT NULL DEFAULT true,
  scheduled_at timestamptz NOT NULL,
  scheduled_timezone text NOT NULL,
  status text NOT NULL DEFAULT 'draft'
    CHECK (status IN ('draft','scheduled','publishing','partially_published','published','failed','cancelled')),
  created_by uuid NOT NULL REFERENCES public.profiles(id),
  updated_by uuid NULL REFERENCES public.profiles(id),
  last_error text NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  cancelled_at timestamptz NULL,
  published_at timestamptz NULL
);

GRANT SELECT, INSERT, UPDATE, DELETE ON public.social_posts TO authenticated;
GRANT ALL ON public.social_posts TO service_role;

ALTER TABLE public.social_posts ENABLE ROW LEVEL SECURITY;

CREATE INDEX idx_social_posts_user ON public.social_posts (user_id);
CREATE INDEX idx_social_posts_team ON public.social_posts (team_id) WHERE team_id IS NOT NULL;
CREATE INDEX idx_social_posts_status_scheduled ON public.social_posts (status, scheduled_at);
CREATE INDEX idx_social_posts_campaign ON public.social_posts (campaign_id) WHERE campaign_id IS NOT NULL;

CREATE TRIGGER trg_social_posts_updated_at
  BEFORE UPDATE ON public.social_posts
  FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();

-- Prevent tenant boundary / snapshot mutation and status regression via client updates
CREATE OR REPLACE FUNCTION public.social_posts_guard_update()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public
AS $$
BEGIN
  IF NEW.user_id IS DISTINCT FROM OLD.user_id THEN
    RAISE EXCEPTION 'Changing user_id is not permitted' USING ERRCODE = '42501';
  END IF;
  IF NEW.team_id IS DISTINCT FROM OLD.team_id THEN
    RAISE EXCEPTION 'Changing team_id is not permitted' USING ERRCODE = '42501';
  END IF;
  IF NEW.created_by IS DISTINCT FROM OLD.created_by THEN
    RAISE EXCEPTION 'Changing created_by is not permitted' USING ERRCODE = '42501';
  END IF;

  -- Terminal states cannot be revived through non-service updates.
  IF OLD.status IN ('published','cancelled')
     AND NEW.status <> OLD.status
     AND current_setting('role', true) <> 'service_role' THEN
    RAISE EXCEPTION 'Cannot change status of a % post' , OLD.status USING ERRCODE = '42501';
  END IF;

  RETURN NEW;
END;
$$;

CREATE TRIGGER trg_social_posts_guard_update
  BEFORE UPDATE ON public.social_posts
  FOR EACH ROW EXECUTE FUNCTION public.social_posts_guard_update();

-- Access helpers scoped to social_posts
CREATE OR REPLACE FUNCTION public.can_read_social_post(_post_id uuid, _uid uuid)
RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.social_posts p
    WHERE p.id = _post_id
      AND (
        (p.team_id IS NULL AND p.user_id = _uid)
        OR (p.team_id IS NOT NULL AND public.is_team_member_or_owner(p.team_id, _uid))
        OR public.is_admin(_uid)
      )
  );
$$;
REVOKE EXECUTE ON FUNCTION public.can_read_social_post(uuid, uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.can_read_social_post(uuid, uuid) TO authenticated, service_role;

CREATE OR REPLACE FUNCTION public.can_manage_social_post(_post_id uuid, _uid uuid)
RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.social_posts p
    LEFT JOIN public.meta_connections c ON c.team_id = p.team_id
    WHERE p.id = _post_id
      AND (
        (p.team_id IS NULL AND p.user_id = _uid)
        OR (p.team_id IS NOT NULL AND public.is_owner_of_team(_uid, p.team_id))
        OR (
          p.team_id IS NOT NULL
          AND public.is_team_owner_or_admin(p.team_id, _uid)
          AND EXISTS (
            SELECT 1 FROM public.meta_connections mc
            WHERE mc.team_id = p.team_id
              AND mc.allow_team_admin_publishing = true
              AND mc.status = 'active'
          )
        )
      )
  );
$$;
REVOKE EXECUTE ON FUNCTION public.can_manage_social_post(uuid, uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.can_manage_social_post(uuid, uuid) TO authenticated, service_role;

-- SELECT
CREATE POLICY "social_posts select individual"
  ON public.social_posts FOR SELECT TO authenticated
  USING (team_id IS NULL AND user_id = auth.uid());

CREATE POLICY "social_posts select team member"
  ON public.social_posts FOR SELECT TO authenticated
  USING (team_id IS NOT NULL AND public.is_team_member_or_owner(team_id, auth.uid()));

CREATE POLICY "social_posts select admin"
  ON public.social_posts FOR SELECT TO authenticated
  USING (public.is_admin(auth.uid()));

-- INSERT: individual owner
CREATE POLICY "social_posts insert individual"
  ON public.social_posts FOR INSERT TO authenticated
  WITH CHECK (
    team_id IS NULL
    AND user_id = auth.uid()
    AND created_by = auth.uid()
  );

-- INSERT: team owner
CREATE POLICY "social_posts insert team owner"
  ON public.social_posts FOR INSERT TO authenticated
  WITH CHECK (
    team_id IS NOT NULL
    AND created_by = auth.uid()
    AND public.is_owner_of_team(auth.uid(), team_id)
  );

-- INSERT: team admin when admin publishing enabled on an active team connection
CREATE POLICY "social_posts insert team admin when allowed"
  ON public.social_posts FOR INSERT TO authenticated
  WITH CHECK (
    team_id IS NOT NULL
    AND created_by = auth.uid()
    AND public.is_team_owner_or_admin(team_id, auth.uid())
    AND EXISTS (
      SELECT 1 FROM public.meta_connections mc
      WHERE mc.team_id = social_posts.team_id
        AND mc.allow_team_admin_publishing = true
        AND mc.status = 'active'
    )
  );

-- UPDATE: individual owner
CREATE POLICY "social_posts update individual"
  ON public.social_posts FOR UPDATE TO authenticated
  USING (team_id IS NULL AND user_id = auth.uid())
  WITH CHECK (team_id IS NULL AND user_id = auth.uid());

-- UPDATE: team owner
CREATE POLICY "social_posts update team owner"
  ON public.social_posts FOR UPDATE TO authenticated
  USING (team_id IS NOT NULL AND public.is_owner_of_team(auth.uid(), team_id))
  WITH CHECK (team_id IS NOT NULL AND public.is_owner_of_team(auth.uid(), team_id));

-- UPDATE: team admin when allowed
CREATE POLICY "social_posts update team admin when allowed"
  ON public.social_posts FOR UPDATE TO authenticated
  USING (
    team_id IS NOT NULL
    AND public.is_team_owner_or_admin(team_id, auth.uid())
    AND EXISTS (
      SELECT 1 FROM public.meta_connections mc
      WHERE mc.team_id = social_posts.team_id
        AND mc.allow_team_admin_publishing = true
        AND mc.status = 'active'
    )
  )
  WITH CHECK (
    team_id IS NOT NULL
    AND public.is_team_owner_or_admin(team_id, auth.uid())
  );

-- DELETE: only individual owner or team owner (admins cannot hard-delete)
CREATE POLICY "social_posts delete individual"
  ON public.social_posts FOR DELETE TO authenticated
  USING (team_id IS NULL AND user_id = auth.uid());

CREATE POLICY "social_posts delete team owner"
  ON public.social_posts FOR DELETE TO authenticated
  USING (team_id IS NOT NULL AND public.is_owner_of_team(auth.uid(), team_id));


-- -------------------------------------------------------------------------
-- 6) social_post_targets
-- -------------------------------------------------------------------------
CREATE TABLE public.social_post_targets (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  social_post_id uuid NOT NULL REFERENCES public.social_posts(id) ON DELETE CASCADE,
  meta_account_id uuid NOT NULL REFERENCES public.meta_accounts(id) ON DELETE RESTRICT,
  platform text NOT NULL CHECK (platform IN ('facebook_page','instagram')),
  caption_override text NULL,
  status text NOT NULL DEFAULT 'scheduled'
    CHECK (status IN ('scheduled','publishing','published','retry_wait','failed','cancelled')),
  idempotency_key text NOT NULL UNIQUE,
  attempt_count integer NOT NULL DEFAULT 0,
  max_attempts integer NOT NULL DEFAULT 5,
  next_attempt_at timestamptz NOT NULL DEFAULT now(),
  locked_at timestamptz NULL,
  locked_by text NULL,
  instagram_container_id text NULL,
  external_post_id text NULL,
  external_permalink text NULL,
  meta_error_code integer NULL,
  meta_error_subcode integer NULL,
  last_error text NULL,
  published_at timestamptz NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

GRANT SELECT, INSERT, UPDATE, DELETE ON public.social_post_targets TO authenticated;
GRANT ALL ON public.social_post_targets TO service_role;

ALTER TABLE public.social_post_targets ENABLE ROW LEVEL SECURITY;

CREATE INDEX idx_social_post_targets_post ON public.social_post_targets (social_post_id);
CREATE INDEX idx_social_post_targets_due
  ON public.social_post_targets (status, next_attempt_at)
  WHERE status IN ('scheduled','retry_wait');
CREATE INDEX idx_social_post_targets_lock
  ON public.social_post_targets (locked_at)
  WHERE locked_at IS NOT NULL;

CREATE TRIGGER trg_social_post_targets_updated_at
  BEFORE UPDATE ON public.social_post_targets
  FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();

-- Prevent client-side revival of terminal states and reparenting
CREATE OR REPLACE FUNCTION public.social_post_targets_guard_update()
RETURNS trigger LANGUAGE plpgsql SET search_path = public AS $$
BEGIN
  IF NEW.social_post_id IS DISTINCT FROM OLD.social_post_id THEN
    RAISE EXCEPTION 'Changing social_post_id is not permitted' USING ERRCODE = '42501';
  END IF;
  IF NEW.meta_account_id IS DISTINCT FROM OLD.meta_account_id THEN
    RAISE EXCEPTION 'Changing meta_account_id is not permitted' USING ERRCODE = '42501';
  END IF;
  IF NEW.idempotency_key IS DISTINCT FROM OLD.idempotency_key THEN
    RAISE EXCEPTION 'Changing idempotency_key is not permitted' USING ERRCODE = '42501';
  END IF;
  IF OLD.status IN ('published','cancelled')
     AND NEW.status <> OLD.status
     AND current_setting('role', true) <> 'service_role' THEN
    RAISE EXCEPTION 'Cannot change status of a % target', OLD.status USING ERRCODE = '42501';
  END IF;
  RETURN NEW;
END; $$;

CREATE TRIGGER trg_social_post_targets_guard_update
  BEFORE UPDATE ON public.social_post_targets
  FOR EACH ROW EXECUTE FUNCTION public.social_post_targets_guard_update();

-- RLS: read/write scoped through parent post ownership
CREATE POLICY "social_post_targets select via post"
  ON public.social_post_targets FOR SELECT TO authenticated
  USING (public.can_read_social_post(social_post_id, auth.uid()));

CREATE POLICY "social_post_targets insert via post"
  ON public.social_post_targets FOR INSERT TO authenticated
  WITH CHECK (public.can_manage_social_post(social_post_id, auth.uid()));

CREATE POLICY "social_post_targets update via post"
  ON public.social_post_targets FOR UPDATE TO authenticated
  USING (public.can_manage_social_post(social_post_id, auth.uid()))
  WITH CHECK (public.can_manage_social_post(social_post_id, auth.uid()));

CREATE POLICY "social_post_targets delete via post"
  ON public.social_post_targets FOR DELETE TO authenticated
  USING (public.can_manage_social_post(social_post_id, auth.uid()));


-- -------------------------------------------------------------------------
-- 7) social_publish_attempts
-- -------------------------------------------------------------------------
CREATE TABLE public.social_publish_attempts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  target_id uuid NOT NULL REFERENCES public.social_post_targets(id) ON DELETE CASCADE,
  attempt_number integer NOT NULL,
  started_at timestamptz NOT NULL DEFAULT now(),
  completed_at timestamptz NULL,
  outcome text NULL CHECK (outcome IN ('succeeded','retry','failed')),
  http_status integer NULL,
  meta_error_code integer NULL,
  meta_error_subcode integer NULL,
  message text NULL,
  metadata jsonb NOT NULL DEFAULT '{}',
  created_at timestamptz NOT NULL DEFAULT now()
);

GRANT SELECT ON public.social_publish_attempts TO authenticated;
GRANT ALL ON public.social_publish_attempts TO service_role;

ALTER TABLE public.social_publish_attempts ENABLE ROW LEVEL SECURITY;

CREATE INDEX idx_social_publish_attempts_target ON public.social_publish_attempts (target_id, attempt_number);

-- Read-only via parent post. No client write policies.
CREATE POLICY "social_publish_attempts select via target"
  ON public.social_publish_attempts FOR SELECT TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.social_post_targets t
      WHERE t.id = target_id
        AND public.can_read_social_post(t.social_post_id, auth.uid())
    )
  );


-- -------------------------------------------------------------------------
-- 8) meta_data_deletion_requests (server-only)
-- -------------------------------------------------------------------------
CREATE TABLE public.meta_data_deletion_requests (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  confirmation_code_hash text NOT NULL UNIQUE,
  meta_user_id text NULL,
  status text NOT NULL DEFAULT 'pending'
    CHECK (status IN ('pending','processing','completed','failed')),
  requested_at timestamptz NOT NULL DEFAULT now(),
  completed_at timestamptz NULL,
  updated_at timestamptz NOT NULL DEFAULT now(),
  error_message text NULL
);

REVOKE ALL ON public.meta_data_deletion_requests FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.meta_data_deletion_requests TO service_role;

ALTER TABLE public.meta_data_deletion_requests ENABLE ROW LEVEL SECURITY;
-- No client policies.

CREATE INDEX idx_meta_data_deletion_status ON public.meta_data_deletion_requests (status);

CREATE TRIGGER trg_meta_data_deletion_updated_at
  BEFORE UPDATE ON public.meta_data_deletion_requests
  FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();


-- -------------------------------------------------------------------------
-- Parent status reconciliation trigger on social_post_targets
-- -------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.reconcile_social_post_status()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_post_id uuid;
  v_total int;
  v_published int;
  v_failed int;
  v_cancelled int;
  v_terminal int;
  v_publishing int;
  v_current_status text;
  v_new_status text;
  v_now timestamptz := now();
BEGIN
  v_post_id := COALESCE(NEW.social_post_id, OLD.social_post_id);
  IF v_post_id IS NULL THEN
    RETURN COALESCE(NEW, OLD);
  END IF;

  SELECT
    count(*)::int,
    count(*) FILTER (WHERE status = 'published')::int,
    count(*) FILTER (WHERE status = 'failed')::int,
    count(*) FILTER (WHERE status = 'cancelled')::int,
    count(*) FILTER (WHERE status IN ('published','failed','cancelled'))::int,
    count(*) FILTER (WHERE status = 'publishing')::int
  INTO v_total, v_published, v_failed, v_cancelled, v_terminal, v_publishing
  FROM public.social_post_targets
  WHERE social_post_id = v_post_id;

  IF v_total = 0 THEN
    RETURN COALESCE(NEW, OLD);
  END IF;

  SELECT status INTO v_current_status FROM public.social_posts WHERE id = v_post_id;

  -- Never overwrite a published or cancelled parent (protects successful state)
  IF v_current_status IN ('published','cancelled') THEN
    RETURN COALESCE(NEW, OLD);
  END IF;

  IF v_terminal = v_total THEN
    IF v_published = v_total THEN
      v_new_status := 'published';
    ELSIF v_cancelled = v_total THEN
      v_new_status := 'cancelled';
    ELSIF v_published = 0 AND v_failed > 0 THEN
      v_new_status := 'failed';
    ELSIF v_published > 0 THEN
      v_new_status := 'partially_published';
    ELSE
      v_new_status := v_current_status;
    END IF;
  ELSIF v_publishing > 0 THEN
    v_new_status := 'publishing';
  ELSE
    v_new_status := v_current_status;
  END IF;

  IF v_new_status IS NOT NULL AND v_new_status <> v_current_status THEN
    UPDATE public.social_posts
       SET status = v_new_status,
           published_at = CASE WHEN v_new_status IN ('published','partially_published')
                               THEN COALESCE(published_at, v_now) ELSE published_at END,
           cancelled_at = CASE WHEN v_new_status = 'cancelled'
                               THEN COALESCE(cancelled_at, v_now) ELSE cancelled_at END,
           updated_at = v_now
     WHERE id = v_post_id;
  END IF;

  RETURN COALESCE(NEW, OLD);
END;
$$;

CREATE TRIGGER trg_social_post_targets_reconcile
  AFTER INSERT OR UPDATE OF status OR DELETE ON public.social_post_targets
  FOR EACH ROW EXECUTE FUNCTION public.reconcile_social_post_status();


-- -------------------------------------------------------------------------
-- Atomic worker claim function (service_role only)
-- -------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.claim_due_social_targets(worker_id text, batch_size integer)
RETURNS SETOF public.social_post_targets
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_limit int := LEAST(GREATEST(COALESCE(batch_size, 1), 1), 25);
  v_stale_lock interval := interval '5 minutes';
BEGIN
  RETURN QUERY
  WITH candidates AS (
    SELECT t.id
      FROM public.social_post_targets t
      JOIN public.social_posts p ON p.id = t.social_post_id
      JOIN public.meta_accounts a ON a.id = t.meta_account_id
      JOIN public.meta_connections c ON c.id = a.connection_id
     WHERE (
        (t.status IN ('scheduled','retry_wait') AND t.next_attempt_at <= now())
        OR
        (t.status = 'publishing' AND t.locked_at IS NOT NULL AND t.locked_at < now() - v_stale_lock)
       )
       AND p.status IN ('scheduled','publishing','partially_published')
       AND a.is_selected = true
       AND a.status = 'active'
       AND c.status = 'active'
     ORDER BY t.next_attempt_at ASC
     FOR UPDATE OF t SKIP LOCKED
     LIMIT v_limit
  )
  UPDATE public.social_post_targets t
     SET status = 'publishing',
         locked_at = now(),
         locked_by = worker_id,
         attempt_count = t.attempt_count + 1,
         updated_at = now()
   FROM candidates
   WHERE t.id = candidates.id
  RETURNING t.*;
END;
$$;

REVOKE EXECUTE ON FUNCTION public.claim_due_social_targets(text, integer) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.claim_due_social_targets(text, integer) TO service_role;
