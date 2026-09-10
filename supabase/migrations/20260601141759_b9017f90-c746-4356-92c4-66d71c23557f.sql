-- Allow Team Admins to upload/delete team files
DROP POLICY IF EXISTS team_files_insert ON public.team_files;
DROP POLICY IF EXISTS team_files_delete ON public.team_files;

CREATE POLICY team_files_insert ON public.team_files
  FOR INSERT TO authenticated
  WITH CHECK (
    uploaded_by = auth.uid()
    AND public.is_team_owner_or_admin(team_id, auth.uid())
  );

CREATE POLICY team_files_delete ON public.team_files
  FOR DELETE TO authenticated
  USING (public.is_team_owner_or_admin(team_id, auth.uid()));

-- Storage policies for team-files bucket (owner or admin)
DROP POLICY IF EXISTS "team-files insert" ON storage.objects;
DROP POLICY IF EXISTS "team-files delete" ON storage.objects;

CREATE POLICY "team-files insert" ON storage.objects
  FOR INSERT TO authenticated
  WITH CHECK (
    bucket_id = 'team-files'
    AND public.is_team_owner_or_admin(
      ((storage.foldername(name))[1])::uuid,
      auth.uid()
    )
  );

CREATE POLICY "team-files delete" ON storage.objects
  FOR DELETE TO authenticated
  USING (
    bucket_id = 'team-files'
    AND public.is_team_owner_or_admin(
      ((storage.foldername(name))[1])::uuid,
      auth.uid()
    )
  );

-- Per-campaign file selection
ALTER TABLE public.campaigns
  ADD COLUMN IF NOT EXISTS included_avatar_file_ids uuid[] NOT NULL DEFAULT '{}',
  ADD COLUMN IF NOT EXISTS included_team_file_ids   uuid[] NOT NULL DEFAULT '{}';
