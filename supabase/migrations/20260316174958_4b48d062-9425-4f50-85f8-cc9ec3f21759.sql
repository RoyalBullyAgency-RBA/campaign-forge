
-- ============================================================
-- 1. HELPER: updated_at trigger function
-- ============================================================
CREATE OR REPLACE FUNCTION public.update_updated_at_column()
RETURNS TRIGGER AS $$
BEGIN
  NEW.updated_at = now();
  RETURN NEW;
END;
$$ LANGUAGE plpgsql SET search_path = public;

-- ============================================================
-- 2. PROFILES
-- ============================================================
CREATE TABLE public.profiles (
  id UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  email TEXT NOT NULL,
  full_name TEXT,
  role TEXT NOT NULL DEFAULT 'user' CHECK (role IN ('admin','user')),
  avatar_url TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;

CREATE TRIGGER update_profiles_updated_at
  BEFORE UPDATE ON public.profiles
  FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();

-- Auto-create profile on signup
CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS TRIGGER AS $$
BEGIN
  INSERT INTO public.profiles (id, email, full_name)
  VALUES (
    NEW.id,
    NEW.email,
    COALESCE(NEW.raw_user_meta_data->>'full_name', '')
  );
  RETURN NEW;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public;

CREATE TRIGGER on_auth_user_created
  AFTER INSERT ON auth.users
  FOR EACH ROW EXECUTE FUNCTION public.handle_new_user();

-- ============================================================
-- 3. SECURITY DEFINER helper for role checks (avoids RLS recursion)
-- ============================================================
CREATE OR REPLACE FUNCTION public.is_admin(_user_id UUID)
RETURNS BOOLEAN
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.profiles WHERE id = _user_id AND role = 'admin'
  );
$$;

-- Profiles RLS
CREATE POLICY "Users can view own profile" ON public.profiles
  FOR SELECT USING (auth.uid() = id);
CREATE POLICY "Admins can view all profiles" ON public.profiles
  FOR SELECT USING (public.is_admin(auth.uid()));
CREATE POLICY "Users can update own profile" ON public.profiles
  FOR UPDATE USING (auth.uid() = id);
CREATE POLICY "Users can insert own profile" ON public.profiles
  FOR INSERT WITH CHECK (auth.uid() = id);

