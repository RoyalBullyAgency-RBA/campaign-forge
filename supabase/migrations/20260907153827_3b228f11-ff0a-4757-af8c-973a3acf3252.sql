REVOKE ALL ON FUNCTION public.people_profile_versions_immutable() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.people_profile_files_immutable() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.people_profile_connections_guard_update() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.people_profiles_guard_update() FROM PUBLIC, anon, authenticated;