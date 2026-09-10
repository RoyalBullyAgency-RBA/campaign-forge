-- avatar_files: allow team owner/admin of the entity owner to manage
DROP POLICY IF EXISTS avatar_files_insert ON public.avatar_files;
CREATE POLICY avatar_files_insert ON public.avatar_files FOR INSERT TO authenticated
WITH CHECK (
  auth.uid() = user_id
  AND EXISTS (
    SELECT 1 FROM public.avatars a
    WHERE a.id = avatar_files.avatar_id
      AND (a.user_id = auth.uid() OR public.is_team_owner_or_admin_of_member(auth.uid(), a.user_id))
  )
);

DROP POLICY IF EXISTS avatar_files_update_own ON public.avatar_files;
CREATE POLICY avatar_files_update_own ON public.avatar_files FOR UPDATE TO authenticated
USING (auth.uid() = user_id OR public.is_team_owner_or_admin_of_member(auth.uid(), user_id))
WITH CHECK (auth.uid() = user_id OR public.is_team_owner_or_admin_of_member(auth.uid(), user_id));

DROP POLICY IF EXISTS avatar_files_delete ON public.avatar_files;
CREATE POLICY avatar_files_delete ON public.avatar_files FOR DELETE TO authenticated
USING (auth.uid() = user_id OR public.is_team_owner_or_admin_of_member(auth.uid(), user_id));

-- avatar_folders
DROP POLICY IF EXISTS avatar_folders_insert ON public.avatar_folders;
CREATE POLICY avatar_folders_insert ON public.avatar_folders FOR INSERT TO authenticated
WITH CHECK (
  auth.uid() = user_id
  AND EXISTS (
    SELECT 1 FROM public.avatars a
    WHERE a.id = avatar_folders.avatar_id
      AND (a.user_id = auth.uid() OR public.is_team_owner_or_admin_of_member(auth.uid(), a.user_id))
  )
);

DROP POLICY IF EXISTS avatar_folders_update ON public.avatar_folders;
CREATE POLICY avatar_folders_update ON public.avatar_folders FOR UPDATE TO authenticated
USING (auth.uid() = user_id OR public.is_team_owner_or_admin_of_member(auth.uid(), user_id))
WITH CHECK (auth.uid() = user_id OR public.is_team_owner_or_admin_of_member(auth.uid(), user_id));

DROP POLICY IF EXISTS avatar_folders_delete ON public.avatar_folders;
CREATE POLICY avatar_folders_delete ON public.avatar_folders FOR DELETE TO authenticated
USING (auth.uid() = user_id OR public.is_team_owner_or_admin_of_member(auth.uid(), user_id));

-- product_files
DROP POLICY IF EXISTS product_files_insert ON public.product_files;
CREATE POLICY product_files_insert ON public.product_files FOR INSERT TO authenticated
WITH CHECK (
  auth.uid() = user_id
  AND EXISTS (
    SELECT 1 FROM public.products p
    WHERE p.id = product_files.product_id
      AND (p.user_id = auth.uid() OR public.is_team_owner_or_admin_of_member(auth.uid(), p.user_id))
  )
);

DROP POLICY IF EXISTS product_files_update ON public.product_files;
CREATE POLICY product_files_update ON public.product_files FOR UPDATE TO authenticated
USING (auth.uid() = user_id OR public.is_team_owner_or_admin_of_member(auth.uid(), user_id))
WITH CHECK (auth.uid() = user_id OR public.is_team_owner_or_admin_of_member(auth.uid(), user_id));

DROP POLICY IF EXISTS product_files_delete ON public.product_files;
CREATE POLICY product_files_delete ON public.product_files FOR DELETE TO authenticated
USING (auth.uid() = user_id OR public.is_team_owner_or_admin_of_member(auth.uid(), user_id));

-- product_folders
DROP POLICY IF EXISTS product_folders_insert ON public.product_folders;
CREATE POLICY product_folders_insert ON public.product_folders FOR INSERT TO authenticated
WITH CHECK (
  auth.uid() = user_id
  AND EXISTS (
    SELECT 1 FROM public.products p
    WHERE p.id = product_folders.product_id
      AND (p.user_id = auth.uid() OR public.is_team_owner_or_admin_of_member(auth.uid(), p.user_id))
  )
);

DROP POLICY IF EXISTS product_folders_update ON public.product_folders;
CREATE POLICY product_folders_update ON public.product_folders FOR UPDATE TO authenticated
USING (auth.uid() = user_id OR public.is_team_owner_or_admin_of_member(auth.uid(), user_id))
WITH CHECK (auth.uid() = user_id OR public.is_team_owner_or_admin_of_member(auth.uid(), user_id));

DROP POLICY IF EXISTS product_folders_delete ON public.product_folders;
CREATE POLICY product_folders_delete ON public.product_folders FOR DELETE TO authenticated
USING (auth.uid() = user_id OR public.is_team_owner_or_admin_of_member(auth.uid(), user_id));

-- storage: team owners/admins may remove files stored under a managed member's folder
DROP POLICY IF EXISTS avatar_files_storage_delete_team ON storage.objects;
CREATE POLICY avatar_files_storage_delete_team ON storage.objects FOR DELETE TO authenticated
USING (
  bucket_id = 'avatar-files'
  AND public.is_team_owner_or_admin_of_member(auth.uid(), ((storage.foldername(name))[1])::uuid)
);

DROP POLICY IF EXISTS product_files_storage_delete_team ON storage.objects;
CREATE POLICY product_files_storage_delete_team ON storage.objects FOR DELETE TO authenticated
USING (
  bucket_id = 'product-files'
  AND public.is_team_owner_or_admin_of_member(auth.uid(), ((storage.foldername(name))[1])::uuid)
);