
-- Team files table
CREATE TABLE public.team_files (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  team_id uuid NOT NULL REFERENCES public.teams(id) ON DELETE CASCADE,
  uploaded_by uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  file_name text NOT NULL,
  file_path text NOT NULL,
  mime_type text,
  size_bytes bigint NOT NULL DEFAULT 0,
  extracted_text text,
  extraction_status text NOT NULL DEFAULT 'pending'
    CHECK (extraction_status IN ('pending','complete','failed','unsupported')),
  extraction_error text,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX idx_team_files_team_id ON public.team_files(team_id);
CREATE INDEX idx_team_files_uploaded_by ON public.team_files(uploaded_by);
CREATE INDEX idx_team_files_created_at ON public.team_files(created_at DESC);

GRANT SELECT, INSERT, UPDATE, DELETE ON public.team_files TO authenticated;
GRANT ALL ON public.team_files TO service_role;

ALTER TABLE public.team_files ENABLE ROW LEVEL SECURITY;

-- SELECT: app admin, team owner, team admin, active team members
CREATE POLICY team_files_select ON public.team_files
  FOR SELECT TO authenticated
  USING (
    public.is_admin(auth.uid())
    OR public.is_team_member_or_owner(team_id, auth.uid())
  );

-- INSERT: team owner only, uploaded_by must equal auth.uid()
CREATE POLICY team_files_insert ON public.team_files
  FOR INSERT TO authenticated
  WITH CHECK (
    uploaded_by = auth.uid()
    AND public.is_owner_of_team(auth.uid(), team_id)
  );

-- DELETE: team owner only
CREATE POLICY team_files_delete ON public.team_files
  FOR DELETE TO authenticated
  USING (public.is_owner_of_team(auth.uid(), team_id));

-- Storage bucket
INSERT INTO storage.buckets (id, name, public, file_size_limit)
VALUES ('team-files', 'team-files', false, 26214400)
ON CONFLICT (id) DO UPDATE SET file_size_limit = EXCLUDED.file_size_limit, public = false;

-- Storage policies (path = {team_id}/{timestamp}_{filename})
CREATE POLICY "team-files select" ON storage.objects
  FOR SELECT TO authenticated
  USING (
    bucket_id = 'team-files'
    AND (
      public.is_admin(auth.uid())
      OR public.is_team_member_or_owner(
        ((storage.foldername(name))[1])::uuid,
        auth.uid()
      )
    )
  );

CREATE POLICY "team-files insert" ON storage.objects
  FOR INSERT TO authenticated
  WITH CHECK (
    bucket_id = 'team-files'
    AND public.is_owner_of_team(
      auth.uid(),
      ((storage.foldername(name))[1])::uuid
    )
  );

CREATE POLICY "team-files delete" ON storage.objects
  FOR DELETE TO authenticated
  USING (
    bucket_id = 'team-files'
    AND public.is_owner_of_team(
      auth.uid(),
      ((storage.foldername(name))[1])::uuid
    )
  );
