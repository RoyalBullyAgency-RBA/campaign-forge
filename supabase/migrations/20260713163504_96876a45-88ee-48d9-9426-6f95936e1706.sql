
-- Restrict trigger-only and worker-only functions added in Phase 2
REVOKE EXECUTE ON FUNCTION public.meta_connections_validate_team_owner() FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.meta_connections_prevent_tenant_change() FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.meta_accounts_prevent_reparent() FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.social_posts_guard_update() FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.social_post_targets_guard_update() FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.reconcile_social_post_status() FROM PUBLIC, anon, authenticated;
