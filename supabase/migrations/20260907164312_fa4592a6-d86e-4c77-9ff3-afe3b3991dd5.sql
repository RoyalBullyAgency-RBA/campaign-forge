-- Keep people_profile_access_status in sync with the pin, and forbid changing
-- the pinned version once generation has produced assets.
CREATE OR REPLACE FUNCTION public.campaigns_guard_people_profile_pin()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
DECLARE
  v_asset_count integer;
BEGIN
  IF TG_OP = 'INSERT' THEN
    IF NEW.people_profile_version_id IS NULL THEN
      NEW.people_profile_access_status := 'not_selected';
    ELSE
      NEW.people_profile_access_status := 'active';
    END IF;
    RETURN NEW;
  END IF;

  IF NEW.people_profile_version_id IS NOT DISTINCT FROM OLD.people_profile_version_id THEN
    RETURN NEW;
  END IF;

  SELECT count(*) INTO v_asset_count
  FROM public.campaign_assets WHERE campaign_id = NEW.id;

  IF v_asset_count > 0 OR OLD.status NOT IN ('draft') THEN
    RAISE EXCEPTION 'The People Profile cannot be changed after generation has begun';
  END IF;

  IF NEW.people_profile_version_id IS NULL THEN
    NEW.people_profile_access_status := 'not_selected';
  ELSE
    NEW.people_profile_access_status := 'active';
  END IF;

  RETURN NEW;
END; $$;

REVOKE ALL ON FUNCTION public.campaigns_guard_people_profile_pin() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS campaigns_guard_people_profile_pin ON public.campaigns;
CREATE TRIGGER campaigns_guard_people_profile_pin
  BEFORE INSERT OR UPDATE ON public.campaigns
  FOR EACH ROW EXECUTE FUNCTION public.campaigns_guard_people_profile_pin();

-- Explicit, validated way for the app to pin / repin / clear a profile version.
CREATE OR REPLACE FUNCTION public.campaign_set_people_profile_version(
  p_campaign_id uuid,
  p_version_id uuid
)
RETURNS public.campaigns
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
DECLARE
  v_campaign public.campaigns;
BEGIN
  SELECT * INTO v_campaign FROM public.campaigns WHERE id = p_campaign_id;
  IF v_campaign.id IS NULL THEN
    RAISE EXCEPTION 'Campaign not found';
  END IF;
  IF v_campaign.user_id <> auth.uid() THEN
    RAISE EXCEPTION 'Not authorized to change this campaign';
  END IF;

  UPDATE public.campaigns
     SET people_profile_version_id = p_version_id,
         updated_at = now()
   WHERE id = p_campaign_id
  RETURNING * INTO v_campaign;

  RETURN v_campaign;
END; $$;

REVOKE ALL ON FUNCTION public.campaign_set_people_profile_version(uuid, uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.campaign_set_people_profile_version(uuid, uuid) TO authenticated;