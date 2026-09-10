
-- 1) Prevent role / id self-escalation on profiles via trigger
CREATE OR REPLACE FUNCTION public.prevent_profile_privilege_escalation()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  -- Admins can change anything
  IF public.is_admin(auth.uid()) THEN
    RETURN NEW;
  END IF;
  -- Non-admins cannot change role or id
  IF NEW.role IS DISTINCT FROM OLD.role THEN
    RAISE EXCEPTION 'Changing role is not permitted' USING ERRCODE = '42501';
  END IF;
  IF NEW.id IS DISTINCT FROM OLD.id THEN
    RAISE EXCEPTION 'Changing id is not permitted' USING ERRCODE = '42501';
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS profiles_prevent_privilege_escalation ON public.profiles;
CREATE TRIGGER profiles_prevent_privilege_escalation
BEFORE UPDATE ON public.profiles
FOR EACH ROW EXECUTE FUNCTION public.prevent_profile_privilege_escalation();

-- 2) ai_prompts: remove publicly-readable policy. Service role bypasses RLS, so edge functions still work.
DROP POLICY IF EXISTS "Service can read prompts" ON public.ai_prompts;

-- 3) Storage: remove public read of custom-asset images (client uses signed URLs).
DROP POLICY IF EXISTS "Public can read custom-asset images" ON storage.objects;

-- 4) Storage: remove broad listing on profile-media. Bucket is public, so getPublicUrl still works for display.
DROP POLICY IF EXISTS "Anyone can view profile media" ON storage.objects;

-- 5) activity_logs: let users read their own logs
CREATE POLICY "Users can view their own activity logs"
ON public.activity_logs
FOR SELECT
TO authenticated
USING (auth.uid() = actor_user_id OR auth.uid() = subject_user_id);

-- 6) Lock down SECURITY DEFINER functions: revoke EXECUTE from anon (and authenticated for internal-only)
-- Trigger functions (never called via API)
REVOKE EXECUTE ON FUNCTION public.handle_new_user() FROM anon, authenticated, PUBLIC;
REVOKE EXECUTE ON FUNCTION public.update_updated_at_column() FROM anon, authenticated, PUBLIC;
REVOKE EXECUTE ON FUNCTION public.clear_active_team_on_member_removal() FROM anon, authenticated, PUBLIC;
REVOKE EXECUTE ON FUNCTION public.enforce_max_campaigns_per_user() FROM anon, authenticated, PUBLIC;
REVOKE EXECUTE ON FUNCTION public.notify_owner_on_avatar_create() FROM anon, authenticated, PUBLIC;
REVOKE EXECUTE ON FUNCTION public.notify_owner_on_campaign_complete() FROM anon, authenticated, PUBLIC;
REVOKE EXECUTE ON FUNCTION public.notify_members_on_owner_avatar_create() FROM anon, authenticated, PUBLIC;
REVOKE EXECUTE ON FUNCTION public.notify_members_on_owner_campaign_complete() FROM anon, authenticated, PUBLIC;
REVOKE EXECUTE ON FUNCTION public.notify_members_on_owner_product_create() FROM anon, authenticated, PUBLIC;
REVOKE EXECUTE ON FUNCTION public.notify_on_asset_share() FROM anon, authenticated, PUBLIC;
REVOKE EXECUTE ON FUNCTION public.prevent_profile_privilege_escalation() FROM anon, authenticated, PUBLIC;

-- Internal worker function (service role only)
REVOKE EXECUTE ON FUNCTION public.pick_next_job(text) FROM anon, authenticated, PUBLIC;

-- Anon-callable functions: revoke from anon where not needed (still callable by authenticated)
REVOKE EXECUTE ON FUNCTION public.admin_create_team_product(uuid, jsonb) FROM anon;
REVOKE EXECUTE ON FUNCTION public.admin_join_team(uuid) FROM anon;
REVOKE EXECUTE ON FUNCTION public.admin_leave_team(uuid) FROM anon;
REVOKE EXECUTE ON FUNCTION public.transfer_team_ownership(uuid, uuid) FROM anon;
REVOKE EXECUTE ON FUNCTION public.get_team_member_ids(uuid) FROM anon;
REVOKE EXECUTE ON FUNCTION public.is_admin(uuid) FROM anon;
REVOKE EXECUTE ON FUNCTION public.is_owner_of_team(uuid, uuid) FROM anon;
REVOKE EXECUTE ON FUNCTION public.is_active_member_of_team(uuid, uuid) FROM anon;
REVOKE EXECUTE ON FUNCTION public.is_team_owner_of_member(uuid, uuid) FROM anon;
REVOKE EXECUTE ON FUNCTION public.is_active_member_of_owner(uuid, uuid) FROM anon;
-- Note: get_invitation_preview and get_public_app_setting must remain anon-callable (used pre-login).
