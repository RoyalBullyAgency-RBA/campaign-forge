REVOKE EXECUTE ON FUNCTION public.admin_create_team_product(uuid, jsonb) FROM PUBLIC, anon;
REVOKE EXECUTE ON FUNCTION public.admin_join_team(uuid) FROM PUBLIC, anon;
REVOKE EXECUTE ON FUNCTION public.admin_leave_team(uuid) FROM PUBLIC, anon;
REVOKE EXECUTE ON FUNCTION public.promote_team_member(uuid, uuid) FROM PUBLIC, anon;
REVOKE EXECUTE ON FUNCTION public.demote_team_member(uuid, uuid) FROM PUBLIC, anon;
REVOKE EXECUTE ON FUNCTION public.get_team_member_ids(uuid) FROM PUBLIC, anon;

GRANT EXECUTE ON FUNCTION public.admin_create_team_product(uuid, jsonb) TO authenticated;
GRANT EXECUTE ON FUNCTION public.admin_join_team(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.admin_leave_team(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.promote_team_member(uuid, uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.demote_team_member(uuid, uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.get_team_member_ids(uuid) TO authenticated;