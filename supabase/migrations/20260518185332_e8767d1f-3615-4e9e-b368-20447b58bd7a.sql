-- Public read-only access for whitelisted app_settings keys (e.g. maintenance_mode, app_name)
CREATE OR REPLACE FUNCTION public.get_public_app_setting(p_key text)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_value jsonb;
BEGIN
  IF p_key NOT IN ('maintenance_mode', 'app_name') THEN
    RAISE EXCEPTION 'Setting % is not publicly readable', p_key USING ERRCODE = '42501';
  END IF;
  SELECT value INTO v_value FROM public.app_settings WHERE key = p_key;
  RETURN v_value;
END;
$$;

GRANT EXECUTE ON FUNCTION public.get_public_app_setting(text) TO anon, authenticated;

-- Enforce max_campaigns_per_user on the backend via a BEFORE INSERT trigger
CREATE OR REPLACE FUNCTION public.enforce_max_campaigns_per_user()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_limit int;
  v_setting jsonb;
  v_count int;
  v_is_admin boolean;
BEGIN
  -- Admins are exempt
  SELECT public.is_admin(NEW.user_id) INTO v_is_admin;
  IF v_is_admin THEN
    RETURN NEW;
  END IF;

  SELECT value INTO v_setting FROM public.app_settings WHERE key = 'max_campaigns_per_user';

  -- Accept either a raw number or { "value": N }
  IF v_setting IS NULL THEN
    v_limit := NULL;
  ELSIF jsonb_typeof(v_setting) = 'number' THEN
    v_limit := (v_setting)::text::int;
  ELSIF jsonb_typeof(v_setting) = 'object' AND v_setting ? 'value' THEN
    BEGIN
      v_limit := (v_setting->>'value')::int;
    EXCEPTION WHEN others THEN
      v_limit := NULL;
    END;
  ELSE
    v_limit := NULL;
  END IF;

  IF v_limit IS NULL OR v_limit <= 0 THEN
    RETURN NEW; -- no limit configured
  END IF;

  SELECT count(*) INTO v_count
  FROM public.campaigns
  WHERE user_id = NEW.user_id;

  IF v_count >= v_limit THEN
    RAISE EXCEPTION 'Campaign limit reached (% of %). Contact an administrator to raise the limit.', v_count, v_limit
      USING ERRCODE = 'check_violation';
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS enforce_max_campaigns_per_user_trg ON public.campaigns;
CREATE TRIGGER enforce_max_campaigns_per_user_trg
  BEFORE INSERT ON public.campaigns
  FOR EACH ROW EXECUTE FUNCTION public.enforce_max_campaigns_per_user();