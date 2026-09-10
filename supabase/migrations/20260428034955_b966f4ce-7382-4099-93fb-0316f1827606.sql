CREATE POLICY "Public can read custom-asset images"
  ON storage.objects FOR SELECT
  USING (
    bucket_id = 'campaign-assets'
    AND (storage.foldername(name))[2] = 'custom'
  );