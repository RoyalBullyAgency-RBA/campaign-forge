-- Allow generic team invitations (no specific email)
ALTER TABLE public.team_invitations ALTER COLUMN email DROP NOT NULL;

-- Update the preview RPC so it returns NULL email for generic invites
CREATE OR REPLACE FUNCTION public.get_invitation_preview(p_token uuid)
 RETURNS TABLE(team_name text, inviter_name text, email text, expires_at timestamp with time zone, status text)
 LANGUAGE sql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  SELECT t.name, p.full_name, ti.email, ti.expires_at, ti.status
  FROM public.team_invitations ti
  JOIN public.teams t ON t.id = ti.team_id
  JOIN public.profiles p ON p.id = ti.invited_by
  WHERE ti.token = p_token;
$function$;