-- ============================================================
-- 4. AVATARS
-- ============================================================
CREATE TABLE public.avatars (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  industry TEXT,
  audience_type TEXT,
  demographics JSONB NOT NULL DEFAULT '{}',
  psychographics JSONB NOT NULL DEFAULT '{}',
  pain_points JSONB NOT NULL DEFAULT '[]',
  desires JSONB NOT NULL DEFAULT '[]',
  objections JSONB NOT NULL DEFAULT '[]',
  buying_triggers JSONB NOT NULL DEFAULT '[]',
  tone_preferences JSONB NOT NULL DEFAULT '{}',
  notes TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
ALTER TABLE public.avatars ENABLE ROW LEVEL SECURITY;
CREATE INDEX idx_avatars_user_id ON public.avatars(user_id);
CREATE TRIGGER update_avatars_updated_at BEFORE UPDATE ON public.avatars FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();

CREATE POLICY "Users can view own avatars" ON public.avatars FOR SELECT USING (auth.uid() = user_id);
CREATE POLICY "Admins can view all avatars" ON public.avatars FOR SELECT USING (public.is_admin(auth.uid()));
CREATE POLICY "Users can insert own avatars" ON public.avatars FOR INSERT WITH CHECK (auth.uid() = user_id);
CREATE POLICY "Users can update own avatars" ON public.avatars FOR UPDATE USING (auth.uid() = user_id);
CREATE POLICY "Users can delete own avatars" ON public.avatars FOR DELETE USING (auth.uid() = user_id);

-- ============================================================
-- 5. PRODUCTS
-- ============================================================
CREATE TABLE public.products (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  category TEXT,
  description TEXT NOT NULL DEFAULT '',
  key_features JSONB NOT NULL DEFAULT '[]',
  benefits JSONB NOT NULL DEFAULT '[]',
  pricing TEXT,
  usp TEXT,
  offer_details TEXT,
  brand_voice TEXT,
  call_to_action TEXT,
  notes TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
ALTER TABLE public.products ENABLE ROW LEVEL SECURITY;
CREATE INDEX idx_products_user_id ON public.products(user_id);
CREATE TRIGGER update_products_updated_at BEFORE UPDATE ON public.products FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();

CREATE POLICY "Users can view own products" ON public.products FOR SELECT USING (auth.uid() = user_id);
CREATE POLICY "Admins can view all products" ON public.products FOR SELECT USING (public.is_admin(auth.uid()));
CREATE POLICY "Users can insert own products" ON public.products FOR INSERT WITH CHECK (auth.uid() = user_id);
CREATE POLICY "Users can update own products" ON public.products FOR UPDATE USING (auth.uid() = user_id);
CREATE POLICY "Users can delete own products" ON public.products FOR DELETE USING (auth.uid() = user_id);

-- ============================================================
-- 6. CAMPAIGNS
-- ============================================================
CREATE TABLE public.campaigns (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  avatar_id UUID NOT NULL REFERENCES public.avatars(id) ON DELETE CASCADE,
  product_id UUID NOT NULL REFERENCES public.products(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  objective TEXT,
  channel_mix JSONB NOT NULL DEFAULT '[]',
  status TEXT NOT NULL DEFAULT 'draft' CHECK (status IN ('draft','queued','generating','completed','failed','archived')),
  generation_mode TEXT NOT NULL DEFAULT 'full' CHECK (generation_mode IN ('full','partial')),
  current_version_number INT NOT NULL DEFAULT 1,
  latest_zip_path TEXT,
  latest_zip_status TEXT NOT NULL DEFAULT 'not_ready' CHECK (latest_zip_status IN ('not_ready','building','ready','failed')),
  notes TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
ALTER TABLE public.campaigns ENABLE ROW LEVEL SECURITY;
CREATE INDEX idx_campaigns_user_id ON public.campaigns(user_id);
CREATE INDEX idx_campaigns_status ON public.campaigns(status);
CREATE INDEX idx_campaigns_created_at ON public.campaigns(created_at);
CREATE TRIGGER update_campaigns_updated_at BEFORE UPDATE ON public.campaigns FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();

CREATE POLICY "Users can view own campaigns" ON public.campaigns FOR SELECT USING (auth.uid() = user_id);
CREATE POLICY "Admins can view all campaigns" ON public.campaigns FOR SELECT USING (public.is_admin(auth.uid()));
CREATE POLICY "Users can insert own campaigns" ON public.campaigns FOR INSERT WITH CHECK (auth.uid() = user_id);
CREATE POLICY "Users can update own campaigns" ON public.campaigns FOR UPDATE USING (auth.uid() = user_id);
CREATE POLICY "Users can delete own campaigns" ON public.campaigns FOR DELETE USING (auth.uid() = user_id);

-- ============================================================
-- 7. CAMPAIGN ASSETS
-- ============================================================
CREATE TABLE public.campaign_assets (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  campaign_id UUID NOT NULL REFERENCES public.campaigns(id) ON DELETE CASCADE,
  asset_type TEXT NOT NULL,
  title TEXT NOT NULL,
  content JSONB NOT NULL DEFAULT '{}',
  text_content TEXT,
  file_path TEXT,
  preview_url TEXT,
  version_number INT NOT NULL DEFAULT 1,
  status TEXT NOT NULL DEFAULT 'queued' CHECK (status IN ('queued','generating','completed','failed')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
ALTER TABLE public.campaign_assets ENABLE ROW LEVEL SECURITY;
CREATE INDEX idx_campaign_assets_campaign_id ON public.campaign_assets(campaign_id);
CREATE INDEX idx_campaign_assets_status ON public.campaign_assets(status);
CREATE TRIGGER update_campaign_assets_updated_at BEFORE UPDATE ON public.campaign_assets FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();

-- RLS via campaign ownership
CREATE POLICY "Users can view own campaign assets" ON public.campaign_assets
  FOR SELECT USING (EXISTS (SELECT 1 FROM public.campaigns c WHERE c.id = campaign_id AND c.user_id = auth.uid()));
CREATE POLICY "Admins can view all campaign assets" ON public.campaign_assets
  FOR SELECT USING (public.is_admin(auth.uid()));
CREATE POLICY "Users can insert own campaign assets" ON public.campaign_assets
  FOR INSERT WITH CHECK (EXISTS (SELECT 1 FROM public.campaigns c WHERE c.id = campaign_id AND c.user_id = auth.uid()));
CREATE POLICY "Users can update own campaign assets" ON public.campaign_assets
  FOR UPDATE USING (EXISTS (SELECT 1 FROM public.campaigns c WHERE c.id = campaign_id AND c.user_id = auth.uid()));
CREATE POLICY "Users can delete own campaign assets" ON public.campaign_assets
  FOR DELETE USING (EXISTS (SELECT 1 FROM public.campaigns c WHERE c.id = campaign_id AND c.user_id = auth.uid()));

-- ============================================================
-- 8. CAMPAIGN ASSET VERSIONS
-- ============================================================
CREATE TABLE public.campaign_asset_versions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  campaign_asset_id UUID NOT NULL REFERENCES public.campaign_assets(id) ON DELETE CASCADE,
  campaign_id UUID NOT NULL REFERENCES public.campaigns(id) ON DELETE CASCADE,
  version_number INT NOT NULL,
  content JSONB NOT NULL DEFAULT '{}',
  text_content TEXT,
  file_path TEXT,
  created_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
ALTER TABLE public.campaign_asset_versions ENABLE ROW LEVEL SECURITY;
CREATE INDEX idx_asset_versions_asset_id ON public.campaign_asset_versions(campaign_asset_id);
CREATE INDEX idx_asset_versions_campaign_id ON public.campaign_asset_versions(campaign_id);

CREATE POLICY "Users can view own asset versions" ON public.campaign_asset_versions
  FOR SELECT USING (EXISTS (SELECT 1 FROM public.campaigns c WHERE c.id = campaign_id AND c.user_id = auth.uid()));
CREATE POLICY "Admins can view all asset versions" ON public.campaign_asset_versions
  FOR SELECT USING (public.is_admin(auth.uid()));
CREATE POLICY "Users can insert own asset versions" ON public.campaign_asset_versions
  FOR INSERT WITH CHECK (EXISTS (SELECT 1 FROM public.campaigns c WHERE c.id = campaign_id AND c.user_id = auth.uid()));

-- ============================================================
-- 9. CAMPAIGN INPUTS
-- ============================================================
CREATE TABLE public.campaign_inputs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  campaign_id UUID NOT NULL REFERENCES public.campaigns(id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  input_type TEXT NOT NULL,
  file_name TEXT NOT NULL,
  file_path TEXT NOT NULL,
  mime_type TEXT,
  size_bytes BIGINT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
ALTER TABLE public.campaign_inputs ENABLE ROW LEVEL SECURITY;
CREATE INDEX idx_campaign_inputs_campaign_id ON public.campaign_inputs(campaign_id);
CREATE INDEX idx_campaign_inputs_user_id ON public.campaign_inputs(user_id);

CREATE POLICY "Users can view own campaign inputs" ON public.campaign_inputs FOR SELECT USING (auth.uid() = user_id);
CREATE POLICY "Admins can view all campaign inputs" ON public.campaign_inputs FOR SELECT USING (public.is_admin(auth.uid()));
CREATE POLICY "Users can insert own campaign inputs" ON public.campaign_inputs FOR INSERT WITH CHECK (auth.uid() = user_id);
CREATE POLICY "Users can delete own campaign inputs" ON public.campaign_inputs FOR DELETE USING (auth.uid() = user_id);

-- ============================================================
-- 10. AUTOMATION JOBS
-- ============================================================
CREATE TABLE public.automation_jobs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  campaign_id UUID REFERENCES public.campaigns(id) ON DELETE SET NULL,
  job_type TEXT NOT NULL,
  payload JSONB NOT NULL DEFAULT '{}',
  status TEXT NOT NULL DEFAULT 'queued' CHECK (status IN ('queued','running','succeeded','failed','dead_letter')),
  idempotency_key TEXT NOT NULL,
  attempts INT NOT NULL DEFAULT 0,
  max_attempts INT NOT NULL DEFAULT 10,
  run_after TIMESTAMPTZ NOT NULL DEFAULT now(),
  locked_at TIMESTAMPTZ,
  locked_by TEXT,
  last_error TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE(job_type, idempotency_key)
);
ALTER TABLE public.automation_jobs ENABLE ROW LEVEL SECURITY;
CREATE INDEX idx_automation_jobs_user_id ON public.automation_jobs(user_id);
CREATE INDEX idx_automation_jobs_campaign_id ON public.automation_jobs(campaign_id);
CREATE INDEX idx_automation_jobs_status ON public.automation_jobs(status);
CREATE INDEX idx_automation_jobs_run_after ON public.automation_jobs(run_after);
CREATE TRIGGER update_automation_jobs_updated_at BEFORE UPDATE ON public.automation_jobs FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();

CREATE POLICY "Users can view own jobs" ON public.automation_jobs FOR SELECT USING (auth.uid() = user_id);
CREATE POLICY "Admins can view all jobs" ON public.automation_jobs FOR SELECT USING (public.is_admin(auth.uid()));
CREATE POLICY "Users can insert own jobs" ON public.automation_jobs FOR INSERT WITH CHECK (auth.uid() = user_id);
CREATE POLICY "Users can update own jobs" ON public.automation_jobs FOR UPDATE USING (auth.uid() = user_id);

-- ============================================================
-- 11. GENERATION LOGS
-- ============================================================
CREATE TABLE public.generation_logs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  campaign_id UUID REFERENCES public.campaigns(id) ON DELETE SET NULL,
  automation_job_id UUID REFERENCES public.automation_jobs(id) ON DELETE SET NULL,
  level TEXT NOT NULL DEFAULT 'info' CHECK (level IN ('info','warning','error')),
  event_type TEXT NOT NULL,
  message TEXT NOT NULL,
  metadata JSONB NOT NULL DEFAULT '{}',
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
ALTER TABLE public.generation_logs ENABLE ROW LEVEL SECURITY;
CREATE INDEX idx_generation_logs_user_id ON public.generation_logs(user_id);
CREATE INDEX idx_generation_logs_campaign_id ON public.generation_logs(campaign_id);
CREATE INDEX idx_generation_logs_created_at ON public.generation_logs(created_at);

CREATE POLICY "Users can view own generation logs" ON public.generation_logs FOR SELECT USING (auth.uid() = user_id);
CREATE POLICY "Admins can view all generation logs" ON public.generation_logs FOR SELECT USING (public.is_admin(auth.uid()));
CREATE POLICY "Users can insert own generation logs" ON public.generation_logs FOR INSERT WITH CHECK (auth.uid() = user_id);

-- ============================================================
-- 12. ACTIVITY LOGS (admin-only)
-- ============================================================
CREATE TABLE public.activity_logs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  actor_user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  subject_user_id UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  campaign_id UUID REFERENCES public.campaigns(id) ON DELETE SET NULL,
  entity_type TEXT NOT NULL,
  entity_id UUID,
  action TEXT NOT NULL,
  metadata JSONB NOT NULL DEFAULT '{}',
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
ALTER TABLE public.activity_logs ENABLE ROW LEVEL SECURITY;
CREATE INDEX idx_activity_logs_actor ON public.activity_logs(actor_user_id);
CREATE INDEX idx_activity_logs_created_at ON public.activity_logs(created_at);

CREATE POLICY "Admins can view all activity logs" ON public.activity_logs
  FOR SELECT USING (public.is_admin(auth.uid()));
CREATE POLICY "Authenticated users can insert activity logs" ON public.activity_logs
  FOR INSERT WITH CHECK (auth.uid() = actor_user_id);

-- ============================================================
-- 13. EMAIL NOTIFICATIONS
-- ============================================================
CREATE TABLE public.email_notifications (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  campaign_id UUID REFERENCES public.campaigns(id) ON DELETE SET NULL,
  notification_type TEXT NOT NULL,
  recipient_email TEXT NOT NULL,
  subject TEXT NOT NULL,
  body TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'queued' CHECK (status IN ('queued','sent','failed')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
ALTER TABLE public.email_notifications ENABLE ROW LEVEL SECURITY;
CREATE INDEX idx_email_notifications_user_id ON public.email_notifications(user_id);
CREATE INDEX idx_email_notifications_status ON public.email_notifications(status);
CREATE TRIGGER update_email_notifications_updated_at BEFORE UPDATE ON public.email_notifications FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();

CREATE POLICY "Users can view own email notifications" ON public.email_notifications FOR SELECT USING (auth.uid() = user_id);
CREATE POLICY "Admins can view all email notifications" ON public.email_notifications FOR SELECT USING (public.is_admin(auth.uid()));

-- ============================================================
-- 14. APP SETTINGS (admin-only)
-- ============================================================
CREATE TABLE public.app_settings (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  key TEXT UNIQUE NOT NULL,
  value JSONB NOT NULL DEFAULT '{}',
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
ALTER TABLE public.app_settings ENABLE ROW LEVEL SECURITY;
CREATE TRIGGER update_app_settings_updated_at BEFORE UPDATE ON public.app_settings FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();

CREATE POLICY "Admins can view app settings" ON public.app_settings FOR SELECT USING (public.is_admin(auth.uid()));
CREATE POLICY "Admins can insert app settings" ON public.app_settings FOR INSERT WITH CHECK (public.is_admin(auth.uid()));
CREATE POLICY "Admins can update app settings" ON public.app_settings FOR UPDATE USING (public.is_admin(auth.uid()));
CREATE POLICY "Admins can delete app settings" ON public.app_settings FOR DELETE USING (public.is_admin(auth.uid()));

-- ============================================================
-- 15. STORAGE BUCKETS
-- ============================================================
INSERT INTO storage.buckets (id, name, public) VALUES ('campaign-inputs', 'campaign-inputs', false);
INSERT INTO storage.buckets (id, name, public) VALUES ('campaign-assets', 'campaign-assets', false);
INSERT INTO storage.buckets (id, name, public) VALUES ('campaign-zips', 'campaign-zips', false);
INSERT INTO storage.buckets (id, name, public) VALUES ('profile-media', 'profile-media', true);

-- Storage RLS: campaign-inputs
CREATE POLICY "Users can upload campaign inputs" ON storage.objects
  FOR INSERT WITH CHECK (bucket_id = 'campaign-inputs' AND auth.uid()::text = (storage.foldername(name))[1]);
CREATE POLICY "Users can view own campaign inputs" ON storage.objects
  FOR SELECT USING (bucket_id = 'campaign-inputs' AND auth.uid()::text = (storage.foldername(name))[1]);
CREATE POLICY "Users can delete own campaign inputs" ON storage.objects
  FOR DELETE USING (bucket_id = 'campaign-inputs' AND auth.uid()::text = (storage.foldername(name))[1]);
CREATE POLICY "Admins can view all campaign inputs storage" ON storage.objects
  FOR SELECT USING (bucket_id = 'campaign-inputs' AND public.is_admin(auth.uid()));

-- Storage RLS: campaign-assets
CREATE POLICY "Users can view own campaign assets storage" ON storage.objects
  FOR SELECT USING (bucket_id = 'campaign-assets' AND auth.uid()::text = (storage.foldername(name))[1]);
CREATE POLICY "Users can upload campaign assets" ON storage.objects
  FOR INSERT WITH CHECK (bucket_id = 'campaign-assets' AND auth.uid()::text = (storage.foldername(name))[1]);
CREATE POLICY "Users can delete own campaign assets storage" ON storage.objects
  FOR DELETE USING (bucket_id = 'campaign-assets' AND auth.uid()::text = (storage.foldername(name))[1]);
CREATE POLICY "Admins can view all campaign assets storage" ON storage.objects
  FOR SELECT USING (bucket_id = 'campaign-assets' AND public.is_admin(auth.uid()));

-- Storage RLS: campaign-zips
CREATE POLICY "Users can view own campaign zips" ON storage.objects
  FOR SELECT USING (bucket_id = 'campaign-zips' AND auth.uid()::text = (storage.foldername(name))[1]);
CREATE POLICY "Users can upload campaign zips" ON storage.objects
  FOR INSERT WITH CHECK (bucket_id = 'campaign-zips' AND auth.uid()::text = (storage.foldername(name))[1]);
CREATE POLICY "Users can delete own campaign zips" ON storage.objects
  FOR DELETE USING (bucket_id = 'campaign-zips' AND auth.uid()::text = (storage.foldername(name))[1]);
CREATE POLICY "Admins can view all campaign zips" ON storage.objects
  FOR SELECT USING (bucket_id = 'campaign-zips' AND public.is_admin(auth.uid()));

-- Storage RLS: profile-media (public read)
CREATE POLICY "Anyone can view profile media" ON storage.objects
  FOR SELECT USING (bucket_id = 'profile-media');
CREATE POLICY "Users can upload own profile media" ON storage.objects
  FOR INSERT WITH CHECK (bucket_id = 'profile-media' AND auth.uid()::text = (storage.foldername(name))[1]);
CREATE POLICY "Users can update own profile media" ON storage.objects
  FOR UPDATE USING (bucket_id = 'profile-media' AND auth.uid()::text = (storage.foldername(name))[1]);
CREATE POLICY "Users can delete own profile media" ON storage.objects
  FOR DELETE USING (bucket_id = 'profile-media' AND auth.uid()::text = (storage.foldername(name))[1]);
