
-- 1) Table
CREATE TABLE public.avatar_files (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  avatar_id uuid NOT NULL REFERENCES public.avatars(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  file_name text NOT NULL,
  file_path text NOT NULL,
  mime_type text,
  size_bytes bigint NOT NULL DEFAULT 0,
  extracted_text text,
  extraction_status text NOT NULL DEFAULT 'pending',
  extraction_error text,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT avatar_files_extraction_status_check
    CHECK (extraction_status IN ('pending','complete','failed','unsupported'))
);

CREATE INDEX avatar_files_avatar_id_idx ON public.avatar_files(avatar_id);
CREATE INDEX avatar_files_user_id_idx ON public.avatar_files(user_id);
CREATE INDEX avatar_files_created_at_idx ON public.avatar_files(created_at DESC);

GRANT SELECT, INSERT, UPDATE, DELETE ON public.avatar_files TO authenticated;
GRANT ALL ON public.avatar_files TO service_role;

ALTER TABLE public.avatar_files ENABLE ROW LEVEL SECURITY;

CREATE POLICY "avatar_files_select" ON public.avatar_files
FOR SELECT USING (
  auth.uid() = user_id
  OR public.is_admin(auth.uid())
  OR public.is_team_owner_or_admin_of_member(auth.uid(), user_id)
);

CREATE POLICY "avatar_files_insert" ON public.avatar_files
FOR INSERT WITH CHECK (
  auth.uid() = user_id
  AND EXISTS (
    SELECT 1 FROM public.avatars a
    WHERE a.id = avatar_id AND a.user_id = auth.uid()
  )
);

CREATE POLICY "avatar_files_delete" ON public.avatar_files
FOR DELETE USING (auth.uid() = user_id);

-- 2) Storage bucket
INSERT INTO storage.buckets (id, name, public, file_size_limit)
VALUES ('avatar-files', 'avatar-files', false, 26214400)
ON CONFLICT (id) DO UPDATE
  SET public = EXCLUDED.public,
      file_size_limit = EXCLUDED.file_size_limit;

-- 3) Storage RLS policies on storage.objects (scoped to avatar-files bucket)
DROP POLICY IF EXISTS "avatar_files_storage_select_own" ON storage.objects;
CREATE POLICY "avatar_files_storage_select_own" ON storage.objects
FOR SELECT USING (
  bucket_id = 'avatar-files'
  AND auth.uid()::text = (storage.foldername(name))[1]
);

DROP POLICY IF EXISTS "avatar_files_storage_select_team" ON storage.objects;
CREATE POLICY "avatar_files_storage_select_team" ON storage.objects
FOR SELECT USING (
  bucket_id = 'avatar-files'
  AND (
    public.is_admin(auth.uid())
    OR public.is_team_owner_or_admin_of_member(
         auth.uid(),
         ((storage.foldername(name))[1])::uuid
       )
  )
);

DROP POLICY IF EXISTS "avatar_files_storage_insert_own" ON storage.objects;
CREATE POLICY "avatar_files_storage_insert_own" ON storage.objects
FOR INSERT WITH CHECK (
  bucket_id = 'avatar-files'
  AND auth.uid()::text = (storage.foldername(name))[1]
);

DROP POLICY IF EXISTS "avatar_files_storage_delete_own" ON storage.objects;
CREATE POLICY "avatar_files_storage_delete_own" ON storage.objects
FOR DELETE USING (
  bucket_id = 'avatar-files'
  AND auth.uid()::text = (storage.foldername(name))[1]
);
