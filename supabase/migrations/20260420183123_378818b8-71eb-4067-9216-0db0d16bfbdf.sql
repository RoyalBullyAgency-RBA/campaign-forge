-- 1. NEW TABLES

CREATE TABLE public.teams (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name TEXT NOT NULL,
  owner_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  max_members INTEGER NOT NULL DEFAULT 10,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
ALTER TABLE public.teams ENABLE ROW LEVEL SECURITY;
CREATE TRIGGER set_teams_updated_at
  BEFORE UPDATE ON public.teams
  FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();

CREATE TABLE public.team_members (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  team_id UUID NOT NULL REFERENCES public.teams(id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  invited_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active')),
  joined_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE(team_id, user_id)
);
ALTER TABLE public.team_members ENABLE ROW LEVEL SECURITY;

CREATE TABLE public.team_invitations (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  team_id UUID NOT NULL REFERENCES public.teams(id) ON DELETE CASCADE,
  email TEXT NOT NULL,
  token UUID NOT NULL DEFAULT gen_random_uuid() UNIQUE,
  invited_by UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  status TEXT NOT NULL DEFAULT 'pending'
    CHECK (status IN ('pending', 'accepted', 'cancelled', 'expired')),
  expires_at TIMESTAMPTZ NOT NULL DEFAULT (NOW() + INTERVAL '7 days'),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
ALTER TABLE public.team_invitations ENABLE ROW LEVEL SECURITY;

CREATE TABLE public.asset_shares (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  shared_by UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  shared_with UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  resource_type TEXT NOT NULL CHECK (resource_type IN ('avatar', 'campaign')),
  resource_id UUID NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE(shared_with, resource_type, resource_id)
);
ALTER TABLE public.asset_shares ENABLE ROW LEVEL SECURITY;

CREATE TABLE public.notifications (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  type TEXT NOT NULL,
  title TEXT NOT NULL,
  message TEXT,
  data JSONB NOT NULL DEFAULT '{}'::jsonb,
  read BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
ALTER TABLE public.notifications ENABLE ROW LEVEL SECURITY;

-- 2. MODIFY profiles
ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS active_team_id UUID
  REFERENCES public.teams(id) ON DELETE SET NULL;

ALTER TABLE public.profiles
  ALTER COLUMN notification_preferences
  SET DEFAULT '{"campaign_complete": true, "campaign_failed": true, "weekly_summary": false, "team_member_campaign": true, "team_member_avatar": true, "team_asset_shared": true, "team_invitation": true}'::jsonb;

-- 3. RLS POLICIES — NEW TABLES

-- teams
CREATE POLICY "teams_select" ON public.teams FOR SELECT USING (
  auth.uid() = owner_id
  OR EXISTS (
    SELECT 1 FROM public.team_members
    WHERE team_id = teams.id AND user_id = auth.uid() AND status = 'active'
  )
);
CREATE POLICY "teams_insert" ON public.teams FOR INSERT
  WITH CHECK (auth.uid() = owner_id);
CREATE POLICY "teams_update" ON public.teams FOR UPDATE
  USING (auth.uid() = owner_id);
CREATE POLICY "teams_delete" ON public.teams FOR DELETE
  USING (auth.uid() = owner_id);

-- team_members
CREATE POLICY "team_members_select" ON public.team_members FOR SELECT USING (
  user_id = auth.uid()
  OR EXISTS (SELECT 1 FROM public.teams
    WHERE id = team_members.team_id AND owner_id = auth.uid())
);
CREATE POLICY "team_members_insert" ON public.team_members FOR INSERT
  WITH CHECK (EXISTS (SELECT 1 FROM public.teams
    WHERE id = team_id AND owner_id = auth.uid()));
CREATE POLICY "team_members_update" ON public.team_members FOR UPDATE
  USING (EXISTS (SELECT 1 FROM public.teams
    WHERE id = team_members.team_id AND owner_id = auth.uid()));
CREATE POLICY "team_members_delete" ON public.team_members FOR DELETE USING (
  user_id = auth.uid()
  OR EXISTS (SELECT 1 FROM public.teams
    WHERE id = team_members.team_id AND owner_id = auth.uid())
);

-- team_invitations
CREATE POLICY "team_invitations_select" ON public.team_invitations FOR SELECT
  USING (EXISTS (SELECT 1 FROM public.teams
    WHERE id = team_invitations.team_id AND owner_id = auth.uid()));
CREATE POLICY "team_invitations_insert" ON public.team_invitations FOR INSERT
  WITH CHECK (EXISTS (SELECT 1 FROM public.teams
    WHERE id = team_id AND owner_id = auth.uid()));
CREATE POLICY "team_invitations_update" ON public.team_invitations FOR UPDATE
  USING (EXISTS (SELECT 1 FROM public.teams
    WHERE id = team_invitations.team_id AND owner_id = auth.uid()));

-- asset_shares
CREATE POLICY "asset_shares_select" ON public.asset_shares FOR SELECT
  USING (shared_by = auth.uid() OR shared_with = auth.uid());
CREATE POLICY "asset_shares_insert" ON public.asset_shares FOR INSERT
  WITH CHECK (shared_by = auth.uid());
CREATE POLICY "asset_shares_delete" ON public.asset_shares FOR DELETE
  USING (shared_by = auth.uid());

-- notifications
CREATE POLICY "notifications_select" ON public.notifications FOR SELECT
  USING (user_id = auth.uid());
CREATE POLICY "notifications_update" ON public.notifications FOR UPDATE
  USING (user_id = auth.uid());
CREATE POLICY "notifications_delete" ON public.notifications FOR DELETE
  USING (user_id = auth.uid());

-- 4. UPDATE EXISTING RLS POLICIES

-- avatars
DROP POLICY IF EXISTS "Users can view their own avatars" ON public.avatars;
DROP POLICY IF EXISTS "Users can view own avatars" ON public.avatars;
DROP POLICY IF EXISTS "avatars_select" ON public.avatars;

CREATE POLICY "avatars_select" ON public.avatars FOR SELECT USING (
  auth.uid() = user_id
  OR is_admin(auth.uid())
  OR EXISTS (
    SELECT 1 FROM public.team_members tm
    JOIN public.teams t ON t.id = tm.team_id
    WHERE t.owner_id = auth.uid()
      AND tm.user_id = avatars.user_id
      AND tm.status = 'active'
  )
  OR EXISTS (
    SELECT 1 FROM public.asset_shares
    WHERE shared_with = auth.uid()
      AND resource_type = 'avatar'
      AND resource_id = avatars.id
  )
);

-- campaigns
DROP POLICY IF EXISTS "Users can view their own campaigns" ON public.campaigns;
DROP POLICY IF EXISTS "Users can view own campaigns" ON public.campaigns;
DROP POLICY IF EXISTS "campaigns_select" ON public.campaigns;

CREATE POLICY "campaigns_select" ON public.campaigns FOR SELECT USING (
  auth.uid() = user_id
  OR is_admin(auth.uid())
  OR EXISTS (
    SELECT 1 FROM public.team_members tm
    JOIN public.teams t ON t.id = tm.team_id
    WHERE t.owner_id = auth.uid()
      AND tm.user_id = campaigns.user_id
      AND tm.status = 'active'
  )
  OR EXISTS (
    SELECT 1 FROM public.asset_shares
    WHERE shared_with = auth.uid()
      AND resource_type = 'campaign'
      AND resource_id = campaigns.id
  )
);

-- products
DROP POLICY IF EXISTS "Users can view their own products" ON public.products;
DROP POLICY IF EXISTS "Users can view own products" ON public.products;
DROP POLICY IF EXISTS "products_select" ON public.products;

CREATE POLICY "products_select" ON public.products FOR SELECT USING (
  auth.uid() = user_id
  OR is_admin(auth.uid())
  OR EXISTS (
    SELECT 1 FROM public.team_members tm
    JOIN public.teams t ON t.id = tm.team_id
    WHERE tm.user_id = auth.uid()
      AND t.owner_id = products.user_id
      AND tm.status = 'active'
  )
);

-- 5. HELPER FUNCTIONS

CREATE OR REPLACE FUNCTION public.get_team_member_ids(p_team_id UUID)
RETURNS TABLE(user_id UUID)
LANGUAGE sql SECURITY DEFINER
SET search_path = public
AS $$
  SELECT tm.user_id FROM public.team_members tm
  WHERE tm.team_id = p_team_id AND tm.status = 'active';
$$;

CREATE OR REPLACE FUNCTION public.get_invitation_preview(p_token UUID)
RETURNS TABLE(
  team_name TEXT, inviter_name TEXT, email TEXT,
  expires_at TIMESTAMPTZ, status TEXT
)
LANGUAGE sql SECURITY DEFINER
SET search_path = public
AS $$
  SELECT t.name, p.full_name, ti.email, ti.expires_at, ti.status
  FROM public.team_invitations ti
  JOIN public.teams t ON t.id = ti.team_id
  JOIN public.profiles p ON p.id = ti.invited_by
  WHERE ti.token = p_token;
$$;

GRANT EXECUTE ON FUNCTION public.get_invitation_preview(UUID) TO anon;

-- 6. NOTIFICATION TRIGGERS

CREATE OR REPLACE FUNCTION public.notify_owner_on_avatar_create()
RETURNS TRIGGER LANGUAGE plpgsql SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_owner_id UUID;
  v_member_name TEXT;
BEGIN
  SELECT t.owner_id INTO v_owner_id
  FROM public.team_members tm
  JOIN public.teams t ON t.id = tm.team_id
  WHERE tm.user_id = NEW.user_id AND tm.status = 'active'
  LIMIT 1;

  IF v_owner_id IS NOT NULL AND v_owner_id != NEW.user_id THEN
    SELECT full_name INTO v_member_name
    FROM public.profiles WHERE id = NEW.user_id;
    INSERT INTO public.notifications (user_id, type, title, message, data)
    VALUES (v_owner_id, 'member_avatar_created', 'New Avatar Created',
      v_member_name || ' created a new avatar: ' || NEW.name,
      jsonb_build_object('avatar_id', NEW.id, 'member_id', NEW.user_id));
  END IF;
  RETURN NEW;
END; $$;

CREATE TRIGGER on_avatar_created
  AFTER INSERT ON public.avatars FOR EACH ROW
  EXECUTE FUNCTION public.notify_owner_on_avatar_create();

CREATE OR REPLACE FUNCTION public.notify_owner_on_campaign_complete()
RETURNS TRIGGER LANGUAGE plpgsql SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_owner_id UUID;
  v_member_name TEXT;
BEGIN
  IF NEW.status = 'completed' AND OLD.status != 'completed' THEN
    SELECT t.owner_id INTO v_owner_id
    FROM public.team_members tm
    JOIN public.teams t ON t.id = tm.team_id
    WHERE tm.user_id = NEW.user_id AND tm.status = 'active'
    LIMIT 1;

    IF v_owner_id IS NOT NULL AND v_owner_id != NEW.user_id THEN
      SELECT full_name INTO v_member_name
      FROM public.profiles WHERE id = NEW.user_id;
      INSERT INTO public.notifications (user_id, type, title, message, data)
      VALUES (v_owner_id, 'member_campaign_complete', 'Campaign Completed',
        v_member_name || ' completed campaign: ' || NEW.name,
        jsonb_build_object('campaign_id', NEW.id, 'member_id', NEW.user_id));
    END IF;
  END IF;
  RETURN NEW;
END; $$;

CREATE TRIGGER on_campaign_completed
  AFTER UPDATE ON public.campaigns FOR EACH ROW
  EXECUTE FUNCTION public.notify_owner_on_campaign_complete();

CREATE OR REPLACE FUNCTION public.notify_on_asset_share()
RETURNS TRIGGER LANGUAGE plpgsql SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_sharer_name TEXT;
  v_resource_name TEXT;
BEGIN
  SELECT full_name INTO v_sharer_name
  FROM public.profiles WHERE id = NEW.shared_by;

  IF NEW.resource_type = 'avatar' THEN
    SELECT name INTO v_resource_name FROM public.avatars WHERE id = NEW.resource_id;
  ELSIF NEW.resource_type = 'campaign' THEN
    SELECT name INTO v_resource_name FROM public.campaigns WHERE id = NEW.resource_id;
  END IF;

  INSERT INTO public.notifications (user_id, type, title, message, data)
  VALUES (
    NEW.shared_with,
    'asset_shared',
    INITCAP(NEW.resource_type) || ' Shared With You',
    v_sharer_name || ' shared a ' || NEW.resource_type
      || ' with you: ' || COALESCE(v_resource_name, ''),
    jsonb_build_object(
      'resource_type', NEW.resource_type,
      'resource_id', NEW.resource_id)
  );
  RETURN NEW;
END; $$;

CREATE TRIGGER on_asset_shared
  AFTER INSERT ON public.asset_shares FOR EACH ROW
  EXECUTE FUNCTION public.notify_on_asset_share();