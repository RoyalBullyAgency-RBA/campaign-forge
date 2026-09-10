REVOKE ALL ON public.people_profile_purge_objects FROM anon, authenticated, PUBLIC;
REVOKE ALL ON public.people_profile_revocation_events FROM anon, authenticated, PUBLIC;
GRANT SELECT ON public.people_profile_revocation_events TO authenticated;
GRANT ALL ON public.people_profile_purge_objects TO service_role;
GRANT ALL ON public.people_profile_revocation_events TO service_role;