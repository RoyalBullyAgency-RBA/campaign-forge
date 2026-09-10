-- Allow team owners to view profiles of their active team members
CREATE POLICY "Team owners can view member profiles"
ON public.profiles
FOR SELECT
USING (public.is_team_owner_of_member(auth.uid(), id));

-- Allow team members to view the team owner's profile (for "viewing X's products" banner)
CREATE POLICY "Team members can view team owner profile"
ON public.profiles
FOR SELECT
USING (public.is_active_member_of_owner(auth.uid(), id));