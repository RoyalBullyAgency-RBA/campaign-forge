-- 1) Brand assets: replace blanket authenticated read with ownership/team/admin scoping
DROP POLICY IF EXISTS "brand_assets_read_authenticated" ON storage.objects;

CREATE POLICY "brand_assets_read_scoped"
ON storage.objects
FOR SELECT
TO authenticated
USING (
  bucket_id = 'brand-assets'
  AND (
    (auth.uid())::text = (storage.foldername(name))[1]
    OR public.is_admin(auth.uid())
    OR public.is_team_owner_or_admin_of_member(auth.uid(), ((storage.foldername(name))[1])::uuid)
  )
);

-- 2) Remove anon EXECUTE on state-changing / data-returning team RPCs.
--    Boolean RLS helper functions keep their grants because policies evaluate them.
REVOKE EXECUTE ON FUNCTION public.admin_create_team_product(uuid, jsonb) FROM anon;
REVOKE EXECUTE ON FUNCTION public.admin_join_team(uuid) FROM anon;
REVOKE EXECUTE ON FUNCTION public.admin_leave_team(uuid) FROM anon;
REVOKE EXECUTE ON FUNCTION public.promote_team_member(uuid, uuid) FROM anon;
REVOKE EXECUTE ON FUNCTION public.demote_team_member(uuid, uuid) FROM anon;
REVOKE EXECUTE ON FUNCTION public.get_team_member_ids(uuid) FROM anon;

-- 3) Trigger-only functions must never be directly callable through the API.
REVOKE ALL ON FUNCTION public.brand_kits_enforce_single_default() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.sync_saved_asset_image() FROM PUBLIC, anon, authenticated;