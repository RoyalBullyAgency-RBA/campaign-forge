REVOKE INSERT, UPDATE, DELETE, TRUNCATE, REFERENCES, TRIGGER ON public.people_profile_connections FROM anon, authenticated, PUBLIC;
REVOKE INSERT, UPDATE, DELETE, TRUNCATE, REFERENCES, TRIGGER ON public.people_profiles FROM anon, authenticated, PUBLIC;
REVOKE INSERT, UPDATE, DELETE, TRUNCATE, REFERENCES, TRIGGER ON public.people_profile_versions FROM anon, authenticated, PUBLIC;
REVOKE INSERT, UPDATE, DELETE, TRUNCATE, REFERENCES, TRIGGER ON public.people_profile_files FROM anon, authenticated, PUBLIC;
REVOKE SELECT ON public.people_profile_connections FROM anon;
REVOKE SELECT ON public.people_profiles FROM anon;
REVOKE SELECT ON public.people_profile_versions FROM anon;
REVOKE SELECT ON public.people_profile_files FROM anon;