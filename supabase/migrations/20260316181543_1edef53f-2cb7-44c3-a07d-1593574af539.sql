-- Add missing storage policies (skip ones that already exist)
DO $$
BEGIN
  -- campaign-zips user view
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE policyname = 'Users can view own campaign zips' AND tablename = 'objects') THEN
    EXECUTE $policy$
      CREATE POLICY "Users can view own campaign zips"
      ON storage.objects FOR SELECT TO authenticated
      USING (bucket_id = 'campaign-zips' AND (storage.foldername(name))[1] = auth.uid()::text)
    $policy$;
  END IF;

  -- Admin campaign-inputs
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE policyname = 'Admins can view all campaign inputs' AND tablename = 'objects') THEN
    EXECUTE $policy$
      CREATE POLICY "Admins can view all campaign inputs"
      ON storage.objects FOR SELECT TO authenticated
      USING (bucket_id = 'campaign-inputs' AND public.is_admin(auth.uid()))
    $policy$;
  END IF;

  -- Admin campaign-zips
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE policyname = 'Admins can view all campaign zips' AND tablename = 'objects') THEN
    EXECUTE $policy$
      CREATE POLICY "Admins can view all campaign zips"
      ON storage.objects FOR SELECT TO authenticated
      USING (bucket_id = 'campaign-zips' AND public.is_admin(auth.uid()))
    $policy$;
  END IF;

  -- Admin campaign-assets
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE policyname = 'Admins can view all campaign assets' AND tablename = 'objects') THEN
    EXECUTE $policy$
      CREATE POLICY "Admins can view all campaign assets"
      ON storage.objects FOR SELECT TO authenticated
      USING (bucket_id = 'campaign-assets' AND public.is_admin(auth.uid()))
    $policy$;
  END IF;
END $$;