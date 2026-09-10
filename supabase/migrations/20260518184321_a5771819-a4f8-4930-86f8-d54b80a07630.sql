-- Allow users to read campaign-assets storage objects via campaign access (works for legacy {campaign_id}/... and new {user_id}/campaigns/{campaign_id}/... paths)
CREATE POLICY "Users can view campaign assets via campaign access"
  ON storage.objects FOR SELECT TO authenticated
  USING (
    bucket_id = 'campaign-assets'
    AND EXISTS (
      SELECT 1
      FROM public.campaign_asset_images cai
      JOIN public.campaigns c ON c.id = cai.campaign_id
      WHERE cai.file_path = storage.objects.name
        AND (
          c.user_id = auth.uid()
          OR public.is_admin(auth.uid())
          OR public.is_team_owner_of_member(auth.uid(), c.user_id)
          OR EXISTS (
            SELECT 1 FROM public.asset_shares s
            WHERE s.shared_with = auth.uid()
              AND s.resource_type = 'campaign'
              AND s.resource_id = c.id
          )
        )
    )
  );