
-- 1) Add role column to team_members
ALTER TABLE public.team_members
  ADD COLUMN IF NOT EXISTS role text NOT NULL DEFAULT 'member';

ALTER TABLE public.team_members
  DROP CONSTRAINT IF EXISTS team_members_role_check;
ALTER TABLE public.team_members
  ADD CONSTRAINT team_members_role_check CHECK (role IN ('member','admin'));

-- 2) Helper functions
CREATE OR REPLACE FUNCTION public.is_team_admin_of_member(_admin_uid uuid, _member_uid uuid)
RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.team_members tm_admin
    JOIN public.team_members tm_member
      ON tm_member.team_id = tm_admin.team_id
    WHERE tm_admin.user_id = _admin_uid
      AND tm_admin.status = 'active'
      AND tm_admin.role = 'admin'
      AND tm_member.user_id = _member_uid
      AND tm_member.status = 'active'
  )
  OR EXISTS (
    -- admin viewing the team owner's own resources
    SELECT 1
    FROM public.team_members tm_admin
    JOIN public.teams t ON t.id = tm_admin.team_id
    WHERE tm_admin.user_id = _admin_uid
      AND tm_admin.status = 'active'
      AND tm_admin.role = 'admin'
      AND t.owner_id = _member_uid
  );
$$;

CREATE OR REPLACE FUNCTION public.is_team_owner_or_admin_of_member(_actor_uid uuid, _member_uid uuid)
RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public
AS $$
  SELECT public.is_team_owner_of_member(_actor_uid, _member_uid)
      OR public.is_team_admin_of_member(_actor_uid, _member_uid);
$$;

CREATE OR REPLACE FUNCTION public.is_team_owner_or_admin(_team_id uuid, _actor_uid uuid)
RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public
AS $$
  SELECT EXISTS (SELECT 1 FROM public.teams WHERE id = _team_id AND owner_id = _actor_uid)
  OR EXISTS (
    SELECT 1 FROM public.team_members
    WHERE team_id = _team_id
      AND user_id = _actor_uid
      AND status = 'active'
      AND role = 'admin'
  );
$$;

CREATE OR REPLACE FUNCTION public.is_team_member_or_owner(_team_id uuid, _actor_uid uuid)
RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public
AS $$
  SELECT EXISTS (SELECT 1 FROM public.teams WHERE id = _team_id AND owner_id = _actor_uid)
  OR EXISTS (
    SELECT 1 FROM public.team_members
    WHERE team_id = _team_id
      AND user_id = _actor_uid
      AND status = 'active'
  );
$$;

REVOKE EXECUTE ON FUNCTION public.is_team_admin_of_member(uuid, uuid) FROM anon;
REVOKE EXECUTE ON FUNCTION public.is_team_owner_or_admin_of_member(uuid, uuid) FROM anon;
REVOKE EXECUTE ON FUNCTION public.is_team_owner_or_admin(uuid, uuid) FROM anon;
REVOKE EXECUTE ON FUNCTION public.is_team_member_or_owner(uuid, uuid) FROM anon;

-- 3) Promote / demote RPCs (owner-only)
CREATE OR REPLACE FUNCTION public.promote_team_member(p_team_id uuid, p_member_user_id uuid)
RETURNS public.team_members
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public
AS $$
DECLARE
  v_caller uuid := auth.uid();
  v_team public.teams;
  v_row public.team_members;
BEGIN
  IF v_caller IS NULL THEN RAISE EXCEPTION 'Not authenticated'; END IF;
  SELECT * INTO v_team FROM public.teams WHERE id = p_team_id;
  IF v_team.id IS NULL THEN RAISE EXCEPTION 'Team not found'; END IF;
  IF v_team.owner_id <> v_caller THEN
    RAISE EXCEPTION 'Only the team owner can promote members';
  END IF;
  IF p_member_user_id = v_team.owner_id THEN
    RAISE EXCEPTION 'Cannot change owner role';
  END IF;
  UPDATE public.team_members
     SET role = 'admin'
   WHERE team_id = p_team_id
     AND user_id = p_member_user_id
     AND status = 'active'
  RETURNING * INTO v_row;
  IF v_row.id IS NULL THEN
    RAISE EXCEPTION 'Active member not found';
  END IF;
  RETURN v_row;
END; $$;

CREATE OR REPLACE FUNCTION public.demote_team_member(p_team_id uuid, p_member_user_id uuid)
RETURNS public.team_members
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public
AS $$
DECLARE
  v_caller uuid := auth.uid();
  v_team public.teams;
  v_row public.team_members;
BEGIN
  IF v_caller IS NULL THEN RAISE EXCEPTION 'Not authenticated'; END IF;
  SELECT * INTO v_team FROM public.teams WHERE id = p_team_id;
  IF v_team.id IS NULL THEN RAISE EXCEPTION 'Team not found'; END IF;
  IF v_team.owner_id <> v_caller THEN
    RAISE EXCEPTION 'Only the team owner can demote admins';
  END IF;
  IF p_member_user_id = v_team.owner_id THEN
    RAISE EXCEPTION 'Cannot change owner role';
  END IF;
  UPDATE public.team_members
     SET role = 'member'
   WHERE team_id = p_team_id
     AND user_id = p_member_user_id
     AND status = 'active'
  RETURNING * INTO v_row;
  IF v_row.id IS NULL THEN
    RAISE EXCEPTION 'Active member not found';
  END IF;
  RETURN v_row;
