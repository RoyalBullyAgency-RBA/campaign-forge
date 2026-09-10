
-- 1. Distinguish admin support joins
ALTER TABLE public.team_members
  ADD COLUMN IF NOT EXISTS join_source text NOT NULL DEFAULT 'invite';

-- Ensure uniqueness so admin re-join is idempotent
CREATE UNIQUE INDEX IF NOT EXISTS team_members_team_user_unique
  ON public.team_members (team_id, user_id);

-- 2. Admin RLS: view all teams and team_members
CREATE POLICY "Admins can view all teams"
  ON public.teams FOR SELECT
  USING (public.is_admin(auth.uid()));

CREATE POLICY "Admins can view all team members"
  ON public.team_members FOR SELECT
  USING (public.is_admin(auth.uid()));

-- 3. admin_join_team
CREATE OR REPLACE FUNCTION public.admin_join_team(p_team_id uuid)
RETURNS public.team_members
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_caller uuid := auth.uid();
  v_team public.teams;
  v_row public.team_members;
BEGIN
  IF v_caller IS NULL THEN
    RAISE EXCEPTION 'Not authenticated';
  END IF;
  IF NOT public.is_admin(v_caller) THEN
    RAISE EXCEPTION 'Only admins can join teams in support mode';
  END IF;

  SELECT * INTO v_team FROM public.teams WHERE id = p_team_id;
  IF v_team.id IS NULL THEN
    RAISE EXCEPTION 'Team not found';
  END IF;

  IF v_team.owner_id = v_caller THEN
    RAISE EXCEPTION 'Caller is already the team owner';
  END IF;

  -- Upsert membership idempotently
  IF EXISTS (SELECT 1 FROM public.team_members WHERE team_id = p_team_id AND user_id = v_caller) THEN
    UPDATE public.team_members
       SET status = 'active',
           join_source = 'admin_support',
           invited_by = COALESCE(invited_by, v_caller)
     WHERE team_id = p_team_id AND user_id = v_caller
    RETURNING * INTO v_row;
  ELSE
    INSERT INTO public.team_members (team_id, user_id, invited_by, status, join_source)
    VALUES (p_team_id, v_caller, v_caller, 'active', 'admin_support')
    RETURNING * INTO v_row;
  END IF;

  RETURN v_row;
END;
$$;

-- 4. admin_leave_team
CREATE OR REPLACE FUNCTION public.admin_leave_team(p_team_id uuid)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_caller uuid := auth.uid();
  v_team public.teams;
BEGIN
  IF v_caller IS NULL THEN
    RAISE EXCEPTION 'Not authenticated';
  END IF;
  IF NOT public.is_admin(v_caller) THEN
    RAISE EXCEPTION 'Only admins can use admin_leave_team';
  END IF;

  SELECT * INTO v_team FROM public.teams WHERE id = p_team_id;
  IF v_team.id IS NULL THEN
    RAISE EXCEPTION 'Team not found';
  END IF;

  -- Never affect team owner
  IF v_team.owner_id = v_caller THEN
    RAISE EXCEPTION 'Owner cannot leave their own team via admin_leave_team';
  END IF;

  -- Idempotent delete of only the admin's own row
  DELETE FROM public.team_members
   WHERE team_id = p_team_id
     AND user_id = v_caller
     AND join_source = 'admin_support';

  -- Clear active_team_id if pointing here
  UPDATE public.profiles
     SET active_team_id = NULL
   WHERE id = v_caller
     AND active_team_id = p_team_id;
END;
$$;

-- 5. admin_create_team_product
CREATE OR REPLACE FUNCTION public.admin_create_team_product(
  p_team_id uuid,
  p_payload jsonb
)
RETURNS public.products
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_caller uuid := auth.uid();
  v_team public.teams;
  v_product public.products;
BEGIN
  IF v_caller IS NULL THEN
    RAISE EXCEPTION 'Not authenticated';
  END IF;
  IF NOT public.is_admin(v_caller) THEN
    RAISE EXCEPTION 'Only admins can create products for a team';
  END IF;

  SELECT * INTO v_team FROM public.teams WHERE id = p_team_id;
  IF v_team.id IS NULL THEN
    RAISE EXCEPTION 'Team not found';
  END IF;

  IF (p_payload->>'name') IS NULL OR length(trim(p_payload->>'name')) = 0 THEN
    RAISE EXCEPTION 'Product name is required';
  END IF;

  INSERT INTO public.products (
    user_id, name, category, description,
    key_features, benefits,
    pricing, usp, offer_details, brand_voice, call_to_action, notes
  ) VALUES (
    v_team.owner_id,
    p_payload->>'name',
    NULLIF(p_payload->>'category',''),
    COALESCE(p_payload->>'description',''),
    COALESCE(p_payload->'key_features','[]'::jsonb),
    COALESCE(p_payload->'benefits','[]'::jsonb),
    NULLIF(p_payload->>'pricing',''),
    NULLIF(p_payload->>'usp',''),
    NULLIF(p_payload->>'offer_details',''),
    NULLIF(p_payload->>'brand_voice',''),
    NULLIF(p_payload->>'call_to_action',''),
    NULLIF(p_payload->>'notes','')
  )
  RETURNING * INTO v_product;

  INSERT INTO public.activity_logs (actor_user_id, entity_type, entity_id, action, metadata)
  VALUES (
    v_caller, 'product', v_product.id, 'admin_created_team_product',
    jsonb_build_object('team_id', p_team_id, 'team_owner_id', v_team.owner_id)
  );

  RETURN v_product;
END;
$$;
