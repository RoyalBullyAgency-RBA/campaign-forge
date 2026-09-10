INSERT INTO public.app_settings (key, value)
VALUES ('leonardo_style_id', '"111dc692-d470-4eec-b791-3475abac4c46"'::jsonb)
ON CONFLICT (key) DO NOTHING;