END; $$;

REVOKE EXECUTE ON FUNCTION public.promote_team_member(uuid, uuid) FROM anon;
REVOKE EXECUTE ON FUNCTION public.demote_team_member(uuid, uuid) FROM anon;
GRANT EXECUTE ON FUNCTION public.promote_team_member(uuid, uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.demote_team_member(uuid, uuid) TO authenticated;

-- 4) Update RLS SELECT policies to grant team admins the same visibility as owners

-- avatars
DROP POLICY IF EXISTS "avatars_select" ON public.avatars;
CREATE POLICY "avatars_select" ON public.avatars
FOR SELECT USING (
  auth.uid() = user_id
  OR is_admin(auth.uid())
  OR is_team_owner_or_admin_of_member(auth.uid(), user_id)
  OR EXISTS (
    SELECT 1 FROM asset_shares
    WHERE shared_with = auth.uid()
      AND resource_type = 'avatar'
      AND resource_id = avatars.id
  )
);

-- products: extend so admins also see member-owned products (not just owner-owned)
DROP POLICY IF EXISTS "products_select" ON public.products;
CREATE POLICY "products_select" ON public.products
FOR SELECT USING (
  auth.uid() = user_id
  OR is_admin(auth.uid())
  OR is_active_member_of_owner(auth.uid(), user_id)
  OR is_team_owner_or_admin_of_member(auth.uid(), user_id)
);

-- campaigns
DROP POLICY IF EXISTS "campaigns_select" ON public.campaigns;
CREATE POLICY "campaigns_select" ON public.campaigns
FOR SELECT USING (
  auth.uid() = user_id
  OR is_admin(auth.uid())
  OR is_team_owner_or_admin_of_member(auth.uid(), user_id)
  OR EXISTS (
    SELECT 1 FROM asset_shares
    WHERE shared_with = auth.uid()
      AND resource_type = 'campaign'
      AND resource_id = campaigns.id
  )
);

-- campaign_assets
DROP POLICY IF EXISTS "campaign_assets_select" ON public.campaign_assets;
CREATE POLICY "campaign_assets_select" ON public.campaign_assets
FOR SELECT USING (
  EXISTS (
    SELECT 1 FROM campaigns c
    WHERE c.id = campaign_assets.campaign_id
      AND (
        c.user_id = auth.uid()
        OR is_admin(auth.uid())
        OR is_team_owner_or_admin_of_member(auth.uid(), c.user_id)
        OR EXISTS (
          SELECT 1 FROM asset_shares s
          WHERE s.shared_with = auth.uid()
            AND s.resource_type = 'campaign'
            AND s.resource_id = c.id
        )
      )
  )
);

-- campaign_asset_images
DROP POLICY IF EXISTS "campaign_asset_images_select" ON public.campaign_asset_images;
CREATE POLICY "campaign_asset_images_select" ON public.campaign_asset_images
FOR SELECT USING (
  EXISTS (
    SELECT 1 FROM campaigns c
    WHERE c.id = campaign_asset_images.campaign_id
      AND (
        c.user_id = auth.uid()
        OR is_admin(auth.uid())
        OR is_team_owner_or_admin_of_member(auth.uid(), c.user_id)
        OR EXISTS (
          SELECT 1 FROM asset_shares s
          WHERE s.shared_with = auth.uid()
            AND s.resource_type = 'campaign'
            AND s.resource_id = c.id
        )
      )
  )
);

-- campaign_asset_versions
DROP POLICY IF EXISTS "campaign_asset_versions_select" ON public.campaign_asset_versions;
CREATE POLICY "campaign_asset_versions_select" ON public.campaign_asset_versions
FOR SELECT USING (
  EXISTS (
    SELECT 1 FROM campaigns c
    WHERE c.id = campaign_asset_versions.campaign_id
      AND (
        c.user_id = auth.uid()
        OR is_admin(auth.uid())
        OR is_team_owner_or_admin_of_member(auth.uid(), c.user_id)
      )
  )
);

-- campaign_inputs
DROP POLICY IF EXISTS "campaign_inputs_select" ON public.campaign_inputs;
CREATE POLICY "campaign_inputs_select" ON public.campaign_inputs
FOR SELECT USING (
  auth.uid() = user_id
  OR is_admin(auth.uid())
  OR EXISTS (
    SELECT 1 FROM campaigns c
    WHERE c.id = campaign_inputs.campaign_id
      AND is_team_owner_or_admin_of_member(auth.uid(), c.user_id)
  )
);

-- custom_assets
DROP POLICY IF EXISTS "custom_assets_select" ON public.custom_assets;
CREATE POLICY "custom_assets_select" ON public.custom_assets
FOR SELECT USING (
  auth.uid() = user_id
  OR is_admin(auth.uid())
  OR is_team_owner_or_admin_of_member(auth.uid(), user_id)
);

-- chat_conversations
DROP POLICY IF EXISTS "chat_conversations_select" ON public.chat_conversations;
CREATE POLICY "chat_conversations_select" ON public.chat_conversations
FOR SELECT USING (
  auth.uid() = user_id
  OR is_admin(auth.uid())
  OR EXISTS (
    SELECT 1 FROM campaigns c
    WHERE c.id = chat_conversations.campaign_id
      AND is_team_owner_or_admin_of_member(auth.uid(), c.user_id)
  )
);
