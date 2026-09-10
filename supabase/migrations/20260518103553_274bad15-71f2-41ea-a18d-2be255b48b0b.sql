-- FIX 1: Team owner visibility on campaign sub-resources

DROP POLICY IF EXISTS "Users can view own campaign assets" ON public.campaign_assets;
CREATE POLICY "campaign_assets_select"
  ON public.campaign_assets AS PERMISSIVE FOR SELECT TO public
  USING (
    EXISTS (
      SELECT 1 FROM public.campaigns c
      WHERE c.id = campaign_assets.campaign_id
        AND (
          c.user_id = auth.uid()
          OR is_admin(auth.uid())
          OR is_team_owner_of_member(auth.uid(), c.user_id)
          OR EXISTS (
            SELECT 1 FROM public.asset_shares s
            WHERE s.shared_with = auth.uid()
              AND s.resource_type = 'campaign'
              AND s.resource_id = c.id
          )
        )
    )
  );

DROP POLICY IF EXISTS "Users can view own asset images" ON public.campaign_asset_images;
DROP POLICY IF EXISTS "Admins can view all asset images" ON public.campaign_asset_images;
CREATE POLICY "campaign_asset_images_select"
  ON public.campaign_asset_images AS PERMISSIVE FOR SELECT TO public
  USING (
    EXISTS (
      SELECT 1 FROM public.campaigns c
      WHERE c.id = campaign_asset_images.campaign_id
        AND (
          c.user_id = auth.uid()
          OR is_admin(auth.uid())
          OR is_team_owner_of_member(auth.uid(), c.user_id)
          OR EXISTS (
            SELECT 1 FROM public.asset_shares s
            WHERE s.shared_with = auth.uid()
              AND s.resource_type = 'campaign'
              AND s.resource_id = c.id
          )
        )
    )
  );

DROP POLICY IF EXISTS "Users can view own asset versions" ON public.campaign_asset_versions;
DROP POLICY IF EXISTS "Admins can view all asset versions" ON public.campaign_asset_versions;
CREATE POLICY "campaign_asset_versions_select"
  ON public.campaign_asset_versions AS PERMISSIVE FOR SELECT TO public
  USING (
    EXISTS (
      SELECT 1 FROM public.campaigns c
      WHERE c.id = campaign_asset_versions.campaign_id
        AND (
          c.user_id = auth.uid()
          OR is_admin(auth.uid())
          OR is_team_owner_of_member(auth.uid(), c.user_id)
        )
    )
  );

DROP POLICY IF EXISTS "Users can view own conversations" ON public.chat_conversations;
DROP POLICY IF EXISTS "Admins can view all conversations" ON public.chat_conversations;
CREATE POLICY "chat_conversations_select"
  ON public.chat_conversations AS PERMISSIVE FOR SELECT TO public
  USING (
    auth.uid() = user_id
    OR is_admin(auth.uid())
    OR EXISTS (
      SELECT 1 FROM public.campaigns c
      WHERE c.id = chat_conversations.campaign_id
        AND is_team_owner_of_member(auth.uid(), c.user_id)
    )
  );

DROP POLICY IF EXISTS "Users can view own campaign inputs" ON public.campaign_inputs;
DROP POLICY IF EXISTS "Admins can view all campaign inputs" ON public.campaign_inputs;
CREATE POLICY "campaign_inputs_select"
  ON public.campaign_inputs AS PERMISSIVE FOR SELECT TO public
  USING (
    auth.uid() = user_id
    OR is_admin(auth.uid())
    OR EXISTS (
      SELECT 1 FROM public.campaigns c
      WHERE c.id = campaign_inputs.campaign_id
        AND is_team_owner_of_member(auth.uid(), c.user_id)
    )
  );

-- FIX 2: Drop redundant admin SELECT policies
DROP POLICY IF EXISTS "Admins can view all avatars" ON public.avatars;
DROP POLICY IF EXISTS "Admins can view all campaigns" ON public.campaigns;
DROP POLICY IF EXISTS "Admins can view all campaign assets" ON public.campaign_assets;
DROP POLICY IF EXISTS "Admins can view all products" ON public.products;