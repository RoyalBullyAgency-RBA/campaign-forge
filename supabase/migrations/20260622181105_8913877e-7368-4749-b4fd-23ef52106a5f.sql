
-- 1. avatar_folders
CREATE TABLE public.avatar_folders (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  avatar_id uuid NOT NULL REFERENCES public.avatars(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  parent_id uuid NULL REFERENCES public.avatar_folders(id) ON DELETE CASCADE,
  name text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX idx_avatar_folders_avatar_id ON public.avatar_folders(avatar_id);
CREATE INDEX idx_avatar_folders_parent_id ON public.avatar_folders(parent_id);

GRANT SELECT, INSERT, UPDATE, DELETE ON public.avatar_folders TO authenticated;
GRANT ALL ON public.avatar_folders TO service_role;

ALTER TABLE public.avatar_folders ENABLE ROW LEVEL SECURITY;

CREATE POLICY "avatar_folders_select" ON public.avatar_folders FOR SELECT
  USING (auth.uid() = user_id OR public.is_admin(auth.uid()) OR public.is_team_owner_or_admin_of_member(auth.uid(), user_id));
CREATE POLICY "avatar_folders_insert" ON public.avatar_folders FOR INSERT
  WITH CHECK (auth.uid() = user_id AND EXISTS (SELECT 1 FROM public.avatars a WHERE a.id = avatar_id AND a.user_id = auth.uid()));
CREATE POLICY "avatar_folders_update" ON public.avatar_folders FOR UPDATE
  USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);
CREATE POLICY "avatar_folders_delete" ON public.avatar_folders FOR DELETE
  USING (auth.uid() = user_id);

-- 2. avatar_files: folder_id + update policy
ALTER TABLE public.avatar_files
  ADD COLUMN folder_id uuid NULL REFERENCES public.avatar_folders(id) ON DELETE SET NULL;
CREATE INDEX idx_avatar_files_folder_id ON public.avatar_files(folder_id);

CREATE POLICY "avatar_files_update_own" ON public.avatar_files FOR UPDATE
  USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);

-- 3a. product_folders
CREATE TABLE public.product_folders (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  product_id uuid NOT NULL REFERENCES public.products(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  parent_id uuid NULL REFERENCES public.product_folders(id) ON DELETE CASCADE,
  name text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX idx_product_folders_product_id ON public.product_folders(product_id);
CREATE INDEX idx_product_folders_parent_id ON public.product_folders(parent_id);

GRANT SELECT, INSERT, UPDATE, DELETE ON public.product_folders TO authenticated;
GRANT ALL ON public.product_folders TO service_role;

ALTER TABLE public.product_folders ENABLE ROW LEVEL SECURITY;

CREATE POLICY "product_folders_select" ON public.product_folders FOR SELECT
  USING (auth.uid() = user_id OR public.is_admin(auth.uid()) OR public.is_team_owner_or_admin_of_member(auth.uid(), user_id));
CREATE POLICY "product_folders_insert" ON public.product_folders FOR INSERT
  WITH CHECK (auth.uid() = user_id AND EXISTS (SELECT 1 FROM public.products p WHERE p.id = product_id AND p.user_id = auth.uid()));
CREATE POLICY "product_folders_update" ON public.product_folders FOR UPDATE
  USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);
CREATE POLICY "product_folders_delete" ON public.product_folders FOR DELETE
  USING (auth.uid() = user_id);

-- 3b. product_files
CREATE TABLE public.product_files (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  product_id uuid NOT NULL REFERENCES public.products(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  folder_id uuid NULL REFERENCES public.product_folders(id) ON DELETE SET NULL,
  file_name text NOT NULL,
  file_path text NOT NULL,
  mime_type text,
  size_bytes bigint NOT NULL DEFAULT 0,
  extracted_text text,
  extraction_status text NOT NULL DEFAULT 'pending' CHECK (extraction_status IN ('pending','complete','failed','unsupported')),
  extraction_error text,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX idx_product_files_product_id ON public.product_files(product_id);
CREATE INDEX idx_product_files_user_id ON public.product_files(user_id);
CREATE INDEX idx_product_files_created_at ON public.product_files(created_at DESC);
CREATE INDEX idx_product_files_folder_id ON public.product_files(folder_id);

GRANT SELECT, INSERT, UPDATE, DELETE ON public.product_files TO authenticated;
GRANT ALL ON public.product_files TO service_role;

ALTER TABLE public.product_files ENABLE ROW LEVEL SECURITY;

CREATE POLICY "product_files_select" ON public.product_files FOR SELECT
  USING (auth.uid() = user_id OR public.is_admin(auth.uid()) OR public.is_team_owner_or_admin_of_member(auth.uid(), user_id));
CREATE POLICY "product_files_insert" ON public.product_files FOR INSERT
  WITH CHECK (auth.uid() = user_id AND EXISTS (SELECT 1 FROM public.products p WHERE p.id = product_id AND p.user_id = auth.uid()));
CREATE POLICY "product_files_update" ON public.product_files FOR UPDATE
  USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);
CREATE POLICY "product_files_delete" ON public.product_files FOR DELETE
  USING (auth.uid() = user_id);

-- 4. storage.objects policies for product-files bucket (mirror avatar-files)
CREATE POLICY "product_files_storage_select_own" ON storage.objects FOR SELECT
  USING (bucket_id = 'product-files' AND (auth.uid())::text = (storage.foldername(name))[1]);
CREATE POLICY "product_files_storage_select_team" ON storage.objects FOR SELECT
  USING (bucket_id = 'product-files' AND (public.is_admin(auth.uid()) OR public.is_team_owner_or_admin_of_member(auth.uid(), ((storage.foldername(name))[1])::uuid)));
CREATE POLICY "product_files_storage_insert_own" ON storage.objects FOR INSERT
  WITH CHECK (bucket_id = 'product-files' AND (auth.uid())::text = (storage.foldername(name))[1]);
CREATE POLICY "product_files_storage_delete_own" ON storage.objects FOR DELETE
  USING (bucket_id = 'product-files' AND (auth.uid())::text = (storage.foldername(name))[1]);
