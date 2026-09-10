CREATE OR REPLACE FUNCTION public.transfer_team_ownership(p_team_id uuid, p_new_owner_id uuid)
RETURNS public.teams
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_caller uuid := auth.uid();
  v_current_owner uuid;
  v_team public.teams;
BEGIN
  IF v_caller IS NULL THEN
    RAISE EXCEPTION 'Not authenticated';
  END IF;
  IF p_new_owner_id = v_caller THEN
    RAISE EXCEPTION 'Cannot transfer ownership to yourself';
  END IF;

  SELECT owner_id INTO v_current_owner
  FROM public.teams
  WHERE id = p_team_id
  FOR UPDATE;

  IF v_current_owner IS NULL THEN
    RAISE EXCEPTION 'Team not found';
  END IF;
  IF v_current_owner <> v_caller THEN
    RAISE EXCEPTION 'Only the current team owner can transfer ownership';
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM public.team_members
    WHERE team_id = p_team_id
      AND user_id = p_new_owner_id
      AND status = 'active'
  ) THEN
    RAISE EXCEPTION 'New owner must be an active member of the team';
  END IF;

  UPDATE public.teams
     SET owner_id = p_new_owner_id,
         updated_at = now()
   WHERE id = p_team_id
  RETURNING * INTO v_team;

  DELETE FROM public.team_members
   WHERE team_id = p_team_id
     AND user_id = p_new_owner_id;

  -- Add previous owner as active member (update if a row already exists)
  IF EXISTS (
    SELECT 1 FROM public.team_members
    WHERE team_id = p_team_id AND user_id = v_caller
  ) THEN
    UPDATE public.team_members
       SET status = 'active', invited_by = p_new_owner_id
     WHERE team_id = p_team_id AND user_id = v_caller;
  ELSE
    INSERT INTO public.team_members (team_id, user_id, invited_by, status)
    VALUES (p_team_id, v_caller, p_new_owner_id, 'active');
  END IF;

  RETURN v_team;
END;
$$;