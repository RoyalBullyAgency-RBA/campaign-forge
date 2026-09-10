-- Notify team members when the team owner creates a product
CREATE OR REPLACE FUNCTION public.notify_members_on_owner_product_create()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_team RECORD;
  v_member RECORD;
  v_owner_name TEXT;
BEGIN
  -- Find team where this user is owner
  SELECT id, name INTO v_team FROM public.teams WHERE owner_id = NEW.user_id LIMIT 1;
  IF v_team.id IS NULL THEN
    RETURN NEW;
  END IF;

  SELECT full_name INTO v_owner_name FROM public.profiles WHERE id = NEW.user_id;

  FOR v_member IN
    SELECT user_id FROM public.team_members
    WHERE team_id = v_team.id AND status = 'active' AND user_id != NEW.user_id
  LOOP
    INSERT INTO public.notifications (user_id, type, title, message, data)
    VALUES (
      v_member.user_id,
      'owner_product_created',
      'New Product Available',
      COALESCE(v_owner_name, 'Team owner') || ' added a new product: ' || NEW.name,
      jsonb_build_object('product_id', NEW.id, 'owner_id', NEW.user_id)
    );
  END LOOP;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS on_owner_product_created ON public.products;
CREATE TRIGGER on_owner_product_created
  AFTER INSERT ON public.products
  FOR EACH ROW
  EXECUTE FUNCTION public.notify_members_on_owner_product_create();

-- Notify team members when the team owner creates an avatar
CREATE OR REPLACE FUNCTION public.notify_members_on_owner_avatar_create()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_team RECORD;
  v_member RECORD;
  v_owner_name TEXT;
BEGIN
  SELECT id, name INTO v_team FROM public.teams WHERE owner_id = NEW.user_id LIMIT 1;
  IF v_team.id IS NULL THEN
    RETURN NEW;
  END IF;

  SELECT full_name INTO v_owner_name FROM public.profiles WHERE id = NEW.user_id;

  FOR v_member IN
    SELECT user_id FROM public.team_members
    WHERE team_id = v_team.id AND status = 'active' AND user_id != NEW.user_id
  LOOP
    INSERT INTO public.notifications (user_id, type, title, message, data)
    VALUES (
      v_member.user_id,
      'owner_avatar_created',
      'New Avatar Available',
      COALESCE(v_owner_name, 'Team owner') || ' added a new avatar: ' || NEW.name,
      jsonb_build_object('avatar_id', NEW.id, 'owner_id', NEW.user_id)
    );
  END LOOP;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS on_owner_avatar_created ON public.avatars;
CREATE TRIGGER on_owner_avatar_created
  AFTER INSERT ON public.avatars
  FOR EACH ROW
  EXECUTE FUNCTION public.notify_members_on_owner_avatar_create();

-- Notify team members when the team owner's campaign completes
CREATE OR REPLACE FUNCTION public.notify_members_on_owner_campaign_complete()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_team RECORD;
  v_member RECORD;
  v_owner_name TEXT;
BEGIN
  IF NEW.status != 'completed' OR OLD.status = 'completed' THEN
    RETURN NEW;
  END IF;

  SELECT id, name INTO v_team FROM public.teams WHERE owner_id = NEW.user_id LIMIT 1;
  IF v_team.id IS NULL THEN
    RETURN NEW;
  END IF;

  SELECT full_name INTO v_owner_name FROM public.profiles WHERE id = NEW.user_id;

  FOR v_member IN
    SELECT user_id FROM public.team_members
    WHERE team_id = v_team.id AND status = 'active' AND user_id != NEW.user_id
  LOOP
    INSERT INTO public.notifications (user_id, type, title, message, data)
    VALUES (
      v_member.user_id,
      'owner_campaign_complete',
      'New Campaign Available',
      COALESCE(v_owner_name, 'Team owner') || ' completed a new campaign: ' || NEW.name,
      jsonb_build_object('campaign_id', NEW.id, 'owner_id', NEW.user_id)
    );
  END LOOP;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS on_owner_campaign_completed ON public.campaigns;
CREATE TRIGGER on_owner_campaign_completed
  AFTER UPDATE ON public.campaigns
  FOR EACH ROW
  EXECUTE FUNCTION public.notify_members_on_owner_campaign_complete();