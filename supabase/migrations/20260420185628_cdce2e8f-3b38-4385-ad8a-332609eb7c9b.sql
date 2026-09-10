-- Fix infinite recursion in team_members RLS by using SECURITY DEFINER helpers
-- The avatars/campaigns/products SELECT policies reference team_members which references teams,
-- and teams policies reference team_members back, causing recursion.

-- Helper: check if current user is the owner of the team a given user belongs to (active)
CREATE OR REPLACE FUNCTION public.is_team_owner_of_member(_owner_id uuid, _member_user_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.team_members tm
    JOIN public.teams t ON t.id = tm.team_id
    WHERE t.owner_id = _owner_id
      AND tm.user_id = _member_user_id
      AND tm.status = 'active'
  );
$$;

-- Helper: check if current user is an active member of the team owned by _owner_user_id
CREATE OR REPLACE FUNCTION public.is_active_member_of_owner(_member_id uuid, _owner_user_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.team_members tm
    JOIN public.teams t ON t.id = tm.team_id
    WHERE tm.user_id = _member_id
      AND t.owner_id = _owner_user_id
      AND tm.status = 'active'
  );
$$;

-- Helper: is the given user the owner of the given team
CREATE OR REPLACE FUNCTION public.is_owner_of_team(_user_id uuid, _team_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (SELECT 1 FROM public.teams WHERE id = _team_id AND owner_id = _user_id);
$$;

-- Helper: is the given user an active member of the given team
CREATE OR REPLACE FUNCTION public.is_active_member_of_team(_user_id uuid, _team_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.team_members
    WHERE team_id = _team_id AND user_id = _user_id AND status = 'active'
  );
$$;

-- ===== Rebuild teams policies =====
DROP POLICY IF EXISTS teams_select ON public.teams;
DROP POLICY IF EXISTS teams_insert ON public.teams;
DROP POLICY IF EXISTS teams_update ON public.teams;
DROP POLICY IF EXISTS teams_delete ON public.teams;

CREATE POLICY teams_select ON public.teams FOR SELECT
  USING (auth.uid() = owner_id OR public.is_active_member_of_team(auth.uid(), id));

CREATE POLICY teams_insert ON public.teams FOR INSERT
  WITH CHECK (auth.uid() = owner_id);

CREATE POLICY teams_update ON public.teams FOR UPDATE
  USING (auth.uid() = owner_id);

CREATE POLICY teams_delete ON public.teams FOR DELETE
  USING (auth.uid() = owner_id);

-- ===== Rebuild team_members policies =====
DROP POLICY IF EXISTS team_members_select ON public.team_members;
DROP POLICY IF EXISTS team_members_insert ON public.team_members;
DROP POLICY IF EXISTS team_members_update ON public.team_members;
DROP POLICY IF EXISTS team_members_delete ON public.team_members;

CREATE POLICY team_members_select ON public.team_members FOR SELECT
  USING (user_id = auth.uid() OR public.is_owner_of_team(auth.uid(), team_id));

CREATE POLICY team_members_insert ON public.team_members FOR INSERT
  WITH CHECK (public.is_owner_of_team(auth.uid(), team_id));

CREATE POLICY team_members_update ON public.team_members FOR UPDATE
  USING (public.is_owner_of_team(auth.uid(), team_id));

CREATE POLICY team_members_delete ON public.team_members FOR DELETE
  USING (user_id = auth.uid() OR public.is_owner_of_team(auth.uid(), team_id));

-- ===== Rebuild team_invitations policies =====
DROP POLICY IF EXISTS team_invitations_select ON public.team_invitations;
DROP POLICY IF EXISTS team_invitations_insert ON public.team_invitations;
DROP POLICY IF EXISTS team_invitations_update ON public.team_invitations;

CREATE POLICY team_invitations_select ON public.team_invitations FOR SELECT
  USING (public.is_owner_of_team(auth.uid(), team_id));

CREATE POLICY team_invitations_insert ON public.team_invitations FOR INSERT
  WITH CHECK (public.is_owner_of_team(auth.uid(), team_id));

CREATE POLICY team_invitations_update ON public.team_invitations FOR UPDATE
  USING (public.is_owner_of_team(auth.uid(), team_id));

-- ===== Rebuild avatars SELECT policy =====
DROP POLICY IF EXISTS avatars_select ON public.avatars;

CREATE POLICY avatars_select ON public.avatars FOR SELECT
  USING (
    auth.uid() = user_id
    OR public.is_admin(auth.uid())
    OR public.is_team_owner_of_member(auth.uid(), user_id)
    OR EXISTS (
      SELECT 1 FROM public.asset_shares
      WHERE shared_with = auth.uid()
        AND resource_type = 'avatar'
        AND resource_id = avatars.id
    )
  );

-- ===== Rebuild campaigns SELECT policy =====
DROP POLICY IF EXISTS campaigns_select ON public.campaigns;

CREATE POLICY campaigns_select ON public.campaigns FOR SELECT
  USING (
    auth.uid() = user_id
    OR public.is_admin(auth.uid())
    OR public.is_team_owner_of_member(auth.uid(), user_id)
    OR EXISTS (
      SELECT 1 FROM public.asset_shares
      WHERE shared_with = auth.uid()
        AND resource_type = 'campaign'
        AND resource_id = campaigns.id
    )
  );

-- ===== Rebuild products SELECT policy =====
DROP POLICY IF EXISTS products_select ON public.products;

CREATE POLICY products_select ON public.products FOR SELECT
  USING (
    auth.uid() = user_id
    OR public.is_admin(auth.uid())
    OR public.is_active_member_of_owner(auth.uid(), user_id)
  );