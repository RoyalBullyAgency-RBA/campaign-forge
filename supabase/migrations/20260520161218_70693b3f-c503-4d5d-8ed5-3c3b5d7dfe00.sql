CREATE OR REPLACE FUNCTION public.get_public_app_setting(p_key text)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_value jsonb;
BEGIN
  IF p_key NOT IN ('maintenance_mode', 'app_name', 'support_email') THEN
    RAISE EXCEPTION 'Setting % is not publicly readable', p_key USING ERRCODE = '42501';
  END IF;
  SELECT value INTO v_value FROM public.app_settings WHERE key = p_key;
  RETURN v_value;
END;
$function$;

INSERT INTO public.app_settings (key, value)
VALUES ('support_email', '"Francis@anchor-software.com"'::jsonb)
ON CONFLICT (key) DO NOTHING;