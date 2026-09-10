-- Anchor Campaign Generator — public schema reference
-- Generated from the live database catalog (informational reference, not a pg_dump).
-- Generated: 2026-07-27T17:36:40Z

-- ============================================================
-- EXTENSIONS
-- ============================================================
-- pg_cron (schema: pg_catalog, v1.6.4)
-- pg_net (schema: extensions, v0.20.0)
-- pg_stat_statements (schema: extensions, v1.11)
-- pgcrypto (schema: extensions, v1.3)
-- plpgsql (schema: pg_catalog, v1.0)
-- supabase_vault (schema: vault, v0.3.1)
-- uuid-ossp (schema: extensions, v1.1)

-- ============================================================
-- ENUM TYPES
-- ============================================================


-- ============================================================
-- TABLES
-- ============================================================

CREATE TABLE public.activity_logs (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    actor_user_id uuid NOT NULL,
    subject_user_id uuid,
    campaign_id uuid,
    entity_type text NOT NULL,
    entity_id uuid,
    action text NOT NULL,
    metadata jsonb DEFAULT '{}'::jsonb NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT activity_logs_actor_user_id_fkey FOREIGN KEY (actor_user_id) REFERENCES profiles(id) ON DELETE CASCADE,
    CONSTRAINT activity_logs_campaign_id_fkey FOREIGN KEY (campaign_id) REFERENCES campaigns(id) ON DELETE SET NULL,
    CONSTRAINT activity_logs_subject_user_id_fkey FOREIGN KEY (subject_user_id) REFERENCES profiles(id) ON DELETE SET NULL,
    CONSTRAINT activity_logs_pkey PRIMARY KEY (id)
);
CREATE INDEX idx_activity_logs_actor ON public.activity_logs USING btree (actor_user_id);
CREATE INDEX idx_activity_logs_created_at ON public.activity_logs USING btree (created_at);
ALTER TABLE public.activity_logs ENABLE ROW LEVEL SECURITY;
GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON public.activity_logs TO anon;
GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON public.activity_logs TO authenticated;
GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON public.activity_logs TO service_role;
CREATE POLICY "Admins can view all activity logs" ON public.activity_logs AS PERMISSIVE FOR SELECT TO public
  USING (is_admin(auth.uid()));
CREATE POLICY "Authenticated users can insert activity logs" ON public.activity_logs AS PERMISSIVE FOR INSERT TO public
  WITH CHECK ((auth.uid() = actor_user_id));
CREATE POLICY "Users can view their own activity logs" ON public.activity_logs AS PERMISSIVE FOR SELECT TO authenticated
  USING (((auth.uid() = actor_user_id) OR (auth.uid() = subject_user_id)));


CREATE TABLE public.ai_prompts (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    prompt_key text NOT NULL,
    category text NOT NULL,
    title text NOT NULL,
    system_prompt text,
    user_prompt text NOT NULL,
    is_active boolean DEFAULT true NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_by uuid,
    CONSTRAINT ai_prompts_updated_by_fkey FOREIGN KEY (updated_by) REFERENCES profiles(id),
    CONSTRAINT ai_prompts_pkey PRIMARY KEY (id),
    CONSTRAINT ai_prompts_prompt_key_key UNIQUE (prompt_key)
);

ALTER TABLE public.ai_prompts ENABLE ROW LEVEL SECURITY;
GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON public.ai_prompts TO anon;
GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON public.ai_prompts TO authenticated;
GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON public.ai_prompts TO service_role;
CREATE POLICY "Admins can delete prompts" ON public.ai_prompts AS PERMISSIVE FOR DELETE TO authenticated
  USING (is_admin(auth.uid()));
CREATE POLICY "Admins can insert prompts" ON public.ai_prompts AS PERMISSIVE FOR INSERT TO authenticated
  WITH CHECK (is_admin(auth.uid()));
CREATE POLICY "Admins can update prompts" ON public.ai_prompts AS PERMISSIVE FOR UPDATE TO authenticated
  USING (is_admin(auth.uid()));
CREATE POLICY "Admins can view all prompts" ON public.ai_prompts AS PERMISSIVE FOR SELECT TO authenticated
  USING (is_admin(auth.uid()));
CREATE TRIGGER update_ai_prompts_updated_at BEFORE UPDATE ON public.ai_prompts FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();

CREATE TABLE public.app_settings (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    key text NOT NULL,
    value jsonb DEFAULT '{}'::jsonb NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT app_settings_pkey PRIMARY KEY (id),
    CONSTRAINT app_settings_key_key UNIQUE (key)
);

ALTER TABLE public.app_settings ENABLE ROW LEVEL SECURITY;
GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON public.app_settings TO anon;
GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON public.app_settings TO authenticated;
GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON public.app_settings TO service_role;
CREATE POLICY "Admins can delete app settings" ON public.app_settings AS PERMISSIVE FOR DELETE TO public
  USING (is_admin(auth.uid()));
CREATE POLICY "Admins can insert app settings" ON public.app_settings AS PERMISSIVE FOR INSERT TO public
  WITH CHECK (is_admin(auth.uid()));
CREATE POLICY "Admins can update app settings" ON public.app_settings AS PERMISSIVE FOR UPDATE TO public
  USING (is_admin(auth.uid()));
CREATE POLICY "Admins can view app settings" ON public.app_settings AS PERMISSIVE FOR SELECT TO public
  USING (is_admin(auth.uid()));
CREATE TRIGGER update_app_settings_updated_at BEFORE UPDATE ON public.app_settings FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();

CREATE TABLE public.asset_shares (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    shared_by uuid NOT NULL,
    shared_with uuid NOT NULL,
    resource_type text NOT NULL,
    resource_id uuid NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT asset_shares_resource_type_check CHECK ((resource_type = ANY (ARRAY['avatar'::text, 'campaign'::text]))),
    CONSTRAINT asset_shares_shared_by_fkey FOREIGN KEY (shared_by) REFERENCES profiles(id) ON DELETE CASCADE,
    CONSTRAINT asset_shares_shared_with_fkey FOREIGN KEY (shared_with) REFERENCES profiles(id) ON DELETE CASCADE,
    CONSTRAINT asset_shares_pkey PRIMARY KEY (id),
    CONSTRAINT asset_shares_shared_with_resource_type_resource_id_key UNIQUE (shared_with, resource_type, resource_id)
);

ALTER TABLE public.asset_shares ENABLE ROW LEVEL SECURITY;
GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON public.asset_shares TO anon;
GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON public.asset_shares TO authenticated;
GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON public.asset_shares TO service_role;
CREATE POLICY asset_shares_delete ON public.asset_shares AS PERMISSIVE FOR DELETE TO public
  USING ((shared_by = auth.uid()));
CREATE POLICY asset_shares_insert ON public.asset_shares AS PERMISSIVE FOR INSERT TO public
  WITH CHECK ((shared_by = auth.uid()));
CREATE POLICY asset_shares_select ON public.asset_shares AS PERMISSIVE FOR SELECT TO public
  USING (((shared_by = auth.uid()) OR (shared_with = auth.uid())));
CREATE TRIGGER on_asset_shared AFTER INSERT ON public.asset_shares FOR EACH ROW EXECUTE FUNCTION notify_on_asset_share();

CREATE TABLE public.automation_jobs (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    user_id uuid NOT NULL,
    campaign_id uuid,
    job_type text NOT NULL,
    payload jsonb DEFAULT '{}'::jsonb NOT NULL,
    status text DEFAULT 'queued'::text NOT NULL,
    idempotency_key text NOT NULL,
    attempts integer DEFAULT 0 NOT NULL,
    max_attempts integer DEFAULT 10 NOT NULL,
    run_after timestamp with time zone DEFAULT now() NOT NULL,
    locked_at timestamp with time zone,
    locked_by text,
    last_error text,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT automation_jobs_status_check CHECK ((status = ANY (ARRAY['queued'::text, 'running'::text, 'succeeded'::text, 'failed'::text, 'dead_letter'::text]))),
    CONSTRAINT automation_jobs_campaign_id_fkey FOREIGN KEY (campaign_id) REFERENCES campaigns(id) ON DELETE SET NULL,
    CONSTRAINT automation_jobs_user_id_fkey FOREIGN KEY (user_id) REFERENCES profiles(id) ON DELETE CASCADE,
    CONSTRAINT automation_jobs_pkey PRIMARY KEY (id),
    CONSTRAINT automation_jobs_job_type_idempotency_key_key UNIQUE (job_type, idempotency_key)
);
CREATE INDEX idx_automation_jobs_campaign_id ON public.automation_jobs USING btree (campaign_id);
CREATE INDEX idx_automation_jobs_queue_pickup ON public.automation_jobs USING btree (status, run_after, locked_at) WHERE (status = 'queued'::text);
CREATE INDEX idx_automation_jobs_run_after ON public.automation_jobs USING btree (run_after);
CREATE INDEX idx_automation_jobs_status ON public.automation_jobs USING btree (status);
CREATE INDEX idx_automation_jobs_user_id ON public.automation_jobs USING btree (user_id);
ALTER TABLE public.automation_jobs ENABLE ROW LEVEL SECURITY;
GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON public.automation_jobs TO anon;
GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON public.automation_jobs TO authenticated;
GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON public.automation_jobs TO service_role;
CREATE POLICY "Admins can delete all jobs" ON public.automation_jobs AS PERMISSIVE FOR DELETE TO public
  USING (is_admin(auth.uid()));
CREATE POLICY "Admins can view all jobs" ON public.automation_jobs AS PERMISSIVE FOR SELECT TO public
  USING (is_admin(auth.uid()));
CREATE POLICY "Users can cancel own queued jobs" ON public.automation_jobs AS PERMISSIVE FOR UPDATE TO public
  USING (((auth.uid() = user_id) AND (status = 'queued'::text)))
  WITH CHECK (((auth.uid() = user_id) AND (status = 'dead_letter'::text)));
CREATE POLICY "Users can insert own jobs" ON public.automation_jobs AS PERMISSIVE FOR INSERT TO public
  WITH CHECK ((auth.uid() = user_id));
CREATE POLICY "Users can view own jobs" ON public.automation_jobs AS PERMISSIVE FOR SELECT TO public
  USING ((auth.uid() = user_id));
CREATE TRIGGER update_automation_jobs_updated_at BEFORE UPDATE ON public.automation_jobs FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();

CREATE TABLE public.avatar_files (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    avatar_id uuid NOT NULL,
    user_id uuid NOT NULL,
    file_name text NOT NULL,
    file_path text NOT NULL,
    mime_type text,
    size_bytes bigint DEFAULT 0 NOT NULL,
    extracted_text text,
    extraction_status text DEFAULT 'pending'::text NOT NULL,
    extraction_error text,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    folder_id uuid,
    CONSTRAINT avatar_files_extraction_status_check CHECK ((extraction_status = ANY (ARRAY['pending'::text, 'complete'::text, 'failed'::text, 'unsupported'::text]))),
    CONSTRAINT avatar_files_avatar_id_fkey FOREIGN KEY (avatar_id) REFERENCES avatars(id) ON DELETE CASCADE,
    CONSTRAINT avatar_files_folder_id_fkey FOREIGN KEY (folder_id) REFERENCES avatar_folders(id) ON DELETE SET NULL,
    CONSTRAINT avatar_files_user_id_fkey FOREIGN KEY (user_id) REFERENCES auth.users(id) ON DELETE CASCADE,
    CONSTRAINT avatar_files_pkey PRIMARY KEY (id)
);
CREATE INDEX avatar_files_avatar_id_idx ON public.avatar_files USING btree (avatar_id);
CREATE INDEX avatar_files_created_at_idx ON public.avatar_files USING btree (created_at DESC);
CREATE INDEX avatar_files_user_id_idx ON public.avatar_files USING btree (user_id);
CREATE INDEX idx_avatar_files_folder_id ON public.avatar_files USING btree (folder_id);
ALTER TABLE public.avatar_files ENABLE ROW LEVEL SECURITY;
GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON public.avatar_files TO anon;
GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON public.avatar_files TO authenticated;
GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON public.avatar_files TO service_role;
CREATE POLICY avatar_files_delete ON public.avatar_files AS PERMISSIVE FOR DELETE TO public
  USING ((auth.uid() = user_id));
CREATE POLICY avatar_files_insert ON public.avatar_files AS PERMISSIVE FOR INSERT TO public
  WITH CHECK (((auth.uid() = user_id) AND (EXISTS ( SELECT 1
   FROM avatars a
  WHERE ((a.id = avatar_files.avatar_id) AND (a.user_id = auth.uid()))))));
CREATE POLICY avatar_files_select ON public.avatar_files AS PERMISSIVE FOR SELECT TO public
  USING (((auth.uid() = user_id) OR is_admin(auth.uid()) OR is_team_owner_or_admin_of_member(auth.uid(), user_id)));
CREATE POLICY avatar_files_update_own ON public.avatar_files AS PERMISSIVE FOR UPDATE TO public
  USING ((auth.uid() = user_id))
  WITH CHECK ((auth.uid() = user_id));


CREATE TABLE public.avatar_folders (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    avatar_id uuid NOT NULL,
    user_id uuid NOT NULL,
    parent_id uuid,
    name text NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT avatar_folders_avatar_id_fkey FOREIGN KEY (avatar_id) REFERENCES avatars(id) ON DELETE CASCADE,
    CONSTRAINT avatar_folders_parent_id_fkey FOREIGN KEY (parent_id) REFERENCES avatar_folders(id) ON DELETE CASCADE,
    CONSTRAINT avatar_folders_user_id_fkey FOREIGN KEY (user_id) REFERENCES auth.users(id) ON DELETE CASCADE,
    CONSTRAINT avatar_folders_pkey PRIMARY KEY (id)
);
CREATE INDEX idx_avatar_folders_avatar_id ON public.avatar_folders USING btree (avatar_id);
CREATE INDEX idx_avatar_folders_parent_id ON public.avatar_folders USING btree (parent_id);
ALTER TABLE public.avatar_folders ENABLE ROW LEVEL SECURITY;
GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON public.avatar_folders TO anon;
GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON public.avatar_folders TO authenticated;
GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON public.avatar_folders TO service_role;
CREATE POLICY avatar_folders_delete ON public.avatar_folders AS PERMISSIVE FOR DELETE TO public
  USING ((auth.uid() = user_id));
CREATE POLICY avatar_folders_insert ON public.avatar_folders AS PERMISSIVE FOR INSERT TO public
  WITH CHECK (((auth.uid() = user_id) AND (EXISTS ( SELECT 1
   FROM avatars a
  WHERE ((a.id = avatar_folders.avatar_id) AND (a.user_id = auth.uid()))))));
CREATE POLICY avatar_folders_select ON public.avatar_folders AS PERMISSIVE FOR SELECT TO public
  USING (((auth.uid() = user_id) OR is_admin(auth.uid()) OR is_team_owner_or_admin_of_member(auth.uid(), user_id)));
CREATE POLICY avatar_folders_update ON public.avatar_folders AS PERMISSIVE FOR UPDATE TO public
  USING ((auth.uid() = user_id))
  WITH CHECK ((auth.uid() = user_id));


CREATE TABLE public.avatars (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    user_id uuid NOT NULL,
    name text NOT NULL,
    industry text,
    audience_type text,
    demographics jsonb DEFAULT '{}'::jsonb NOT NULL,
    psychographics jsonb DEFAULT '{}'::jsonb NOT NULL,
    pain_points jsonb DEFAULT '[]'::jsonb NOT NULL,
    desires jsonb DEFAULT '[]'::jsonb NOT NULL,
    objections jsonb DEFAULT '[]'::jsonb NOT NULL,
    buying_triggers jsonb DEFAULT '[]'::jsonb NOT NULL,
    tone_preferences jsonb DEFAULT '{}'::jsonb NOT NULL,
    notes text,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT avatars_user_id_fkey FOREIGN KEY (user_id) REFERENCES profiles(id) ON DELETE CASCADE,
    CONSTRAINT avatars_pkey PRIMARY KEY (id)
);
CREATE INDEX idx_avatars_user_id ON public.avatars USING btree (user_id);
ALTER TABLE public.avatars ENABLE ROW LEVEL SECURITY;
GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON public.avatars TO anon;
GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON public.avatars TO authenticated;
GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON public.avatars TO service_role;
CREATE POLICY "Users can delete own avatars" ON public.avatars AS PERMISSIVE FOR DELETE TO public
  USING ((auth.uid() = user_id));
CREATE POLICY "Users can insert own avatars" ON public.avatars AS PERMISSIVE FOR INSERT TO public
  WITH CHECK ((auth.uid() = user_id));
CREATE POLICY "Users can update own avatars" ON public.avatars AS PERMISSIVE FOR UPDATE TO public
  USING ((auth.uid() = user_id));
CREATE POLICY avatars_select ON public.avatars AS PERMISSIVE FOR SELECT TO public
  USING (((auth.uid() = user_id) OR is_admin(auth.uid()) OR is_team_owner_or_admin_of_member(auth.uid(), user_id) OR (EXISTS ( SELECT 1
   FROM asset_shares
  WHERE ((asset_shares.shared_with = auth.uid()) AND (asset_shares.resource_type = 'avatar'::text) AND (asset_shares.resource_id = avatars.id))))));
CREATE TRIGGER on_avatar_created AFTER INSERT ON public.avatars FOR EACH ROW EXECUTE FUNCTION notify_owner_on_avatar_create();
CREATE TRIGGER on_owner_avatar_created AFTER INSERT ON public.avatars FOR EACH ROW EXECUTE FUNCTION notify_members_on_owner_avatar_create();
CREATE TRIGGER update_avatars_updated_at BEFORE UPDATE ON public.avatars FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();

CREATE TABLE public.brand_kits (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    owner_id uuid NOT NULL,
    name text NOT NULL,
    is_default boolean DEFAULT false NOT NULL,
    logo_path text,
    colors jsonb DEFAULT '[]'::jsonb NOT NULL,
    fonts jsonb DEFAULT '{}'::jsonb NOT NULL,
    voice_tone text,
    banned_words jsonb DEFAULT '[]'::jsonb NOT NULL,
    tagline text,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT brand_kits_owner_id_fkey FOREIGN KEY (owner_id) REFERENCES auth.users(id) ON DELETE CASCADE,
    CONSTRAINT brand_kits_pkey PRIMARY KEY (id)
);
CREATE INDEX brand_kits_owner_id_idx ON public.brand_kits USING btree (owner_id);
ALTER TABLE public.brand_kits ENABLE ROW LEVEL SECURITY;
GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON public.brand_kits TO anon;
GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON public.brand_kits TO authenticated;
GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON public.brand_kits TO service_role;
CREATE POLICY brand_kits_delete ON public.brand_kits AS PERMISSIVE FOR DELETE TO public
  USING (((auth.uid() = owner_id) OR is_admin(auth.uid())));
CREATE POLICY brand_kits_insert ON public.brand_kits AS PERMISSIVE FOR INSERT TO public
  WITH CHECK ((auth.uid() = owner_id));
CREATE POLICY brand_kits_select ON public.brand_kits AS PERMISSIVE FOR SELECT TO public
  USING (((auth.uid() = owner_id) OR is_admin(auth.uid()) OR is_team_owner_or_admin_of_member(auth.uid(), owner_id)));
CREATE POLICY brand_kits_update ON public.brand_kits AS PERMISSIVE FOR UPDATE TO public
  USING (((auth.uid() = owner_id) OR is_admin(auth.uid())))
  WITH CHECK (((auth.uid() = owner_id) OR is_admin(auth.uid())));
CREATE TRIGGER trg_brand_kits_single_default AFTER INSERT OR UPDATE OF is_default ON public.brand_kits FOR EACH ROW WHEN ((new.is_default IS TRUE)) EXECUTE FUNCTION brand_kits_enforce_single_default();
CREATE TRIGGER trg_brand_kits_updated_at BEFORE UPDATE ON public.brand_kits FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();

CREATE TABLE public.campaign_asset_images (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    campaign_asset_id uuid NOT NULL,
    campaign_id uuid NOT NULL,
    variation_index integer DEFAULT 0 NOT NULL,
    prompt text,
    file_path text,
    public_url text,
    status text DEFAULT 'queued'::text NOT NULL,
    error_message text,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT campaign_asset_images_campaign_asset_id_fkey FOREIGN KEY (campaign_asset_id) REFERENCES campaign_assets(id) ON DELETE CASCADE,
    CONSTRAINT campaign_asset_images_campaign_id_fkey FOREIGN KEY (campaign_id) REFERENCES campaigns(id) ON DELETE CASCADE,
    CONSTRAINT campaign_asset_images_pkey PRIMARY KEY (id),
    CONSTRAINT unique_asset_variation UNIQUE (campaign_asset_id, variation_index)
);

ALTER TABLE public.campaign_asset_images ENABLE ROW LEVEL SECURITY;
GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON public.campaign_asset_images TO anon;
GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON public.campaign_asset_images TO authenticated;
GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON public.campaign_asset_images TO service_role;
CREATE POLICY "Users can delete own asset images" ON public.campaign_asset_images AS PERMISSIVE FOR DELETE TO public
  USING ((EXISTS ( SELECT 1
   FROM campaigns c
  WHERE ((c.id = campaign_asset_images.campaign_id) AND (c.user_id = auth.uid())))));
CREATE POLICY "Users can insert own asset images" ON public.campaign_asset_images AS PERMISSIVE FOR INSERT TO public
  WITH CHECK ((EXISTS ( SELECT 1
   FROM campaigns c
  WHERE ((c.id = campaign_asset_images.campaign_id) AND (c.user_id = auth.uid())))));
CREATE POLICY "Users can update own asset images" ON public.campaign_asset_images AS PERMISSIVE FOR UPDATE TO public
  USING ((EXISTS ( SELECT 1
   FROM campaigns c
  WHERE ((c.id = campaign_asset_images.campaign_id) AND (c.user_id = auth.uid())))));
CREATE POLICY campaign_asset_images_select ON public.campaign_asset_images AS PERMISSIVE FOR SELECT TO public
  USING ((EXISTS ( SELECT 1
   FROM campaigns c
  WHERE ((c.id = campaign_asset_images.campaign_id) AND ((c.user_id = auth.uid()) OR is_admin(auth.uid()) OR is_team_owner_or_admin_of_member(auth.uid(), c.user_id) OR (EXISTS ( SELECT 1
           FROM asset_shares s
          WHERE ((s.shared_with = auth.uid()) AND (s.resource_type = 'campaign'::text) AND (s.resource_id = c.id)))))))));
CREATE TRIGGER update_campaign_asset_images_updated_at BEFORE UPDATE ON public.campaign_asset_images FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();

CREATE TABLE public.campaign_asset_versions (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    campaign_asset_id uuid NOT NULL,
    campaign_id uuid NOT NULL,
    version_number integer NOT NULL,
    content jsonb DEFAULT '{}'::jsonb NOT NULL,
    text_content text,
    file_path text,
    created_by uuid,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT campaign_asset_versions_campaign_asset_id_fkey FOREIGN KEY (campaign_asset_id) REFERENCES campaign_assets(id) ON DELETE CASCADE,
    CONSTRAINT campaign_asset_versions_campaign_id_fkey FOREIGN KEY (campaign_id) REFERENCES campaigns(id) ON DELETE CASCADE,
    CONSTRAINT campaign_asset_versions_created_by_fkey FOREIGN KEY (created_by) REFERENCES profiles(id) ON DELETE SET NULL,
    CONSTRAINT campaign_asset_versions_pkey PRIMARY KEY (id)
);
CREATE INDEX idx_asset_versions_asset_id ON public.campaign_asset_versions USING btree (campaign_asset_id);
CREATE INDEX idx_asset_versions_campaign_id ON public.campaign_asset_versions USING btree (campaign_id);
ALTER TABLE public.campaign_asset_versions ENABLE ROW LEVEL SECURITY;
GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON public.campaign_asset_versions TO anon;
GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON public.campaign_asset_versions TO authenticated;
GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON public.campaign_asset_versions TO service_role;
CREATE POLICY "Users can insert own asset versions" ON public.campaign_asset_versions AS PERMISSIVE FOR INSERT TO public
  WITH CHECK ((EXISTS ( SELECT 1
   FROM campaigns c
  WHERE ((c.id = campaign_asset_versions.campaign_id) AND (c.user_id = auth.uid())))));
CREATE POLICY campaign_asset_versions_select ON public.campaign_asset_versions AS PERMISSIVE FOR SELECT TO public
  USING ((EXISTS ( SELECT 1
   FROM campaigns c
  WHERE ((c.id = campaign_asset_versions.campaign_id) AND ((c.user_id = auth.uid()) OR is_admin(auth.uid()) OR is_team_owner_or_admin_of_member(auth.uid(), c.user_id))))));


CREATE TABLE public.campaign_assets (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    campaign_id uuid NOT NULL,
    asset_type text NOT NULL,
    title text NOT NULL,
    content jsonb DEFAULT '{}'::jsonb NOT NULL,
    text_content text,
    file_path text,
    preview_url text,
    version_number integer DEFAULT 1 NOT NULL,
    status text DEFAULT 'queued'::text NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT campaign_assets_status_check CHECK ((status = ANY (ARRAY['queued'::text, 'generating'::text, 'completed'::text, 'failed'::text]))),
    CONSTRAINT campaign_assets_campaign_id_fkey FOREIGN KEY (campaign_id) REFERENCES campaigns(id) ON DELETE CASCADE,
    CONSTRAINT campaign_assets_pkey PRIMARY KEY (id)
);
CREATE INDEX idx_campaign_assets_campaign ON public.campaign_assets USING btree (campaign_id, asset_type);
CREATE INDEX idx_campaign_assets_campaign_id ON public.campaign_assets USING btree (campaign_id);
CREATE INDEX idx_campaign_assets_status ON public.campaign_assets USING btree (status);
ALTER TABLE public.campaign_assets ENABLE ROW LEVEL SECURITY;
GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON public.campaign_assets TO anon;
GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON public.campaign_assets TO authenticated;
GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON public.campaign_assets TO service_role;
CREATE POLICY "Users can delete own campaign assets" ON public.campaign_assets AS PERMISSIVE FOR DELETE TO public
  USING ((EXISTS ( SELECT 1
   FROM campaigns c
  WHERE ((c.id = campaign_assets.campaign_id) AND (c.user_id = auth.uid())))));
CREATE POLICY "Users can insert own campaign assets" ON public.campaign_assets AS PERMISSIVE FOR INSERT TO public
  WITH CHECK ((EXISTS ( SELECT 1
   FROM campaigns c
  WHERE ((c.id = campaign_assets.campaign_id) AND (c.user_id = auth.uid())))));
CREATE POLICY "Users can update own campaign assets" ON public.campaign_assets AS PERMISSIVE FOR UPDATE TO public
  USING ((EXISTS ( SELECT 1
   FROM campaigns c
  WHERE ((c.id = campaign_assets.campaign_id) AND (c.user_id = auth.uid())))));
CREATE POLICY campaign_assets_select ON public.campaign_assets AS PERMISSIVE FOR SELECT TO public
  USING ((EXISTS ( SELECT 1
   FROM campaigns c
  WHERE ((c.id = campaign_assets.campaign_id) AND ((c.user_id = auth.uid()) OR is_admin(auth.uid()) OR is_team_owner_or_admin_of_member(auth.uid(), c.user_id) OR (EXISTS ( SELECT 1
           FROM asset_shares s
          WHERE ((s.shared_with = auth.uid()) AND (s.resource_type = 'campaign'::text) AND (s.resource_id = c.id)))))))));
CREATE TRIGGER update_campaign_assets_updated_at BEFORE UPDATE ON public.campaign_assets FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();

CREATE TABLE public.campaign_inputs (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    campaign_id uuid NOT NULL,
    user_id uuid NOT NULL,
    input_type text NOT NULL,
    file_name text NOT NULL,
    file_path text NOT NULL,
    mime_type text,
    size_bytes bigint,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT campaign_inputs_campaign_id_fkey FOREIGN KEY (campaign_id) REFERENCES campaigns(id) ON DELETE CASCADE,
    CONSTRAINT campaign_inputs_user_id_fkey FOREIGN KEY (user_id) REFERENCES profiles(id) ON DELETE CASCADE,
    CONSTRAINT campaign_inputs_pkey PRIMARY KEY (id)
);
CREATE INDEX idx_campaign_inputs_campaign_id ON public.campaign_inputs USING btree (campaign_id);
CREATE INDEX idx_campaign_inputs_user_id ON public.campaign_inputs USING btree (user_id);
ALTER TABLE public.campaign_inputs ENABLE ROW LEVEL SECURITY;
GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON public.campaign_inputs TO anon;
GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON public.campaign_inputs TO authenticated;
GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON public.campaign_inputs TO service_role;
CREATE POLICY "Users can delete own campaign inputs" ON public.campaign_inputs AS PERMISSIVE FOR DELETE TO public
  USING ((auth.uid() = user_id));
CREATE POLICY "Users can insert own campaign inputs" ON public.campaign_inputs AS PERMISSIVE FOR INSERT TO public
  WITH CHECK ((auth.uid() = user_id));
CREATE POLICY campaign_inputs_select ON public.campaign_inputs AS PERMISSIVE FOR SELECT TO public
  USING (((auth.uid() = user_id) OR is_admin(auth.uid()) OR (EXISTS ( SELECT 1
   FROM campaigns c
  WHERE ((c.id = campaign_inputs.campaign_id) AND is_team_owner_or_admin_of_member(auth.uid(), c.user_id))))));


CREATE TABLE public.campaigns (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    user_id uuid NOT NULL,
    avatar_id uuid NOT NULL,
    product_id uuid NOT NULL,
    name text NOT NULL,
    objective text,
    channel_mix jsonb DEFAULT '[]'::jsonb NOT NULL,
    status text DEFAULT 'draft'::text NOT NULL,
    generation_mode text DEFAULT 'full'::text NOT NULL,
    current_version_number integer DEFAULT 1 NOT NULL,
    latest_zip_path text,
    latest_zip_status text DEFAULT 'not_ready'::text NOT NULL,
    notes text,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    included_avatar_file_ids uuid[] DEFAULT '{}'::uuid[] NOT NULL,
    included_team_file_ids uuid[] DEFAULT '{}'::uuid[] NOT NULL,
    brand_kit_id uuid,
    CONSTRAINT campaigns_generation_mode_check CHECK ((generation_mode = ANY (ARRAY['full'::text, 'partial'::text]))),
    CONSTRAINT campaigns_latest_zip_status_check CHECK ((latest_zip_status = ANY (ARRAY['not_ready'::text, 'building'::text, 'ready'::text, 'failed'::text]))),
    CONSTRAINT campaigns_status_check CHECK ((status = ANY (ARRAY['draft'::text, 'queued'::text, 'generating'::text, 'completed'::text, 'failed'::text, 'archived'::text]))),
    CONSTRAINT campaigns_avatar_id_fkey FOREIGN KEY (avatar_id) REFERENCES avatars(id) ON DELETE CASCADE,
    CONSTRAINT campaigns_brand_kit_id_fkey FOREIGN KEY (brand_kit_id) REFERENCES brand_kits(id) ON DELETE SET NULL,
    CONSTRAINT campaigns_product_id_fkey FOREIGN KEY (product_id) REFERENCES products(id) ON DELETE CASCADE,
    CONSTRAINT campaigns_user_id_fkey FOREIGN KEY (user_id) REFERENCES profiles(id) ON DELETE CASCADE,
    CONSTRAINT campaigns_pkey PRIMARY KEY (id)
);
CREATE INDEX campaigns_brand_kit_id_idx ON public.campaigns USING btree (brand_kit_id);
CREATE INDEX idx_campaigns_created_at ON public.campaigns USING btree (created_at);
CREATE INDEX idx_campaigns_status ON public.campaigns USING btree (status);
CREATE INDEX idx_campaigns_user_id ON public.campaigns USING btree (user_id);
ALTER TABLE public.campaigns ENABLE ROW LEVEL SECURITY;
GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON public.campaigns TO anon;
GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON public.campaigns TO authenticated;
GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON public.campaigns TO service_role;
CREATE POLICY "Users can delete own campaigns" ON public.campaigns AS PERMISSIVE FOR DELETE TO public
  USING ((auth.uid() = user_id));
CREATE POLICY "Users can insert own campaigns" ON public.campaigns AS PERMISSIVE FOR INSERT TO public
  WITH CHECK ((auth.uid() = user_id));
CREATE POLICY "Users can update own campaigns" ON public.campaigns AS PERMISSIVE FOR UPDATE TO public
  USING ((auth.uid() = user_id));
CREATE POLICY campaigns_select ON public.campaigns AS PERMISSIVE FOR SELECT TO public
  USING (((auth.uid() = user_id) OR is_admin(auth.uid()) OR is_team_owner_or_admin_of_member(auth.uid(), user_id) OR (EXISTS ( SELECT 1
   FROM asset_shares
  WHERE ((asset_shares.shared_with = auth.uid()) AND (asset_shares.resource_type = 'campaign'::text) AND (asset_shares.resource_id = campaigns.id))))));
CREATE TRIGGER enforce_max_campaigns_per_user_trg BEFORE INSERT ON public.campaigns FOR EACH ROW EXECUTE FUNCTION enforce_max_campaigns_per_user();
CREATE TRIGGER on_campaign_completed AFTER UPDATE ON public.campaigns FOR EACH ROW EXECUTE FUNCTION notify_owner_on_campaign_complete();
CREATE TRIGGER on_owner_campaign_completed AFTER UPDATE ON public.campaigns FOR EACH ROW EXECUTE FUNCTION notify_members_on_owner_campaign_complete();
CREATE TRIGGER update_campaigns_updated_at BEFORE UPDATE ON public.campaigns FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();

CREATE TABLE public.chat_conversations (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    user_id uuid NOT NULL,
    campaign_id uuid NOT NULL,
    title text DEFAULT 'New Chat'::text NOT NULL,
    context_config jsonb DEFAULT '{}'::jsonb NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT chat_conversations_campaign_id_fkey FOREIGN KEY (campaign_id) REFERENCES campaigns(id) ON DELETE CASCADE,
    CONSTRAINT chat_conversations_user_id_fkey FOREIGN KEY (user_id) REFERENCES profiles(id) ON DELETE CASCADE,
    CONSTRAINT chat_conversations_pkey PRIMARY KEY (id)
);

ALTER TABLE public.chat_conversations ENABLE ROW LEVEL SECURITY;
GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON public.chat_conversations TO anon;
GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON public.chat_conversations TO authenticated;
GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON public.chat_conversations TO service_role;
CREATE POLICY "Users can delete own conversations" ON public.chat_conversations AS PERMISSIVE FOR DELETE TO public
  USING ((auth.uid() = user_id));
CREATE POLICY "Users can insert own conversations" ON public.chat_conversations AS PERMISSIVE FOR INSERT TO public
  WITH CHECK ((auth.uid() = user_id));
CREATE POLICY "Users can update own conversations" ON public.chat_conversations AS PERMISSIVE FOR UPDATE TO public
  USING ((auth.uid() = user_id));
CREATE POLICY chat_conversations_select ON public.chat_conversations AS PERMISSIVE FOR SELECT TO public
  USING (((auth.uid() = user_id) OR is_admin(auth.uid()) OR (EXISTS ( SELECT 1
   FROM campaigns c
  WHERE ((c.id = chat_conversations.campaign_id) AND is_team_owner_or_admin_of_member(auth.uid(), c.user_id))))));
CREATE TRIGGER update_chat_conversations_updated_at BEFORE UPDATE ON public.chat_conversations FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();

CREATE TABLE public.chat_messages (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    conversation_id uuid NOT NULL,
    role text NOT NULL,
    content text NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT chat_messages_conversation_id_fkey FOREIGN KEY (conversation_id) REFERENCES chat_conversations(id) ON DELETE CASCADE,
    CONSTRAINT chat_messages_pkey PRIMARY KEY (id)
);

ALTER TABLE public.chat_messages ENABLE ROW LEVEL SECURITY;
GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON public.chat_messages TO anon;
GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON public.chat_messages TO authenticated;
GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON public.chat_messages TO service_role;
CREATE POLICY "Admins can view all messages" ON public.chat_messages AS PERMISSIVE FOR SELECT TO public
  USING (is_admin(auth.uid()));
CREATE POLICY "Users can insert own messages" ON public.chat_messages AS PERMISSIVE FOR INSERT TO public
  WITH CHECK ((EXISTS ( SELECT 1
   FROM chat_conversations c
  WHERE ((c.id = chat_messages.conversation_id) AND (c.user_id = auth.uid())))));
CREATE POLICY "Users can view own messages" ON public.chat_messages AS PERMISSIVE FOR SELECT TO public
  USING ((EXISTS ( SELECT 1
   FROM chat_conversations c
  WHERE ((c.id = chat_messages.conversation_id) AND (c.user_id = auth.uid())))));


CREATE TABLE public.custom_assets (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    user_id uuid NOT NULL,
    campaign_id uuid NOT NULL,
    conversation_id uuid,
    chat_message_id uuid,
    title text NOT NULL,
    content text NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    structured_content jsonb,
    custom_type_label text,
    source text DEFAULT 'chat_manual'::text NOT NULL,
    images_status text DEFAULT 'none'::text NOT NULL,
    CONSTRAINT custom_assets_campaign_id_fkey FOREIGN KEY (campaign_id) REFERENCES campaigns(id) ON DELETE CASCADE,
    CONSTRAINT custom_assets_chat_message_id_fkey FOREIGN KEY (chat_message_id) REFERENCES chat_messages(id) ON DELETE SET NULL,
    CONSTRAINT custom_assets_conversation_id_fkey FOREIGN KEY (conversation_id) REFERENCES chat_conversations(id) ON DELETE SET NULL,
    CONSTRAINT custom_assets_user_id_fkey FOREIGN KEY (user_id) REFERENCES profiles(id) ON DELETE CASCADE,
    CONSTRAINT custom_assets_pkey PRIMARY KEY (id)
);
CREATE INDEX idx_custom_assets_campaign_id ON public.custom_assets USING btree (campaign_id);
CREATE INDEX idx_custom_assets_user_id ON public.custom_assets USING btree (user_id);
ALTER TABLE public.custom_assets ENABLE ROW LEVEL SECURITY;
GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON public.custom_assets TO anon;
GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON public.custom_assets TO authenticated;
GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON public.custom_assets TO service_role;
CREATE POLICY "Admins can view all custom assets" ON public.custom_assets AS PERMISSIVE FOR SELECT TO public
  USING (is_admin(auth.uid()));
CREATE POLICY "Users can delete own custom assets" ON public.custom_assets AS PERMISSIVE FOR DELETE TO public
  USING ((auth.uid() = user_id));
CREATE POLICY "Users can insert own custom assets" ON public.custom_assets AS PERMISSIVE FOR INSERT TO public
  WITH CHECK ((auth.uid() = user_id));
CREATE POLICY "Users can update own custom assets" ON public.custom_assets AS PERMISSIVE FOR UPDATE TO public
  USING ((auth.uid() = user_id));
CREATE POLICY custom_assets_select ON public.custom_assets AS PERMISSIVE FOR SELECT TO public
  USING (((auth.uid() = user_id) OR is_admin(auth.uid()) OR is_team_owner_or_admin_of_member(auth.uid(), user_id)));
CREATE TRIGGER update_custom_assets_updated_at BEFORE UPDATE ON public.custom_assets FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();

CREATE TABLE public.email_notifications (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    user_id uuid NOT NULL,
    campaign_id uuid,
    notification_type text NOT NULL,
    recipient_email text NOT NULL,
    subject text NOT NULL,
    body text NOT NULL,
    status text DEFAULT 'queued'::text NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT email_notifications_status_check CHECK ((status = ANY (ARRAY['queued'::text, 'sent'::text, 'failed'::text]))),
    CONSTRAINT email_notifications_campaign_id_fkey FOREIGN KEY (campaign_id) REFERENCES campaigns(id) ON DELETE SET NULL,
    CONSTRAINT email_notifications_user_id_fkey FOREIGN KEY (user_id) REFERENCES profiles(id) ON DELETE CASCADE,
    CONSTRAINT email_notifications_pkey PRIMARY KEY (id)
);
CREATE INDEX idx_email_notifications_status ON public.email_notifications USING btree (status);
CREATE INDEX idx_email_notifications_user_id ON public.email_notifications USING btree (user_id);
ALTER TABLE public.email_notifications ENABLE ROW LEVEL SECURITY;
GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON public.email_notifications TO anon;
GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON public.email_notifications TO authenticated;
GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON public.email_notifications TO service_role;
CREATE POLICY "Admins can view all email notifications" ON public.email_notifications AS PERMISSIVE FOR SELECT TO public
  USING (is_admin(auth.uid()));
CREATE POLICY "Users can view own email notifications" ON public.email_notifications AS PERMISSIVE FOR SELECT TO public
  USING ((auth.uid() = user_id));
CREATE TRIGGER update_email_notifications_updated_at BEFORE UPDATE ON public.email_notifications FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();

CREATE TABLE public.generation_logs (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    user_id uuid NOT NULL,
    campaign_id uuid,
    automation_job_id uuid,
    level text DEFAULT 'info'::text NOT NULL,
    event_type text NOT NULL,
    message text NOT NULL,
    metadata jsonb DEFAULT '{}'::jsonb NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT generation_logs_level_check CHECK ((level = ANY (ARRAY['info'::text, 'warning'::text, 'error'::text]))),
    CONSTRAINT generation_logs_automation_job_id_fkey FOREIGN KEY (automation_job_id) REFERENCES automation_jobs(id) ON DELETE SET NULL,
    CONSTRAINT generation_logs_campaign_id_fkey FOREIGN KEY (campaign_id) REFERENCES campaigns(id) ON DELETE SET NULL,
    CONSTRAINT generation_logs_user_id_fkey FOREIGN KEY (user_id) REFERENCES profiles(id) ON DELETE CASCADE,
    CONSTRAINT generation_logs_pkey PRIMARY KEY (id)
);
CREATE INDEX idx_generation_logs_campaign_id ON public.generation_logs USING btree (campaign_id);
CREATE INDEX idx_generation_logs_created_at ON public.generation_logs USING btree (created_at);
CREATE INDEX idx_generation_logs_job ON public.generation_logs USING btree (automation_job_id, created_at);
CREATE INDEX idx_generation_logs_user_id ON public.generation_logs USING btree (user_id);
ALTER TABLE public.generation_logs ENABLE ROW LEVEL SECURITY;
GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON public.generation_logs TO anon;
GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON public.generation_logs TO authenticated;
GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON public.generation_logs TO service_role;
CREATE POLICY "Admins can delete all generation logs" ON public.generation_logs AS PERMISSIVE FOR DELETE TO public
  USING (is_admin(auth.uid()));
CREATE POLICY "Admins can view all generation logs" ON public.generation_logs AS PERMISSIVE FOR SELECT TO public
  USING (is_admin(auth.uid()));
CREATE POLICY "Users can insert own generation logs" ON public.generation_logs AS PERMISSIVE FOR INSERT TO public
  WITH CHECK ((auth.uid() = user_id));
CREATE POLICY "Users can view own generation logs" ON public.generation_logs AS PERMISSIVE FOR SELECT TO public
  USING ((auth.uid() = user_id));


CREATE TABLE public.meta_accounts (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    connection_id uuid NOT NULL,
    platform text NOT NULL,
    external_account_id text NOT NULL,
    facebook_page_id text,
    instagram_user_id text,
    account_name text NOT NULL,
    username text,
    profile_picture_url text,
    account_type text,
    tasks text[] DEFAULT '{}'::text[] NOT NULL,
    can_publish boolean DEFAULT false NOT NULL,
    is_selected boolean DEFAULT false NOT NULL,
    status text DEFAULT 'active'::text NOT NULL,
    last_validated_at timestamp with time zone,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT meta_accounts_platform_check CHECK ((platform = ANY (ARRAY['facebook_page'::text, 'instagram'::text]))),
    CONSTRAINT meta_accounts_status_check CHECK ((status = ANY (ARRAY['active'::text, 'permission_missing'::text, 'revoked'::text, 'disconnected'::text]))),
    CONSTRAINT meta_accounts_connection_id_fkey FOREIGN KEY (connection_id) REFERENCES meta_connections(id) ON DELETE CASCADE,
    CONSTRAINT meta_accounts_pkey PRIMARY KEY (id),
    CONSTRAINT meta_accounts_unique_destination UNIQUE (connection_id, platform, external_account_id)
);
CREATE INDEX idx_meta_accounts_connection ON public.meta_accounts USING btree (connection_id);
CREATE INDEX idx_meta_accounts_selected ON public.meta_accounts USING btree (connection_id, is_selected) WHERE (is_selected = true);
ALTER TABLE public.meta_accounts ENABLE ROW LEVEL SECURITY;
GRANT MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE ON public.meta_accounts TO anon;
GRANT MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE ON public.meta_accounts TO authenticated;
GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON public.meta_accounts TO service_role;
CREATE POLICY "meta_accounts delete via connection" ON public.meta_accounts AS PERMISSIVE FOR DELETE TO authenticated
  USING (can_manage_meta_connection(connection_id, auth.uid()));
CREATE POLICY "meta_accounts insert via connection" ON public.meta_accounts AS PERMISSIVE FOR INSERT TO authenticated
  WITH CHECK (can_manage_meta_connection(connection_id, auth.uid()));
CREATE POLICY "meta_accounts select via connection" ON public.meta_accounts AS PERMISSIVE FOR SELECT TO authenticated
  USING (can_read_meta_connection(connection_id, auth.uid()));
CREATE POLICY "meta_accounts update via connection" ON public.meta_accounts AS PERMISSIVE FOR UPDATE TO authenticated
  USING (can_manage_meta_connection(connection_id, auth.uid()))
  WITH CHECK (can_manage_meta_connection(connection_id, auth.uid()));
CREATE TRIGGER trg_meta_accounts_prevent_reparent BEFORE UPDATE ON public.meta_accounts FOR EACH ROW EXECUTE FUNCTION meta_accounts_prevent_reparent();
CREATE TRIGGER trg_meta_accounts_updated_at BEFORE UPDATE ON public.meta_accounts FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();

CREATE TABLE public.meta_connections (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    user_id uuid NOT NULL,
    team_id uuid,
    meta_user_id text NOT NULL,
    meta_display_name text,
    granted_scopes text[] DEFAULT '{}'::text[] NOT NULL,
    declined_scopes text[] DEFAULT '{}'::text[] NOT NULL,
    status text DEFAULT 'active'::text NOT NULL,
    allow_team_admin_publishing boolean DEFAULT false NOT NULL,
    token_expires_at timestamp with time zone,
    last_validated_at timestamp with time zone,
    disconnected_at timestamp with time zone,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT meta_connections_status_check CHECK ((status = ANY (ARRAY['active'::text, 'reconnect_required'::text, 'revoked'::text, 'disconnected'::text]))),
    CONSTRAINT meta_connections_team_id_fkey FOREIGN KEY (team_id) REFERENCES teams(id) ON DELETE CASCADE,
    CONSTRAINT meta_connections_user_id_fkey FOREIGN KEY (user_id) REFERENCES profiles(id) ON DELETE CASCADE,
    CONSTRAINT meta_connections_pkey PRIMARY KEY (id)
);
CREATE INDEX idx_meta_connections_team ON public.meta_connections USING btree (team_id) WHERE (team_id IS NOT NULL);
CREATE INDEX idx_meta_connections_user ON public.meta_connections USING btree (user_id);
CREATE UNIQUE INDEX meta_connections_unique_active_individual ON public.meta_connections USING btree (user_id, meta_user_id) WHERE ((team_id IS NULL) AND (status = 'active'::text));
CREATE UNIQUE INDEX meta_connections_unique_active_team ON public.meta_connections USING btree (team_id, meta_user_id) WHERE ((team_id IS NOT NULL) AND (status = 'active'::text));
ALTER TABLE public.meta_connections ENABLE ROW LEVEL SECURITY;
GRANT MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE ON public.meta_connections TO anon;
GRANT MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE ON public.meta_connections TO authenticated;
GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON public.meta_connections TO service_role;
CREATE POLICY "meta_connections delete individual owner" ON public.meta_connections AS PERMISSIVE FOR DELETE TO authenticated
  USING (((team_id IS NULL) AND (user_id = auth.uid())));
CREATE POLICY "meta_connections delete team owner" ON public.meta_connections AS PERMISSIVE FOR DELETE TO authenticated
  USING (((team_id IS NOT NULL) AND is_owner_of_team(auth.uid(), team_id)));
CREATE POLICY "meta_connections insert individual" ON public.meta_connections AS PERMISSIVE FOR INSERT TO authenticated
  WITH CHECK (((team_id IS NULL) AND (user_id = auth.uid())));
CREATE POLICY "meta_connections insert team owner" ON public.meta_connections AS PERMISSIVE FOR INSERT TO authenticated
  WITH CHECK (((team_id IS NOT NULL) AND (user_id = auth.uid()) AND is_owner_of_team(auth.uid(), team_id)));
CREATE POLICY "meta_connections select app admins" ON public.meta_connections AS PERMISSIVE FOR SELECT TO authenticated
  USING (is_admin(auth.uid()));
CREATE POLICY "meta_connections select individual owner" ON public.meta_connections AS PERMISSIVE FOR SELECT TO authenticated
  USING (((team_id IS NULL) AND (user_id = auth.uid())));
CREATE POLICY "meta_connections select team members" ON public.meta_connections AS PERMISSIVE FOR SELECT TO authenticated
  USING (((team_id IS NOT NULL) AND is_team_member_or_owner(team_id, auth.uid())));
CREATE POLICY "meta_connections update individual owner" ON public.meta_connections AS PERMISSIVE FOR UPDATE TO authenticated
  USING (((team_id IS NULL) AND (user_id = auth.uid())))
  WITH CHECK (((team_id IS NULL) AND (user_id = auth.uid())));
CREATE POLICY "meta_connections update team admin when allowed" ON public.meta_connections AS PERMISSIVE FOR UPDATE TO authenticated
  USING (((team_id IS NOT NULL) AND (allow_team_admin_publishing = true) AND is_team_owner_or_admin(team_id, auth.uid()) AND (NOT is_owner_of_team(auth.uid(), team_id))))
  WITH CHECK (((team_id IS NOT NULL) AND (allow_team_admin_publishing = true) AND is_team_owner_or_admin(team_id, auth.uid())));
CREATE POLICY "meta_connections update team owner" ON public.meta_connections AS PERMISSIVE FOR UPDATE TO authenticated
  USING (((team_id IS NOT NULL) AND is_owner_of_team(auth.uid(), team_id)))
  WITH CHECK (((team_id IS NOT NULL) AND is_owner_of_team(auth.uid(), team_id)));
CREATE TRIGGER trg_meta_connections_prevent_tenant_change BEFORE UPDATE ON public.meta_connections FOR EACH ROW EXECUTE FUNCTION meta_connections_prevent_tenant_change();
CREATE TRIGGER trg_meta_connections_updated_at BEFORE UPDATE ON public.meta_connections FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();
CREATE TRIGGER trg_meta_connections_validate_team_owner BEFORE INSERT ON public.meta_connections FOR EACH ROW EXECUTE FUNCTION meta_connections_validate_team_owner();

CREATE TABLE public.meta_credentials (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    connection_id uuid NOT NULL,
    meta_account_id uuid,
    credential_kind text NOT NULL,
    token_ciphertext text NOT NULL,
    token_iv text NOT NULL,
    encryption_version integer DEFAULT 1 NOT NULL,
    token_expires_at timestamp with time zone,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT meta_credentials_credential_kind_check CHECK ((credential_kind = ANY (ARRAY['facebook_user'::text, 'facebook_page'::text, 'instagram_user'::text]))),
    CONSTRAINT meta_credentials_connection_id_fkey FOREIGN KEY (connection_id) REFERENCES meta_connections(id) ON DELETE CASCADE,
    CONSTRAINT meta_credentials_meta_account_id_fkey FOREIGN KEY (meta_account_id) REFERENCES meta_accounts(id) ON DELETE CASCADE,
    CONSTRAINT meta_credentials_pkey PRIMARY KEY (id)
);
CREATE INDEX idx_meta_credentials_account ON public.meta_credentials USING btree (meta_account_id) WHERE (meta_account_id IS NOT NULL);
CREATE INDEX idx_meta_credentials_connection ON public.meta_credentials USING btree (connection_id);
ALTER TABLE public.meta_credentials ENABLE ROW LEVEL SECURITY;
GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON public.meta_credentials TO service_role;

CREATE TRIGGER trg_meta_credentials_updated_at BEFORE UPDATE ON public.meta_credentials FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();

CREATE TABLE public.meta_data_deletion_requests (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    confirmation_code_hash text NOT NULL,
    meta_user_id text,
    status text DEFAULT 'pending'::text NOT NULL,
    requested_at timestamp with time zone DEFAULT now() NOT NULL,
    completed_at timestamp with time zone,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    error_message text,
    CONSTRAINT meta_data_deletion_requests_status_check CHECK ((status = ANY (ARRAY['pending'::text, 'processing'::text, 'completed'::text, 'failed'::text]))),
    CONSTRAINT meta_data_deletion_requests_pkey PRIMARY KEY (id),
    CONSTRAINT meta_data_deletion_requests_confirmation_code_hash_key UNIQUE (confirmation_code_hash)
);
CREATE INDEX idx_meta_data_deletion_status ON public.meta_data_deletion_requests USING btree (status);
ALTER TABLE public.meta_data_deletion_requests ENABLE ROW LEVEL SECURITY;
GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON public.meta_data_deletion_requests TO service_role;

CREATE TRIGGER trg_meta_data_deletion_updated_at BEFORE UPDATE ON public.meta_data_deletion_requests FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();

CREATE TABLE public.meta_oauth_states (
    state_hash text NOT NULL,
    user_id uuid NOT NULL,
    team_id uuid,
    return_path text DEFAULT '/settings'::text NOT NULL,
    expires_at timestamp with time zone NOT NULL,
    used_at timestamp with time zone,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT meta_oauth_states_return_path_check CHECK (((return_path ~~ '/%'::text) AND (return_path !~~ '//%'::text) AND (return_path !~~ like_escape('%\\%%'::text, '\'::text)))),
    CONSTRAINT meta_oauth_states_team_id_fkey FOREIGN KEY (team_id) REFERENCES teams(id) ON DELETE CASCADE,
    CONSTRAINT meta_oauth_states_user_id_fkey FOREIGN KEY (user_id) REFERENCES profiles(id) ON DELETE CASCADE,
    CONSTRAINT meta_oauth_states_pkey PRIMARY KEY (state_hash)
);
CREATE INDEX idx_meta_oauth_states_expires ON public.meta_oauth_states USING btree (expires_at);
ALTER TABLE public.meta_oauth_states ENABLE ROW LEVEL SECURITY;
GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON public.meta_oauth_states TO service_role;



CREATE TABLE public.notifications (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    user_id uuid NOT NULL,
    type text NOT NULL,
    title text NOT NULL,
    message text,
    data jsonb DEFAULT '{}'::jsonb NOT NULL,
    read boolean DEFAULT false NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT notifications_user_id_fkey FOREIGN KEY (user_id) REFERENCES profiles(id) ON DELETE CASCADE,
    CONSTRAINT notifications_pkey PRIMARY KEY (id)
);
CREATE INDEX idx_notifications_created_at ON public.notifications USING btree (created_at DESC);
CREATE INDEX idx_notifications_user_id ON public.notifications USING btree (user_id);
CREATE INDEX idx_notifications_user_unread ON public.notifications USING btree (user_id, read) WHERE (read = false);
ALTER TABLE public.notifications ENABLE ROW LEVEL SECURITY;
GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON public.notifications TO anon;
GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON public.notifications TO authenticated;
GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON public.notifications TO service_role;
CREATE POLICY notifications_delete ON public.notifications AS PERMISSIVE FOR DELETE TO public
  USING ((user_id = auth.uid()));
CREATE POLICY notifications_select ON public.notifications AS PERMISSIVE FOR SELECT TO public
  USING ((user_id = auth.uid()));
CREATE POLICY notifications_update ON public.notifications AS PERMISSIVE FOR UPDATE TO public
  USING ((user_id = auth.uid()));


CREATE TABLE public.product_files (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    product_id uuid NOT NULL,
    user_id uuid NOT NULL,
    folder_id uuid,
    file_name text NOT NULL,
    file_path text NOT NULL,
    mime_type text,
    size_bytes bigint DEFAULT 0 NOT NULL,
    extracted_text text,
    extraction_status text DEFAULT 'pending'::text NOT NULL,
    extraction_error text,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT product_files_extraction_status_check CHECK ((extraction_status = ANY (ARRAY['pending'::text, 'complete'::text, 'failed'::text, 'unsupported'::text]))),
    CONSTRAINT product_files_folder_id_fkey FOREIGN KEY (folder_id) REFERENCES product_folders(id) ON DELETE SET NULL,
    CONSTRAINT product_files_product_id_fkey FOREIGN KEY (product_id) REFERENCES products(id) ON DELETE CASCADE,
    CONSTRAINT product_files_user_id_fkey FOREIGN KEY (user_id) REFERENCES auth.users(id) ON DELETE CASCADE,
    CONSTRAINT product_files_pkey PRIMARY KEY (id)
);
CREATE INDEX idx_product_files_created_at ON public.product_files USING btree (created_at DESC);
CREATE INDEX idx_product_files_folder_id ON public.product_files USING btree (folder_id);
CREATE INDEX idx_product_files_product_id ON public.product_files USING btree (product_id);
CREATE INDEX idx_product_files_user_id ON public.product_files USING btree (user_id);
ALTER TABLE public.product_files ENABLE ROW LEVEL SECURITY;
GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON public.product_files TO anon;
GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON public.product_files TO authenticated;
GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON public.product_files TO service_role;
CREATE POLICY product_files_delete ON public.product_files AS PERMISSIVE FOR DELETE TO public
  USING ((auth.uid() = user_id));
CREATE POLICY product_files_insert ON public.product_files AS PERMISSIVE FOR INSERT TO public
  WITH CHECK (((auth.uid() = user_id) AND (EXISTS ( SELECT 1
   FROM products p
  WHERE ((p.id = product_files.product_id) AND (p.user_id = auth.uid()))))));
CREATE POLICY product_files_select ON public.product_files AS PERMISSIVE FOR SELECT TO public
  USING (((auth.uid() = user_id) OR is_admin(auth.uid()) OR is_team_owner_or_admin_of_member(auth.uid(), user_id)));
CREATE POLICY product_files_update ON public.product_files AS PERMISSIVE FOR UPDATE TO public
  USING ((auth.uid() = user_id))
  WITH CHECK ((auth.uid() = user_id));


CREATE TABLE public.product_folders (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    product_id uuid NOT NULL,
    user_id uuid NOT NULL,
    parent_id uuid,
    name text NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT product_folders_parent_id_fkey FOREIGN KEY (parent_id) REFERENCES product_folders(id) ON DELETE CASCADE,
    CONSTRAINT product_folders_product_id_fkey FOREIGN KEY (product_id) REFERENCES products(id) ON DELETE CASCADE,
    CONSTRAINT product_folders_user_id_fkey FOREIGN KEY (user_id) REFERENCES auth.users(id) ON DELETE CASCADE,
    CONSTRAINT product_folders_pkey PRIMARY KEY (id)
);
CREATE INDEX idx_product_folders_parent_id ON public.product_folders USING btree (parent_id);
CREATE INDEX idx_product_folders_product_id ON public.product_folders USING btree (product_id);
ALTER TABLE public.product_folders ENABLE ROW LEVEL SECURITY;
GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON public.product_folders TO anon;
GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON public.product_folders TO authenticated;
GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON public.product_folders TO service_role;
CREATE POLICY product_folders_delete ON public.product_folders AS PERMISSIVE FOR DELETE TO public
  USING ((auth.uid() = user_id));
CREATE POLICY product_folders_insert ON public.product_folders AS PERMISSIVE FOR INSERT TO public
  WITH CHECK (((auth.uid() = user_id) AND (EXISTS ( SELECT 1
   FROM products p
  WHERE ((p.id = product_folders.product_id) AND (p.user_id = auth.uid()))))));
CREATE POLICY product_folders_select ON public.product_folders AS PERMISSIVE FOR SELECT TO public
  USING (((auth.uid() = user_id) OR is_admin(auth.uid()) OR is_team_owner_or_admin_of_member(auth.uid(), user_id)));
CREATE POLICY product_folders_update ON public.product_folders AS PERMISSIVE FOR UPDATE TO public
  USING ((auth.uid() = user_id))
  WITH CHECK ((auth.uid() = user_id));


CREATE TABLE public.products (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    user_id uuid NOT NULL,
    name text NOT NULL,
    category text,
    description text DEFAULT ''::text NOT NULL,
    key_features jsonb DEFAULT '[]'::jsonb NOT NULL,
    benefits jsonb DEFAULT '[]'::jsonb NOT NULL,
    pricing text,
    usp text,
    offer_details text,
    brand_voice text,
    call_to_action text,
    notes text,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT products_user_id_fkey FOREIGN KEY (user_id) REFERENCES profiles(id) ON DELETE CASCADE,
    CONSTRAINT products_pkey PRIMARY KEY (id)
);
CREATE INDEX idx_products_user_id ON public.products USING btree (user_id);
ALTER TABLE public.products ENABLE ROW LEVEL SECURITY;
GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON public.products TO anon;
GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON public.products TO authenticated;
GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON public.products TO service_role;
CREATE POLICY "Users can delete own products" ON public.products AS PERMISSIVE FOR DELETE TO public
  USING ((auth.uid() = user_id));
CREATE POLICY "Users can insert own products" ON public.products AS PERMISSIVE FOR INSERT TO public
  WITH CHECK ((auth.uid() = user_id));
CREATE POLICY "Users can update own products" ON public.products AS PERMISSIVE FOR UPDATE TO public
  USING ((auth.uid() = user_id));
CREATE POLICY products_select ON public.products AS PERMISSIVE FOR SELECT TO public
  USING (((auth.uid() = user_id) OR is_admin(auth.uid()) OR is_active_member_of_owner(auth.uid(), user_id) OR is_team_owner_or_admin_of_member(auth.uid(), user_id)));
CREATE TRIGGER on_owner_product_created AFTER INSERT ON public.products FOR EACH ROW EXECUTE FUNCTION notify_members_on_owner_product_create();
CREATE TRIGGER update_products_updated_at BEFORE UPDATE ON public.products FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();

CREATE TABLE public.profiles (
    id uuid NOT NULL,
    email text NOT NULL,
    full_name text,
    role text DEFAULT 'user'::text NOT NULL,
    avatar_url text,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    notification_preferences jsonb DEFAULT '{"weekly_summary": false, "campaign_failed": true, "team_invitation": true, "campaign_complete": true, "team_asset_shared": true, "team_member_avatar": true, "team_member_campaign": true}'::jsonb NOT NULL,
    active_team_id uuid,
    CONSTRAINT profiles_role_check CHECK ((role = ANY (ARRAY['admin'::text, 'user'::text]))),
    CONSTRAINT profiles_active_team_id_fkey FOREIGN KEY (active_team_id) REFERENCES teams(id) ON DELETE SET NULL,
    CONSTRAINT profiles_id_fkey FOREIGN KEY (id) REFERENCES auth.users(id) ON DELETE CASCADE,
    CONSTRAINT profiles_pkey PRIMARY KEY (id)
);

ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;
GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON public.profiles TO anon;
GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON public.profiles TO authenticated;
GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON public.profiles TO service_role;
CREATE POLICY "Admins can update any profile" ON public.profiles AS PERMISSIVE FOR UPDATE TO authenticated
  USING (is_admin(auth.uid()))
  WITH CHECK (is_admin(auth.uid()));
CREATE POLICY "Admins can view all profiles" ON public.profiles AS PERMISSIVE FOR SELECT TO public
  USING (is_admin(auth.uid()));
CREATE POLICY "Team members can view team owner profile" ON public.profiles AS PERMISSIVE FOR SELECT TO public
  USING (is_active_member_of_owner(auth.uid(), id));
CREATE POLICY "Team owners can view member profiles" ON public.profiles AS PERMISSIVE FOR SELECT TO public
  USING (is_team_owner_of_member(auth.uid(), id));
CREATE POLICY "Users can insert own profile" ON public.profiles AS PERMISSIVE FOR INSERT TO public
  WITH CHECK ((auth.uid() = id));
CREATE POLICY "Users can update own profile" ON public.profiles AS PERMISSIVE FOR UPDATE TO public
  USING ((auth.uid() = id));
CREATE POLICY "Users can view own profile" ON public.profiles AS PERMISSIVE FOR SELECT TO public
  USING ((auth.uid() = id));
CREATE TRIGGER profiles_prevent_privilege_escalation BEFORE UPDATE ON public.profiles FOR EACH ROW EXECUTE FUNCTION prevent_profile_privilege_escalation();
CREATE TRIGGER update_profiles_updated_at BEFORE UPDATE ON public.profiles FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();

CREATE TABLE public.social_post_prepared_media (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    social_post_id uuid NOT NULL,
    source_image_id uuid NOT NULL,
    source_hash text NOT NULL,
    bucket text NOT NULL,
    path text NOT NULL,
    mime_type text NOT NULL,
    width integer NOT NULL,
    height integer NOT NULL,
    byte_size integer NOT NULL,
    ai_generated boolean DEFAULT true NOT NULL,
    prepared_at timestamp with time zone DEFAULT now() NOT NULL,
    retention_until timestamp with time zone,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT social_post_prepared_media_social_post_id_fkey FOREIGN KEY (social_post_id) REFERENCES social_posts(id) ON DELETE CASCADE,
    CONSTRAINT social_post_prepared_media_source_image_id_fkey FOREIGN KEY (source_image_id) REFERENCES campaign_asset_images(id) ON DELETE CASCADE,
    CONSTRAINT social_post_prepared_media_pkey PRIMARY KEY (id),
    CONSTRAINT social_post_prepared_media_social_post_id_source_hash_key UNIQUE (social_post_id, source_hash)
);
CREATE INDEX ix_prepared_media_post ON public.social_post_prepared_media USING btree (social_post_id);
ALTER TABLE public.social_post_prepared_media ENABLE ROW LEVEL SECURITY;
GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON public.social_post_prepared_media TO anon;
GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON public.social_post_prepared_media TO authenticated;
GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON public.social_post_prepared_media TO service_role;

CREATE TRIGGER trg_prepared_media_updated_at BEFORE UPDATE ON public.social_post_prepared_media FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();

CREATE TABLE public.social_post_targets (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    social_post_id uuid NOT NULL,
    meta_account_id uuid NOT NULL,
    platform text NOT NULL,
    caption_override text,
    status text DEFAULT 'scheduled'::text NOT NULL,
    idempotency_key text NOT NULL,
    attempt_count integer DEFAULT 0 NOT NULL,
    max_attempts integer DEFAULT 5 NOT NULL,
    next_attempt_at timestamp with time zone DEFAULT now() NOT NULL,
    locked_at timestamp with time zone,
    locked_by text,
    instagram_container_id text,
    external_post_id text,
    external_permalink text,
    meta_error_code integer,
    meta_error_subcode integer,
    last_error text,
    published_at timestamp with time zone,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT social_post_targets_platform_check CHECK ((platform = ANY (ARRAY['facebook_page'::text, 'instagram'::text]))),
    CONSTRAINT social_post_targets_status_check CHECK ((status = ANY (ARRAY['scheduled'::text, 'publishing'::text, 'published'::text, 'retry_wait'::text, 'failed'::text, 'cancelled'::text]))),
    CONSTRAINT social_post_targets_meta_account_id_fkey FOREIGN KEY (meta_account_id) REFERENCES meta_accounts(id) ON DELETE RESTRICT,
    CONSTRAINT social_post_targets_social_post_id_fkey FOREIGN KEY (social_post_id) REFERENCES social_posts(id) ON DELETE CASCADE,
    CONSTRAINT social_post_targets_pkey PRIMARY KEY (id),
    CONSTRAINT social_post_targets_idempotency_key_key UNIQUE (idempotency_key)
);
CREATE INDEX idx_social_post_targets_due ON public.social_post_targets USING btree (status, next_attempt_at) WHERE (status = ANY (ARRAY['scheduled'::text, 'retry_wait'::text]));
CREATE INDEX idx_social_post_targets_lock ON public.social_post_targets USING btree (locked_at) WHERE (locked_at IS NOT NULL);
CREATE INDEX idx_social_post_targets_post ON public.social_post_targets USING btree (social_post_id);
ALTER TABLE public.social_post_targets ENABLE ROW LEVEL SECURITY;
GRANT MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE ON public.social_post_targets TO anon;
GRANT MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE ON public.social_post_targets TO authenticated;
GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON public.social_post_targets TO service_role;
CREATE POLICY "social_post_targets delete via post" ON public.social_post_targets AS PERMISSIVE FOR DELETE TO authenticated
  USING (can_manage_social_post(social_post_id, auth.uid()));
CREATE POLICY "social_post_targets insert via post" ON public.social_post_targets AS PERMISSIVE FOR INSERT TO authenticated
  WITH CHECK (can_manage_social_post(social_post_id, auth.uid()));
CREATE POLICY "social_post_targets select via post" ON public.social_post_targets AS PERMISSIVE FOR SELECT TO authenticated
  USING (can_read_social_post(social_post_id, auth.uid()));
CREATE POLICY "social_post_targets update via post" ON public.social_post_targets AS PERMISSIVE FOR UPDATE TO authenticated
  USING (can_manage_social_post(social_post_id, auth.uid()))
  WITH CHECK (can_manage_social_post(social_post_id, auth.uid()));
CREATE TRIGGER trg_social_post_targets_guard_update BEFORE UPDATE ON public.social_post_targets FOR EACH ROW EXECUTE FUNCTION social_post_targets_guard_update();
CREATE TRIGGER trg_social_post_targets_reconcile AFTER INSERT OR DELETE OR UPDATE OF status ON public.social_post_targets FOR EACH ROW EXECUTE FUNCTION reconcile_social_post_status();
CREATE TRIGGER trg_social_post_targets_updated_at BEFORE UPDATE ON public.social_post_targets FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();

CREATE TABLE public.social_posts (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    user_id uuid NOT NULL,
    team_id uuid,
    campaign_id uuid,
    campaign_asset_id uuid,
    campaign_asset_image_id uuid,
    title text,
    caption_snapshot text NOT NULL,
    media_bucket text NOT NULL,
    media_path text NOT NULL,
    media_mime_type text,
    ai_generated boolean DEFAULT true NOT NULL,
    scheduled_at timestamp with time zone NOT NULL,
    scheduled_timezone text NOT NULL,
    status text DEFAULT 'draft'::text NOT NULL,
    created_by uuid NOT NULL,
    updated_by uuid,
    last_error text,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    cancelled_at timestamp with time zone,
    published_at timestamp with time zone,
    CONSTRAINT social_posts_status_check CHECK ((status = ANY (ARRAY['draft'::text, 'scheduled'::text, 'publishing'::text, 'partially_published'::text, 'published'::text, 'failed'::text, 'cancelled'::text]))),
    CONSTRAINT social_posts_campaign_asset_id_fkey FOREIGN KEY (campaign_asset_id) REFERENCES campaign_assets(id) ON DELETE SET NULL,
    CONSTRAINT social_posts_campaign_asset_image_id_fkey FOREIGN KEY (campaign_asset_image_id) REFERENCES campaign_asset_images(id) ON DELETE SET NULL,
    CONSTRAINT social_posts_campaign_id_fkey FOREIGN KEY (campaign_id) REFERENCES campaigns(id) ON DELETE SET NULL,
    CONSTRAINT social_posts_created_by_fkey FOREIGN KEY (created_by) REFERENCES profiles(id),
    CONSTRAINT social_posts_team_id_fkey FOREIGN KEY (team_id) REFERENCES teams(id) ON DELETE CASCADE,
    CONSTRAINT social_posts_updated_by_fkey FOREIGN KEY (updated_by) REFERENCES profiles(id),
    CONSTRAINT social_posts_user_id_fkey FOREIGN KEY (user_id) REFERENCES profiles(id) ON DELETE CASCADE,
    CONSTRAINT social_posts_pkey PRIMARY KEY (id)
);
CREATE INDEX idx_social_posts_campaign ON public.social_posts USING btree (campaign_id) WHERE (campaign_id IS NOT NULL);
CREATE INDEX idx_social_posts_status_scheduled ON public.social_posts USING btree (status, scheduled_at);
CREATE INDEX idx_social_posts_team ON public.social_posts USING btree (team_id) WHERE (team_id IS NOT NULL);
CREATE INDEX idx_social_posts_user ON public.social_posts USING btree (user_id);
ALTER TABLE public.social_posts ENABLE ROW LEVEL SECURITY;
GRANT MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE ON public.social_posts TO anon;
GRANT MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE ON public.social_posts TO authenticated;
GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON public.social_posts TO service_role;
CREATE POLICY "social_posts delete individual" ON public.social_posts AS PERMISSIVE FOR DELETE TO authenticated
  USING (((team_id IS NULL) AND (user_id = auth.uid())));
CREATE POLICY "social_posts delete team owner" ON public.social_posts AS PERMISSIVE FOR DELETE TO authenticated
  USING (((team_id IS NOT NULL) AND is_owner_of_team(auth.uid(), team_id)));
CREATE POLICY "social_posts insert individual" ON public.social_posts AS PERMISSIVE FOR INSERT TO authenticated
  WITH CHECK (((team_id IS NULL) AND (user_id = auth.uid()) AND (created_by = auth.uid())));
CREATE POLICY "social_posts insert team admin when allowed" ON public.social_posts AS PERMISSIVE FOR INSERT TO authenticated
  WITH CHECK (((team_id IS NOT NULL) AND (created_by = auth.uid()) AND is_team_owner_or_admin(team_id, auth.uid()) AND (EXISTS ( SELECT 1
   FROM meta_connections mc
  WHERE ((mc.team_id = social_posts.team_id) AND (mc.allow_team_admin_publishing = true) AND (mc.status = 'active'::text))))));
CREATE POLICY "social_posts insert team owner" ON public.social_posts AS PERMISSIVE FOR INSERT TO authenticated
  WITH CHECK (((team_id IS NOT NULL) AND (created_by = auth.uid()) AND is_owner_of_team(auth.uid(), team_id)));
CREATE POLICY "social_posts select admin" ON public.social_posts AS PERMISSIVE FOR SELECT TO authenticated
  USING (is_admin(auth.uid()));
CREATE POLICY "social_posts select individual" ON public.social_posts AS PERMISSIVE FOR SELECT TO authenticated
  USING (((team_id IS NULL) AND (user_id = auth.uid())));
CREATE POLICY "social_posts select team member" ON public.social_posts AS PERMISSIVE FOR SELECT TO authenticated
  USING (((team_id IS NOT NULL) AND is_team_member_or_owner(team_id, auth.uid())));
CREATE POLICY "social_posts update individual" ON public.social_posts AS PERMISSIVE FOR UPDATE TO authenticated
  USING (((team_id IS NULL) AND (user_id = auth.uid())))
  WITH CHECK (((team_id IS NULL) AND (user_id = auth.uid())));
CREATE POLICY "social_posts update team admin when allowed" ON public.social_posts AS PERMISSIVE FOR UPDATE TO authenticated
  USING (((team_id IS NOT NULL) AND is_team_owner_or_admin(team_id, auth.uid()) AND (EXISTS ( SELECT 1
   FROM meta_connections mc
  WHERE ((mc.team_id = social_posts.team_id) AND (mc.allow_team_admin_publishing = true) AND (mc.status = 'active'::text))))))
  WITH CHECK (((team_id IS NOT NULL) AND is_team_owner_or_admin(team_id, auth.uid())));
CREATE POLICY "social_posts update team owner" ON public.social_posts AS PERMISSIVE FOR UPDATE TO authenticated
  USING (((team_id IS NOT NULL) AND is_owner_of_team(auth.uid(), team_id)))
  WITH CHECK (((team_id IS NOT NULL) AND is_owner_of_team(auth.uid(), team_id)));
CREATE TRIGGER trg_social_posts_guard_update BEFORE UPDATE ON public.social_posts FOR EACH ROW EXECUTE FUNCTION social_posts_guard_update();
CREATE TRIGGER trg_social_posts_updated_at BEFORE UPDATE ON public.social_posts FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();

CREATE TABLE public.social_publish_attempts (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    target_id uuid NOT NULL,
    attempt_number integer NOT NULL,
    started_at timestamp with time zone DEFAULT now() NOT NULL,
    completed_at timestamp with time zone,
    outcome text,
    http_status integer,
    meta_error_code integer,
    meta_error_subcode integer,
    message text,
    metadata jsonb DEFAULT '{}'::jsonb NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT social_publish_attempts_outcome_check CHECK ((outcome = ANY (ARRAY['succeeded'::text, 'retry'::text, 'failed'::text]))),
    CONSTRAINT social_publish_attempts_target_id_fkey FOREIGN KEY (target_id) REFERENCES social_post_targets(id) ON DELETE CASCADE,
    CONSTRAINT social_publish_attempts_pkey PRIMARY KEY (id)
);
CREATE INDEX idx_social_publish_attempts_target ON public.social_publish_attempts USING btree (target_id, attempt_number);
CREATE UNIQUE INDEX ux_social_publish_attempts_target_attempt ON public.social_publish_attempts USING btree (target_id, attempt_number);
ALTER TABLE public.social_publish_attempts ENABLE ROW LEVEL SECURITY;
GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON public.social_publish_attempts TO anon;
GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON public.social_publish_attempts TO authenticated;
GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON public.social_publish_attempts TO service_role;
CREATE POLICY attempts_select_via_target ON public.social_publish_attempts AS PERMISSIVE FOR SELECT TO authenticated
  USING (can_read_social_post(target_id, auth.uid()));
CREATE POLICY "social_publish_attempts select via target" ON public.social_publish_attempts AS PERMISSIVE FOR SELECT TO authenticated
  USING ((EXISTS ( SELECT 1
   FROM social_post_targets t
  WHERE ((t.id = social_publish_attempts.target_id) AND can_read_social_post(t.social_post_id, auth.uid())))));


CREATE TABLE public.team_files (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    team_id uuid NOT NULL,
    uploaded_by uuid NOT NULL,
    file_name text NOT NULL,
    file_path text NOT NULL,
    mime_type text,
    size_bytes bigint DEFAULT 0 NOT NULL,
    extracted_text text,
    extraction_status text DEFAULT 'pending'::text NOT NULL,
    extraction_error text,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT team_files_extraction_status_check CHECK ((extraction_status = ANY (ARRAY['pending'::text, 'complete'::text, 'failed'::text, 'unsupported'::text]))),
    CONSTRAINT team_files_team_id_fkey FOREIGN KEY (team_id) REFERENCES teams(id) ON DELETE CASCADE,
    CONSTRAINT team_files_uploaded_by_fkey FOREIGN KEY (uploaded_by) REFERENCES auth.users(id) ON DELETE CASCADE,
    CONSTRAINT team_files_pkey PRIMARY KEY (id)
);
CREATE INDEX idx_team_files_created_at ON public.team_files USING btree (created_at DESC);
CREATE INDEX idx_team_files_team_id ON public.team_files USING btree (team_id);
CREATE INDEX idx_team_files_uploaded_by ON public.team_files USING btree (uploaded_by);
ALTER TABLE public.team_files ENABLE ROW LEVEL SECURITY;
GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON public.team_files TO anon;
GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON public.team_files TO authenticated;
GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON public.team_files TO service_role;
CREATE POLICY team_files_delete ON public.team_files AS PERMISSIVE FOR DELETE TO authenticated
  USING (is_team_owner_or_admin(team_id, auth.uid()));
CREATE POLICY team_files_insert ON public.team_files AS PERMISSIVE FOR INSERT TO authenticated
  WITH CHECK (((uploaded_by = auth.uid()) AND is_team_owner_or_admin(team_id, auth.uid())));
CREATE POLICY team_files_select ON public.team_files AS PERMISSIVE FOR SELECT TO authenticated
  USING ((is_admin(auth.uid()) OR is_team_member_or_owner(team_id, auth.uid())));


CREATE TABLE public.team_invitations (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    team_id uuid NOT NULL,
    email text,
    token uuid DEFAULT gen_random_uuid() NOT NULL,
    invited_by uuid NOT NULL,
    status text DEFAULT 'pending'::text NOT NULL,
    expires_at timestamp with time zone DEFAULT (now() + '7 days'::interval) NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT team_invitations_status_check CHECK ((status = ANY (ARRAY['pending'::text, 'accepted'::text, 'cancelled'::text, 'expired'::text]))),
    CONSTRAINT team_invitations_invited_by_fkey FOREIGN KEY (invited_by) REFERENCES profiles(id) ON DELETE CASCADE,
    CONSTRAINT team_invitations_team_id_fkey FOREIGN KEY (team_id) REFERENCES teams(id) ON DELETE CASCADE,
    CONSTRAINT team_invitations_pkey PRIMARY KEY (id),
    CONSTRAINT team_invitations_token_key UNIQUE (token)
);

ALTER TABLE public.team_invitations ENABLE ROW LEVEL SECURITY;
GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON public.team_invitations TO anon;
GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON public.team_invitations TO authenticated;
GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON public.team_invitations TO service_role;
CREATE POLICY team_invitations_insert ON public.team_invitations AS PERMISSIVE FOR INSERT TO public
  WITH CHECK (is_owner_of_team(auth.uid(), team_id));
CREATE POLICY team_invitations_select ON public.team_invitations AS PERMISSIVE FOR SELECT TO public
  USING (is_owner_of_team(auth.uid(), team_id));
CREATE POLICY team_invitations_update ON public.team_invitations AS PERMISSIVE FOR UPDATE TO public
  USING (is_owner_of_team(auth.uid(), team_id));


CREATE TABLE public.team_members (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    team_id uuid NOT NULL,
    user_id uuid NOT NULL,
    invited_by uuid,
    status text DEFAULT 'active'::text NOT NULL,
    joined_at timestamp with time zone DEFAULT now() NOT NULL,
    join_source text DEFAULT 'invite'::text NOT NULL,
    role text DEFAULT 'member'::text NOT NULL,
    CONSTRAINT team_members_role_check CHECK ((role = ANY (ARRAY['member'::text, 'admin'::text]))),
    CONSTRAINT team_members_status_check CHECK ((status = ANY (ARRAY['active'::text, 'removed'::text]))),
    CONSTRAINT team_members_invited_by_fkey FOREIGN KEY (invited_by) REFERENCES profiles(id) ON DELETE SET NULL,
    CONSTRAINT team_members_team_id_fkey FOREIGN KEY (team_id) REFERENCES teams(id) ON DELETE CASCADE,
    CONSTRAINT team_members_user_id_fkey FOREIGN KEY (user_id) REFERENCES profiles(id) ON DELETE CASCADE,
    CONSTRAINT team_members_pkey PRIMARY KEY (id),
    CONSTRAINT team_members_team_id_user_id_key UNIQUE (team_id, user_id)
);
CREATE UNIQUE INDEX team_members_team_user_unique ON public.team_members USING btree (team_id, user_id);
ALTER TABLE public.team_members ENABLE ROW LEVEL SECURITY;
GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON public.team_members TO anon;
GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON public.team_members TO authenticated;
GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON public.team_members TO service_role;
CREATE POLICY "Admins can view all team members" ON public.team_members AS PERMISSIVE FOR SELECT TO public
  USING (is_admin(auth.uid()));
CREATE POLICY team_members_delete ON public.team_members AS PERMISSIVE FOR DELETE TO public
  USING (((user_id = auth.uid()) OR is_owner_of_team(auth.uid(), team_id)));
CREATE POLICY team_members_insert ON public.team_members AS PERMISSIVE FOR INSERT TO public
  WITH CHECK (is_owner_of_team(auth.uid(), team_id));
CREATE POLICY team_members_select ON public.team_members AS PERMISSIVE FOR SELECT TO public
  USING (((user_id = auth.uid()) OR is_owner_of_team(auth.uid(), team_id)));
CREATE POLICY team_members_update ON public.team_members AS PERMISSIVE FOR UPDATE TO public
  USING (is_owner_of_team(auth.uid(), team_id));
CREATE TRIGGER on_team_member_removed AFTER DELETE OR UPDATE ON public.team_members FOR EACH ROW EXECUTE FUNCTION clear_active_team_on_member_removal();

CREATE TABLE public.teams (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    name text NOT NULL,
    owner_id uuid NOT NULL,
    max_members integer DEFAULT 10 NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT teams_owner_id_fkey FOREIGN KEY (owner_id) REFERENCES profiles(id) ON DELETE CASCADE,
    CONSTRAINT teams_pkey PRIMARY KEY (id)
);

ALTER TABLE public.teams ENABLE ROW LEVEL SECURITY;
GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON public.teams TO anon;
GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON public.teams TO authenticated;
GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON public.teams TO service_role;
CREATE POLICY "Admins can view all teams" ON public.teams AS PERMISSIVE FOR SELECT TO public
  USING (is_admin(auth.uid()));
CREATE POLICY teams_delete ON public.teams AS PERMISSIVE FOR DELETE TO public
  USING ((auth.uid() = owner_id));
CREATE POLICY teams_insert ON public.teams AS PERMISSIVE FOR INSERT TO public
  WITH CHECK ((auth.uid() = owner_id));
CREATE POLICY teams_select ON public.teams AS PERMISSIVE FOR SELECT TO public
  USING (((auth.uid() = owner_id) OR is_active_member_of_team(auth.uid(), id)));
CREATE POLICY teams_update ON public.teams AS PERMISSIVE FOR UPDATE TO public
  USING ((auth.uid() = owner_id));
CREATE TRIGGER set_teams_updated_at BEFORE UPDATE ON public.teams FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();

-- ============================================================
-- VIEWS
-- ============================================================
CREATE OR REPLACE VIEW public.social_publish_health AS
 SELECT ( SELECT count(*) AS count
           FROM social_post_targets
          WHERE ((social_post_targets.status = ANY (ARRAY['scheduled'::text, 'retry_wait'::text])) AND (social_post_targets.next_attempt_at <= now()))) AS due_count,
    ( SELECT count(*) AS count
           FROM social_post_targets
          WHERE (social_post_targets.status = 'publishing'::text)) AS publishing_count,
    ( SELECT count(*) AS count
           FROM social_post_targets
          WHERE ((social_post_targets.status = 'publishing'::text) AND (social_post_targets.locked_at < (now() - '00:05:00'::interval)))) AS stale_lock_count,
    ( SELECT count(*) AS count
           FROM social_post_targets
          WHERE (social_post_targets.status = 'retry_wait'::text)) AS retry_wait_count,
    ( SELECT count(*) AS count
           FROM social_post_targets
          WHERE (social_post_targets.status = 'failed'::text)) AS failed_count,
    ( SELECT count(*) AS count
           FROM social_post_targets
          WHERE (social_post_targets.status = 'scheduled'::text)) AS scheduled_count,
    ( SELECT job.jobname
           FROM cron.job
          WHERE (job.jobname = 'social-publish-dispatch-every-minute'::text)) AS cron_job_name,
    ( SELECT job.schedule
           FROM cron.job
          WHERE (job.jobname = 'social-publish-dispatch-every-minute'::text)) AS cron_schedule,
    ( SELECT max(d.start_time) AS max
           FROM (cron.job_run_details d
             JOIN cron.job j ON ((j.jobid = d.jobid)))
          WHERE (j.jobname = 'social-publish-dispatch-every-minute'::text)) AS cron_last_run_at,
    ( SELECT d.status
           FROM (cron.job_run_details d
             JOIN cron.job j ON ((j.jobid = d.jobid)))
          WHERE (j.jobname = 'social-publish-dispatch-every-minute'::text)
          ORDER BY d.start_time DESC
         LIMIT 1) AS cron_last_run_status;

-- ============================================================
-- FUNCTIONS
-- ============================================================
CREATE OR REPLACE FUNCTION public.admin_create_team_product(p_team_id uuid, p_payload jsonb)
 RETURNS products
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_caller uuid := auth.uid();
  v_team public.teams;
  v_product public.products;
BEGIN
  IF v_caller IS NULL THEN
    RAISE EXCEPTION 'Not authenticated';
  END IF;
  IF NOT public.is_admin(v_caller) THEN
    RAISE EXCEPTION 'Only admins can create products for a team';
  END IF;

  SELECT * INTO v_team FROM public.teams WHERE id = p_team_id;
  IF v_team.id IS NULL THEN
    RAISE EXCEPTION 'Team not found';
  END IF;

  IF (p_payload->>'name') IS NULL OR length(trim(p_payload->>'name')) = 0 THEN
    RAISE EXCEPTION 'Product name is required';
  END IF;

  INSERT INTO public.products (
    user_id, name, category, description,
    key_features, benefits,
    pricing, usp, offer_details, brand_voice, call_to_action, notes
  ) VALUES (
    v_team.owner_id,
    p_payload->>'name',
    NULLIF(p_payload->>'category',''),
    COALESCE(p_payload->>'description',''),
    COALESCE(p_payload->'key_features','[]'::jsonb),
    COALESCE(p_payload->'benefits','[]'::jsonb),
    NULLIF(p_payload->>'pricing',''),
    NULLIF(p_payload->>'usp',''),
    NULLIF(p_payload->>'offer_details',''),
    NULLIF(p_payload->>'brand_voice',''),
    NULLIF(p_payload->>'call_to_action',''),
    NULLIF(p_payload->>'notes','')
  )
  RETURNING * INTO v_product;

  INSERT INTO public.activity_logs (actor_user_id, entity_type, entity_id, action, metadata)
  VALUES (
    v_caller, 'product', v_product.id, 'admin_created_team_product',
    jsonb_build_object('team_id', p_team_id, 'team_owner_id', v_team.owner_id)
  );

  RETURN v_product;
END;
$function$
;

CREATE OR REPLACE FUNCTION public.admin_join_team(p_team_id uuid)
 RETURNS team_members
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_caller uuid := auth.uid();
  v_team public.teams;
  v_row public.team_members;
BEGIN
  IF v_caller IS NULL THEN
    RAISE EXCEPTION 'Not authenticated';
  END IF;
  IF NOT public.is_admin(v_caller) THEN
    RAISE EXCEPTION 'Only admins can join teams in support mode';
  END IF;

  SELECT * INTO v_team FROM public.teams WHERE id = p_team_id;
  IF v_team.id IS NULL THEN
    RAISE EXCEPTION 'Team not found';
  END IF;

  IF v_team.owner_id = v_caller THEN
    RAISE EXCEPTION 'Caller is already the team owner';
  END IF;

  -- Upsert membership idempotently
  IF EXISTS (SELECT 1 FROM public.team_members WHERE team_id = p_team_id AND user_id = v_caller) THEN
    UPDATE public.team_members
       SET status = 'active',
           join_source = 'admin_support',
           invited_by = COALESCE(invited_by, v_caller)
     WHERE team_id = p_team_id AND user_id = v_caller
    RETURNING * INTO v_row;
  ELSE
    INSERT INTO public.team_members (team_id, user_id, invited_by, status, join_source)
    VALUES (p_team_id, v_caller, v_caller, 'active', 'admin_support')
    RETURNING * INTO v_row;
  END IF;

  RETURN v_row;
END;
$function$
;

CREATE OR REPLACE FUNCTION public.admin_leave_team(p_team_id uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_caller uuid := auth.uid();
  v_team public.teams;
BEGIN
  IF v_caller IS NULL THEN
    RAISE EXCEPTION 'Not authenticated';
  END IF;
  IF NOT public.is_admin(v_caller) THEN
    RAISE EXCEPTION 'Only admins can use admin_leave_team';
  END IF;

  SELECT * INTO v_team FROM public.teams WHERE id = p_team_id;
  IF v_team.id IS NULL THEN
    RAISE EXCEPTION 'Team not found';
  END IF;

  -- Never affect team owner
  IF v_team.owner_id = v_caller THEN
    RAISE EXCEPTION 'Owner cannot leave their own team via admin_leave_team';
  END IF;

  -- Idempotent delete of only the admin's own row
  DELETE FROM public.team_members
   WHERE team_id = p_team_id
     AND user_id = v_caller
     AND join_source = 'admin_support';

  -- Clear active_team_id if pointing here
  UPDATE public.profiles
     SET active_team_id = NULL
   WHERE id = v_caller
     AND active_team_id = p_team_id;
END;
$function$
;

CREATE OR REPLACE FUNCTION public.admin_run_social_dispatch_now()
 RETURNS bigint
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE v_req bigint;
BEGIN
  IF NOT public.is_admin(auth.uid()) THEN
    RAISE EXCEPTION 'Admins only' USING ERRCODE = '42501';
  END IF;
  SELECT public.trigger_social_publish_dispatch() INTO v_req;
  INSERT INTO public.activity_logs (actor_user_id, entity_type, entity_id, action, metadata)
  VALUES (auth.uid(), 'system', gen_random_uuid(), 'manual_social_dispatch', jsonb_build_object('request_id', v_req));
  RETURN v_req;
END;
$function$
;

CREATE OR REPLACE FUNCTION public.admin_social_publish_health()
 RETURNS TABLE(due_count bigint, publishing_count bigint, stale_lock_count bigint, retry_wait_count bigint, failed_count bigint, scheduled_count bigint, cron_job_name text, cron_schedule text, cron_last_run_at timestamp with time zone, cron_last_run_status text)
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
BEGIN
  IF NOT public.is_admin(auth.uid()) THEN
    RAISE EXCEPTION 'Admins only' USING ERRCODE = '42501';
  END IF;
  RETURN QUERY SELECT * FROM public.social_publish_health;
END;
$function$
;

CREATE OR REPLACE FUNCTION public.brand_kits_enforce_single_default()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
BEGIN
  IF NEW.is_default IS TRUE THEN
    UPDATE public.brand_kits
       SET is_default = false
     WHERE owner_id = NEW.owner_id
       AND id <> NEW.id
       AND is_default = true;
  END IF;
  RETURN NEW;
END;
$function$
;

CREATE OR REPLACE FUNCTION public.can_manage_meta_connection(_conn_id uuid, _uid uuid)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  SELECT EXISTS (
    SELECT 1 FROM public.meta_connections c
    WHERE c.id = _conn_id
      AND (
        (c.team_id IS NULL AND c.user_id = _uid)
        OR (c.team_id IS NOT NULL AND public.is_owner_of_team(_uid, c.team_id))
        OR (
          c.team_id IS NOT NULL
          AND c.allow_team_admin_publishing = true
          AND public.is_team_owner_or_admin(c.team_id, _uid)
        )
      )
  );
$function$
;

CREATE OR REPLACE FUNCTION public.can_manage_social_post(_post_id uuid, _uid uuid)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  SELECT EXISTS (
    SELECT 1 FROM public.social_posts p
    LEFT JOIN public.meta_connections c ON c.team_id = p.team_id
    WHERE p.id = _post_id
      AND (
        (p.team_id IS NULL AND p.user_id = _uid)
        OR (p.team_id IS NOT NULL AND public.is_owner_of_team(_uid, p.team_id))
        OR (
          p.team_id IS NOT NULL
          AND public.is_team_owner_or_admin(p.team_id, _uid)
          AND EXISTS (
            SELECT 1 FROM public.meta_connections mc
            WHERE mc.team_id = p.team_id
              AND mc.allow_team_admin_publishing = true
              AND mc.status = 'active'
          )
        )
      )
  );
$function$
;

CREATE OR REPLACE FUNCTION public.can_read_meta_connection(_conn_id uuid, _uid uuid)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  SELECT EXISTS (
    SELECT 1 FROM public.meta_connections c
    WHERE c.id = _conn_id
      AND (
        (c.team_id IS NULL AND c.user_id = _uid)
        OR (c.team_id IS NOT NULL AND public.is_team_member_or_owner(c.team_id, _uid))
        OR public.is_admin(_uid)
      )
  );
$function$
;

CREATE OR REPLACE FUNCTION public.can_read_social_post(_post_id uuid, _uid uuid)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  SELECT EXISTS (
    SELECT 1 FROM public.social_posts p
    WHERE p.id = _post_id
      AND (
        (p.team_id IS NULL AND p.user_id = _uid)
        OR (p.team_id IS NOT NULL AND public.is_team_member_or_owner(p.team_id, _uid))
        OR public.is_admin(_uid)
      )
  );
$function$
;

CREATE OR REPLACE FUNCTION public.cancel_user_job(p_job_id uuid)
 RETURNS automation_jobs
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_job public.automation_jobs;
BEGIN
  UPDATE public.automation_jobs
     SET status = 'dead_letter',
         last_error = COALESCE(last_error, 'Cancelled by user'),
         locked_at = NULL,
         locked_by = NULL,
         updated_at = now()
   WHERE id = p_job_id
     AND user_id = auth.uid()
     AND status = 'queued'
  RETURNING * INTO v_job;
  IF v_job.id IS NULL THEN
    RAISE EXCEPTION 'Job not cancellable (not found, not owned, or not queued)';
  END IF;
  RETURN v_job;
END;
$function$
;

CREATE OR REPLACE FUNCTION public.claim_due_social_targets(worker_id text, batch_size integer)
 RETURNS SETOF social_post_targets
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_limit int := LEAST(GREATEST(COALESCE(batch_size, 1), 1), 25);
  v_stale_lock interval := interval '5 minutes';
BEGIN
  RETURN QUERY
  WITH candidates AS (
    SELECT t.id
      FROM public.social_post_targets t
      JOIN public.social_posts p ON p.id = t.social_post_id
      JOIN public.meta_accounts a ON a.id = t.meta_account_id
      JOIN public.meta_connections c ON c.id = a.connection_id
     WHERE (
        (t.status IN ('scheduled','retry_wait') AND t.next_attempt_at <= now())
        OR
        (t.status = 'publishing' AND t.locked_at IS NOT NULL AND t.locked_at < now() - v_stale_lock)
       )
       AND p.status IN ('scheduled','publishing','partially_published')
       AND a.is_selected = true
       AND a.status = 'active'
       AND c.status = 'active'
     ORDER BY t.next_attempt_at ASC
     FOR UPDATE OF t SKIP LOCKED
     LIMIT v_limit
  )
  UPDATE public.social_post_targets t
     SET status = 'publishing',
         locked_at = now(),
         locked_by = worker_id,
         attempt_count = t.attempt_count + 1,
         updated_at = now()
   FROM candidates
   WHERE t.id = candidates.id
  RETURNING t.*;
END;
$function$
;

CREATE OR REPLACE FUNCTION public.cleanup_expired_meta_oauth_states()
 RETURNS integer
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_count int;
BEGIN
  DELETE FROM public.meta_oauth_states
   WHERE expires_at < now() - interval '1 hour';
  GET DIAGNOSTICS v_count = ROW_COUNT;
  RETURN v_count;
END;
$function$
;

CREATE OR REPLACE FUNCTION public.clear_active_team_on_member_removal()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
BEGIN
  IF TG_OP = 'UPDATE' AND NEW.status = 'removed' AND OLD.status = 'active' THEN
    UPDATE public.profiles
    SET active_team_id = NULL
    WHERE id = NEW.user_id
      AND active_team_id = (SELECT id FROM public.teams WHERE id = NEW.team_id LIMIT 1);
  END IF;

  IF TG_OP = 'DELETE' THEN
    UPDATE public.profiles
    SET active_team_id = NULL
    WHERE id = OLD.user_id
      AND active_team_id = (SELECT id FROM public.teams WHERE id = OLD.team_id LIMIT 1);
  END IF;

  RETURN COALESCE(NEW, OLD);
END;
$function$
;

CREATE OR REPLACE FUNCTION public.clear_user_succeeded_jobs()
 RETURNS integer
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_count int;
BEGIN
  DELETE FROM public.automation_jobs
   WHERE user_id = auth.uid()
     AND status = 'succeeded';
  GET DIAGNOSTICS v_count = ROW_COUNT;
  RETURN v_count;
END;
$function$
;

CREATE OR REPLACE FUNCTION public.consume_meta_oauth_state(_state_hash text)
 RETURNS TABLE(state_hash text, user_id uuid, team_id uuid, return_path text, expires_at timestamp with time zone)
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
BEGIN
  RETURN QUERY
  UPDATE public.meta_oauth_states s
     SET used_at = now()
   WHERE s.state_hash = _state_hash
     AND s.used_at IS NULL
     AND s.expires_at > now()
  RETURNING s.state_hash, s.user_id, s.team_id, s.return_path, s.expires_at;
END;
$function$
;

CREATE OR REPLACE FUNCTION public.delete_user_job(p_job_id uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_count int;
BEGIN
  DELETE FROM public.automation_jobs
   WHERE id = p_job_id
     AND user_id = auth.uid()
     AND status IN ('succeeded','failed','dead_letter');
  GET DIAGNOSTICS v_count = ROW_COUNT;
  IF v_count = 0 THEN
    RAISE EXCEPTION 'Job not deletable (not found, not owned, or still active)';
  END IF;
END;
$function$
;

CREATE OR REPLACE FUNCTION public.demote_team_member(p_team_id uuid, p_member_user_id uuid)
 RETURNS team_members
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_caller uuid := auth.uid();
  v_team public.teams;
  v_row public.team_members;
BEGIN
  IF v_caller IS NULL THEN RAISE EXCEPTION 'Not authenticated'; END IF;
  SELECT * INTO v_team FROM public.teams WHERE id = p_team_id;
  IF v_team.id IS NULL THEN RAISE EXCEPTION 'Team not found'; END IF;
  IF v_team.owner_id <> v_caller THEN
    RAISE EXCEPTION 'Only the team owner can demote admins';
  END IF;
  IF p_member_user_id = v_team.owner_id THEN
    RAISE EXCEPTION 'Cannot change owner role';
  END IF;
  UPDATE public.team_members
     SET role = 'member'
   WHERE team_id = p_team_id
     AND user_id = p_member_user_id
     AND status = 'active'
  RETURNING * INTO v_row;
  IF v_row.id IS NULL THEN
    RAISE EXCEPTION 'Active member not found';
  END IF;
  RETURN v_row;
END; $function$
;

CREATE OR REPLACE FUNCTION public.enforce_max_campaigns_per_user()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_limit int;
  v_setting jsonb;
  v_count int;
  v_is_admin boolean;
BEGIN
  -- Admins are exempt
  SELECT public.is_admin(NEW.user_id) INTO v_is_admin;
  IF v_is_admin THEN
    RETURN NEW;
  END IF;

  SELECT value INTO v_setting FROM public.app_settings WHERE key = 'max_campaigns_per_user';

  -- Accept either a raw number or { "value": N }
  IF v_setting IS NULL THEN
    v_limit := NULL;
  ELSIF jsonb_typeof(v_setting) = 'number' THEN
    v_limit := (v_setting)::text::int;
  ELSIF jsonb_typeof(v_setting) = 'object' AND v_setting ? 'value' THEN
    BEGIN
      v_limit := (v_setting->>'value')::int;
    EXCEPTION WHEN others THEN
      v_limit := NULL;
    END;
  ELSE
    v_limit := NULL;
  END IF;

  IF v_limit IS NULL OR v_limit <= 0 THEN
    RETURN NEW; -- no limit configured
  END IF;

  SELECT count(*) INTO v_count
  FROM public.campaigns
  WHERE user_id = NEW.user_id;

  IF v_count >= v_limit THEN
    RAISE EXCEPTION 'Campaign limit reached (% of %). Contact an administrator to raise the limit.', v_count, v_limit
      USING ERRCODE = 'check_violation';
  END IF;

  RETURN NEW;
END;
$function$
;

CREATE OR REPLACE FUNCTION public.get_invitation_preview(p_token uuid)
 RETURNS TABLE(team_name text, inviter_name text, email text, expires_at timestamp with time zone, status text)
 LANGUAGE sql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  SELECT t.name, p.full_name, ti.email, ti.expires_at, ti.status
  FROM public.team_invitations ti
  JOIN public.teams t ON t.id = ti.team_id
  JOIN public.profiles p ON p.id = ti.invited_by
  WHERE ti.token = p_token;
$function$
;

CREATE OR REPLACE FUNCTION public.get_public_app_setting(p_key text)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_value jsonb;
BEGIN
  IF p_key NOT IN ('maintenance_mode', 'app_name', 'support_email') THEN
    RAISE EXCEPTION 'Setting % is not publicly readable', p_key USING ERRCODE = '42501';
  END IF;
  SELECT value INTO v_value FROM public.app_settings WHERE key = p_key;
  RETURN v_value;
END;
$function$
;

CREATE OR REPLACE FUNCTION public.get_team_member_ids(p_team_id uuid)
 RETURNS TABLE(user_id uuid)
 LANGUAGE sql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  SELECT tm.user_id FROM public.team_members tm
  WHERE tm.team_id = p_team_id AND tm.status = 'active';
$function$
;

CREATE OR REPLACE FUNCTION public.handle_new_user()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
BEGIN
  INSERT INTO public.profiles (id, email, full_name)
  VALUES (
    NEW.id,
    NEW.email,
    COALESCE(NEW.raw_user_meta_data->>'full_name', '')
  );
  RETURN NEW;
END;
$function$
;

CREATE OR REPLACE FUNCTION public.is_active_member_of_owner(_member_id uuid, _owner_user_id uuid)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  SELECT EXISTS (
    SELECT 1
    FROM public.team_members tm
    JOIN public.teams t ON t.id = tm.team_id
    WHERE tm.user_id = _member_id
      AND t.owner_id = _owner_user_id
      AND tm.status = 'active'
  );
$function$
;

CREATE OR REPLACE FUNCTION public.is_active_member_of_team(_user_id uuid, _team_id uuid)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  SELECT EXISTS (
    SELECT 1 FROM public.team_members
    WHERE team_id = _team_id AND user_id = _user_id AND status = 'active'
  );
$function$
;

CREATE OR REPLACE FUNCTION public.is_admin(_user_id uuid)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  SELECT EXISTS (
    SELECT 1 FROM public.profiles WHERE id = _user_id AND role = 'admin'
  );
$function$
;

CREATE OR REPLACE FUNCTION public.is_owner_of_team(_user_id uuid, _team_id uuid)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  SELECT EXISTS (SELECT 1 FROM public.teams WHERE id = _team_id AND owner_id = _user_id);
$function$
;

CREATE OR REPLACE FUNCTION public.is_team_admin_of_member(_admin_uid uuid, _member_uid uuid)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  SELECT EXISTS (
    SELECT 1
    FROM public.team_members tm_admin
    JOIN public.team_members tm_member
      ON tm_member.team_id = tm_admin.team_id
    WHERE tm_admin.user_id = _admin_uid
      AND tm_admin.status = 'active'
      AND tm_admin.role = 'admin'
      AND tm_member.user_id = _member_uid
      AND tm_member.status = 'active'
  )
  OR EXISTS (
    -- admin viewing the team owner's own resources
    SELECT 1
    FROM public.team_members tm_admin
    JOIN public.teams t ON t.id = tm_admin.team_id
    WHERE tm_admin.user_id = _admin_uid
      AND tm_admin.status = 'active'
      AND tm_admin.role = 'admin'
      AND t.owner_id = _member_uid
  );
$function$
;

CREATE OR REPLACE FUNCTION public.is_team_member_or_owner(_team_id uuid, _actor_uid uuid)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  SELECT EXISTS (SELECT 1 FROM public.teams WHERE id = _team_id AND owner_id = _actor_uid)
  OR EXISTS (
    SELECT 1 FROM public.team_members
    WHERE team_id = _team_id
      AND user_id = _actor_uid
      AND status = 'active'
  );
$function$
;

CREATE OR REPLACE FUNCTION public.is_team_owner_of_member(_owner_id uuid, _member_user_id uuid)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  SELECT EXISTS (
    SELECT 1
    FROM public.team_members tm
    JOIN public.teams t ON t.id = tm.team_id
    WHERE t.owner_id = _owner_id
      AND tm.user_id = _member_user_id
      AND tm.status = 'active'
  );
$function$
;

CREATE OR REPLACE FUNCTION public.is_team_owner_or_admin(_team_id uuid, _actor_uid uuid)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  SELECT EXISTS (SELECT 1 FROM public.teams WHERE id = _team_id AND owner_id = _actor_uid)
  OR EXISTS (
    SELECT 1 FROM public.team_members
    WHERE team_id = _team_id
      AND user_id = _actor_uid
      AND status = 'active'
      AND role = 'admin'
  );
$function$
;

CREATE OR REPLACE FUNCTION public.is_team_owner_or_admin_of_member(_actor_uid uuid, _member_uid uuid)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  SELECT public.is_team_owner_of_member(_actor_uid, _member_uid)
      OR public.is_team_admin_of_member(_actor_uid, _member_uid);
$function$
;

CREATE OR REPLACE FUNCTION public.meta_accounts_prevent_reparent()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO 'public'
AS $function$
BEGIN
  IF NEW.connection_id IS DISTINCT FROM OLD.connection_id THEN
    RAISE EXCEPTION 'Changing connection_id is not permitted' USING ERRCODE = '42501';
  END IF;
  RETURN NEW;
END; $function$
;

CREATE OR REPLACE FUNCTION public.meta_connections_prevent_tenant_change()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO 'public'
AS $function$
BEGIN
  IF NEW.user_id IS DISTINCT FROM OLD.user_id THEN
    RAISE EXCEPTION 'Changing user_id is not permitted' USING ERRCODE = '42501';
  END IF;
  IF NEW.team_id IS DISTINCT FROM OLD.team_id THEN
    RAISE EXCEPTION 'Changing team_id is not permitted' USING ERRCODE = '42501';
  END IF;
  RETURN NEW;
END;
$function$
;

CREATE OR REPLACE FUNCTION public.meta_connections_validate_team_owner()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_owner uuid;
BEGIN
  IF NEW.team_id IS NOT NULL THEN
    SELECT owner_id INTO v_owner FROM public.teams WHERE id = NEW.team_id;
    IF v_owner IS NULL THEN
      RAISE EXCEPTION 'Team not found' USING ERRCODE = '23503';
    END IF;
    IF NEW.user_id <> v_owner THEN
      RAISE EXCEPTION 'Team connection user_id must equal current team owner' USING ERRCODE = '42501';
    END IF;
  END IF;
  RETURN NEW;
END;
$function$
;

CREATE OR REPLACE FUNCTION public.meta_disconnect_local(_connection_id uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_now timestamptz := now();
BEGIN
  IF _connection_id IS NULL THEN
    RAISE EXCEPTION 'connection_id required';
  END IF;

  -- 1. Delete every credential first — this is the security-critical bit.
  DELETE FROM public.meta_credentials
   WHERE connection_id = _connection_id;

  -- 2. Cancel every pending target that would try to use this connection.
  UPDATE public.social_post_targets t
     SET status = 'cancelled',
         locked_at = NULL,
         locked_by = NULL,
         updated_at = v_now
   WHERE t.status IN ('scheduled','retry_wait','publishing')
     AND t.meta_account_id IN (
       SELECT id FROM public.meta_accounts WHERE connection_id = _connection_id
     );

  -- 3. Mark all destinations for this connection revoked & unselected.
  UPDATE public.meta_accounts
     SET status = 'revoked',
         can_publish = false,
         is_selected = false,
         last_validated_at = v_now,
         updated_at = v_now
   WHERE connection_id = _connection_id;

  -- 4. Mark the connection itself disconnected.
  UPDATE public.meta_connections
     SET status = 'disconnected',
         disconnected_at = v_now,
         granted_scopes = ARRAY[]::text[],
         declined_scopes = ARRAY[]::text[],
         token_expires_at = NULL,
         updated_at = v_now
   WHERE id = _connection_id;
END;
$function$
;

CREATE OR REPLACE FUNCTION public.notify_members_on_owner_avatar_create()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_team RECORD;
  v_member RECORD;
  v_owner_name TEXT;
BEGIN
  SELECT id, name INTO v_team FROM public.teams WHERE owner_id = NEW.user_id LIMIT 1;
  IF v_team.id IS NULL THEN
    RETURN NEW;
  END IF;

  SELECT full_name INTO v_owner_name FROM public.profiles WHERE id = NEW.user_id;

  FOR v_member IN
    SELECT user_id FROM public.team_members
    WHERE team_id = v_team.id AND status = 'active' AND user_id != NEW.user_id
  LOOP
    INSERT INTO public.notifications (user_id, type, title, message, data)
    VALUES (
      v_member.user_id,
      'owner_avatar_created',
      'New Avatar Available',
      COALESCE(v_owner_name, 'Team owner') || ' added a new avatar: ' || NEW.name,
      jsonb_build_object('avatar_id', NEW.id, 'owner_id', NEW.user_id)
    );
  END LOOP;
  RETURN NEW;
END;
$function$
;

CREATE OR REPLACE FUNCTION public.notify_members_on_owner_campaign_complete()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_team RECORD;
  v_member RECORD;
  v_owner_name TEXT;
BEGIN
  IF NEW.status != 'completed' OR OLD.status = 'completed' THEN
    RETURN NEW;
  END IF;

  SELECT id, name INTO v_team FROM public.teams WHERE owner_id = NEW.user_id LIMIT 1;
  IF v_team.id IS NULL THEN
    RETURN NEW;
  END IF;

  SELECT full_name INTO v_owner_name FROM public.profiles WHERE id = NEW.user_id;

  FOR v_member IN
    SELECT user_id FROM public.team_members
    WHERE team_id = v_team.id AND status = 'active' AND user_id != NEW.user_id
  LOOP
    INSERT INTO public.notifications (user_id, type, title, message, data)
    VALUES (
      v_member.user_id,
      'owner_campaign_complete',
      'New Campaign Available',
      COALESCE(v_owner_name, 'Team owner') || ' completed a new campaign: ' || NEW.name,
      jsonb_build_object('campaign_id', NEW.id, 'owner_id', NEW.user_id)
    );
  END LOOP;
  RETURN NEW;
END;
$function$
;

CREATE OR REPLACE FUNCTION public.notify_members_on_owner_product_create()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_team RECORD;
  v_member RECORD;
  v_owner_name TEXT;
BEGIN
  -- Find team where this user is owner
  SELECT id, name INTO v_team FROM public.teams WHERE owner_id = NEW.user_id LIMIT 1;
  IF v_team.id IS NULL THEN
    RETURN NEW;
  END IF;

  SELECT full_name INTO v_owner_name FROM public.profiles WHERE id = NEW.user_id;

  FOR v_member IN
    SELECT user_id FROM public.team_members
    WHERE team_id = v_team.id AND status = 'active' AND user_id != NEW.user_id
  LOOP
    INSERT INTO public.notifications (user_id, type, title, message, data)
    VALUES (
      v_member.user_id,
      'owner_product_created',
      'New Product Available',
      COALESCE(v_owner_name, 'Team owner') || ' added a new product: ' || NEW.name,
      jsonb_build_object('product_id', NEW.id, 'owner_id', NEW.user_id)
    );
  END LOOP;
  RETURN NEW;
END;
$function$
;

CREATE OR REPLACE FUNCTION public.notify_on_asset_share()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_sharer_name TEXT;
  v_resource_name TEXT;
BEGIN
  SELECT full_name INTO v_sharer_name
  FROM public.profiles WHERE id = NEW.shared_by;

  IF NEW.resource_type = 'avatar' THEN
    SELECT name INTO v_resource_name FROM public.avatars WHERE id = NEW.resource_id;
  ELSIF NEW.resource_type = 'campaign' THEN
    SELECT name INTO v_resource_name FROM public.campaigns WHERE id = NEW.resource_id;
  END IF;

  INSERT INTO public.notifications (user_id, type, title, message, data)
  VALUES (
    NEW.shared_with,
    'asset_shared',
    INITCAP(NEW.resource_type) || ' Shared With You',
    v_sharer_name || ' shared a ' || NEW.resource_type
      || ' with you: ' || COALESCE(v_resource_name, ''),
    jsonb_build_object(
      'resource_type', NEW.resource_type,
      'resource_id', NEW.resource_id)
  );
  RETURN NEW;
END; $function$
;

CREATE OR REPLACE FUNCTION public.notify_owner_on_avatar_create()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_owner_id UUID;
  v_member_name TEXT;
BEGIN
  SELECT t.owner_id INTO v_owner_id
  FROM public.team_members tm
  JOIN public.teams t ON t.id = tm.team_id
  WHERE tm.user_id = NEW.user_id AND tm.status = 'active'
  LIMIT 1;

  IF v_owner_id IS NOT NULL AND v_owner_id != NEW.user_id THEN
    SELECT full_name INTO v_member_name
    FROM public.profiles WHERE id = NEW.user_id;
    INSERT INTO public.notifications (user_id, type, title, message, data)
    VALUES (v_owner_id, 'member_avatar_created', 'New Avatar Created',
      v_member_name || ' created a new avatar: ' || NEW.name,
      jsonb_build_object('avatar_id', NEW.id, 'member_id', NEW.user_id));
  END IF;
  RETURN NEW;
END; $function$
;

CREATE OR REPLACE FUNCTION public.notify_owner_on_campaign_complete()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_owner_id UUID;
  v_member_name TEXT;
BEGIN
  IF NEW.status = 'completed' AND OLD.status != 'completed' THEN
    SELECT t.owner_id INTO v_owner_id
    FROM public.team_members tm
    JOIN public.teams t ON t.id = tm.team_id
    WHERE tm.user_id = NEW.user_id AND tm.status = 'active'
    LIMIT 1;

    IF v_owner_id IS NOT NULL AND v_owner_id != NEW.user_id THEN
      SELECT full_name INTO v_member_name
      FROM public.profiles WHERE id = NEW.user_id;
      INSERT INTO public.notifications (user_id, type, title, message, data)
      VALUES (v_owner_id, 'member_campaign_complete', 'Campaign Completed',
        v_member_name || ' completed campaign: ' || NEW.name,
        jsonb_build_object('campaign_id', NEW.id, 'member_id', NEW.user_id));
    END IF;
  END IF;
  RETURN NEW;
END; $function$
;

CREATE OR REPLACE FUNCTION public.pick_next_job(worker_id text)
 RETURNS SETOF automation_jobs
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  picked_job public.automation_jobs;
BEGIN
  SELECT * INTO picked_job
  FROM public.automation_jobs
  WHERE (
    (status = 'queued' AND run_after <= now())
    OR
    (status = 'running' AND locked_at < now() - interval '5 minutes')
  )
  ORDER BY run_after ASC
  LIMIT 1
  FOR UPDATE SKIP LOCKED;

  IF picked_job.id IS NULL THEN
    RETURN;
  END IF;

  IF picked_job.status = 'running' THEN
    IF picked_job.attempts + 1 >= picked_job.max_attempts THEN
      UPDATE public.automation_jobs
      SET status     = 'dead_letter',
          locked_at  = now(),
          locked_by  = worker_id,
          attempts   = picked_job.attempts + 1,
          last_error = 'Dead-lettered by stale-recovery: max_attempts exceeded'
      WHERE id = picked_job.id;
      RETURN;
    END IF;

    UPDATE public.automation_jobs
    SET status    = 'running',
        locked_at = now(),
        locked_by = worker_id,
        attempts  = picked_job.attempts + 1
    WHERE id = picked_job.id;
    picked_job.attempts := picked_job.attempts + 1;
  ELSE
    UPDATE public.automation_jobs
    SET status    = 'running',
        locked_at = now(),
        locked_by = worker_id
    WHERE id = picked_job.id;
  END IF;

  picked_job.status    := 'running';
  picked_job.locked_by := worker_id;
  picked_job.locked_at := now();

  RETURN NEXT picked_job;
END;
$function$
;

CREATE OR REPLACE FUNCTION public.prevent_profile_privilege_escalation()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
BEGIN
  -- Admins can change anything
  IF public.is_admin(auth.uid()) THEN
    RETURN NEW;
  END IF;
  -- Non-admins cannot change role or id
  IF NEW.role IS DISTINCT FROM OLD.role THEN
    RAISE EXCEPTION 'Changing role is not permitted' USING ERRCODE = '42501';
  END IF;
  IF NEW.id IS DISTINCT FROM OLD.id THEN
    RAISE EXCEPTION 'Changing id is not permitted' USING ERRCODE = '42501';
  END IF;
  RETURN NEW;
END;
$function$
;

CREATE OR REPLACE FUNCTION public.promote_team_member(p_team_id uuid, p_member_user_id uuid)
 RETURNS team_members
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_caller uuid := auth.uid();
  v_team public.teams;
  v_row public.team_members;
BEGIN
  IF v_caller IS NULL THEN RAISE EXCEPTION 'Not authenticated'; END IF;
  SELECT * INTO v_team FROM public.teams WHERE id = p_team_id;
  IF v_team.id IS NULL THEN RAISE EXCEPTION 'Team not found'; END IF;
  IF v_team.owner_id <> v_caller THEN
    RAISE EXCEPTION 'Only the team owner can promote members';
  END IF;
  IF p_member_user_id = v_team.owner_id THEN
    RAISE EXCEPTION 'Cannot change owner role';
  END IF;
  UPDATE public.team_members
     SET role = 'admin'
   WHERE team_id = p_team_id
     AND user_id = p_member_user_id
     AND status = 'active'
  RETURNING * INTO v_row;
  IF v_row.id IS NULL THEN
    RAISE EXCEPTION 'Active member not found';
  END IF;
  RETURN v_row;
END; $function$
;

CREATE OR REPLACE FUNCTION public.reconcile_social_post_status()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_post_id uuid;
  v_total int;
  v_published int;
  v_failed int;
  v_cancelled int;
  v_terminal int;
  v_publishing int;
  v_current_status text;
  v_new_status text;
  v_now timestamptz := now();
BEGIN
  v_post_id := COALESCE(NEW.social_post_id, OLD.social_post_id);
  IF v_post_id IS NULL THEN
    RETURN COALESCE(NEW, OLD);
  END IF;

  SELECT
    count(*)::int,
    count(*) FILTER (WHERE status = 'published')::int,
    count(*) FILTER (WHERE status = 'failed')::int,
    count(*) FILTER (WHERE status = 'cancelled')::int,
    count(*) FILTER (WHERE status IN ('published','failed','cancelled'))::int,
    count(*) FILTER (WHERE status = 'publishing')::int
  INTO v_total, v_published, v_failed, v_cancelled, v_terminal, v_publishing
  FROM public.social_post_targets
  WHERE social_post_id = v_post_id;

  IF v_total = 0 THEN
    RETURN COALESCE(NEW, OLD);
  END IF;

  SELECT status INTO v_current_status FROM public.social_posts WHERE id = v_post_id;

  -- Never overwrite a published or cancelled parent (protects successful state)
  IF v_current_status IN ('published','cancelled') THEN
    RETURN COALESCE(NEW, OLD);
  END IF;

  IF v_terminal = v_total THEN
    IF v_published = v_total THEN
      v_new_status := 'published';
    ELSIF v_cancelled = v_total THEN
      v_new_status := 'cancelled';
    ELSIF v_published = 0 AND v_failed > 0 THEN
      v_new_status := 'failed';
    ELSIF v_published > 0 THEN
      v_new_status := 'partially_published';
    ELSE
      v_new_status := v_current_status;
    END IF;
  ELSIF v_publishing > 0 THEN
    v_new_status := 'publishing';
  ELSE
    v_new_status := v_current_status;
  END IF;

  IF v_new_status IS NOT NULL AND v_new_status <> v_current_status THEN
    UPDATE public.social_posts
       SET status = v_new_status,
           published_at = CASE WHEN v_new_status IN ('published','partially_published')
                               THEN COALESCE(published_at, v_now) ELSE published_at END,
           cancelled_at = CASE WHEN v_new_status = 'cancelled'
                               THEN COALESCE(cancelled_at, v_now) ELSE cancelled_at END,
           updated_at = v_now
     WHERE id = v_post_id;
  END IF;

  RETURN COALESCE(NEW, OLD);
END;
$function$
;

CREATE OR REPLACE FUNCTION public.retry_user_job(p_job_id uuid)
 RETURNS automation_jobs
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_job public.automation_jobs;
BEGIN
  UPDATE public.automation_jobs
     SET status = 'queued',
         attempts = 0,
         locked_at = NULL,
         locked_by = NULL,
         last_error = NULL,
         run_after = now(),
         updated_at = now()
   WHERE id = p_job_id
     AND user_id = auth.uid()
     AND status IN ('failed','dead_letter')
  RETURNING * INTO v_job;
  IF v_job.id IS NULL THEN
    RAISE EXCEPTION 'Job not retryable (not found, not owned, or not failed)';
  END IF;
  RETURN v_job;
END;
$function$
;

CREATE OR REPLACE FUNCTION public.social_post_cancel(p_post_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_uid uuid := auth.uid();
  v_post public.social_posts;
  v_cancelled uuid[] := ARRAY[]::uuid[];
  v_skipped   uuid[] := ARRAY[]::uuid[];
  v_in_flight int := 0;
  v_now timestamptz := now();
  v_new_parent text;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Not authenticated' USING ERRCODE = '42501';
  END IF;
  IF NOT public.can_manage_social_post(p_post_id, v_uid) THEN
    RAISE EXCEPTION 'Not authorized to manage this post' USING ERRCODE = '42501';
  END IF;

  SELECT * INTO v_post FROM public.social_posts WHERE id = p_post_id FOR UPDATE;
  IF v_post.id IS NULL THEN
    RAISE EXCEPTION 'Post not found' USING ERRCODE = 'P0002';
  END IF;
  IF v_post.status IN ('published','cancelled') THEN
    RAISE EXCEPTION 'Post is already %', v_post.status USING ERRCODE = '55000';
  END IF;

  WITH updated AS (
    UPDATE public.social_post_targets
       SET status = 'cancelled',
           locked_at = NULL,
           locked_by = NULL,
           updated_at = v_now
     WHERE social_post_id = p_post_id
       AND status IN ('scheduled','retry_wait','failed')
    RETURNING id
  )
  SELECT COALESCE(array_agg(id), ARRAY[]::uuid[]) INTO v_cancelled FROM updated;

  SELECT COALESCE(array_agg(id), ARRAY[]::uuid[]),
         count(*) FILTER (WHERE status = 'publishing')::int
    INTO v_skipped, v_in_flight
    FROM public.social_post_targets
   WHERE social_post_id = p_post_id
     AND status NOT IN ('cancelled','published');

  IF v_in_flight = 0 THEN
    IF EXISTS (SELECT 1 FROM public.social_post_targets
                WHERE social_post_id = p_post_id
                  AND status = 'published') THEN
      v_new_parent := 'partially_published';
    ELSE
      v_new_parent := 'cancelled';
    END IF;
    UPDATE public.social_posts
       SET status = v_new_parent,
           cancelled_at = CASE WHEN v_new_parent = 'cancelled'
                               THEN COALESCE(cancelled_at, v_now) ELSE cancelled_at END,
           updated_at = v_now,
           updated_by = v_uid
     WHERE id = p_post_id;
  ELSE
    v_new_parent := v_post.status;
  END IF;

  RETURN jsonb_build_object(
    'post_id', p_post_id,
    'cancelled_target_ids', to_jsonb(v_cancelled),
    'skipped_target_ids',   to_jsonb(v_skipped),
    'in_flight_count',      v_in_flight,
    'parent_status',        v_new_parent
  );
END;
$function$
;

CREATE OR REPLACE FUNCTION public.social_post_reschedule(p_post_id uuid, p_new_utc timestamp with time zone, p_new_tz text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_uid uuid := auth.uid();
  v_post public.social_posts;
  v_now timestamptz := now();
  v_updated_targets int;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Not authenticated' USING ERRCODE = '42501';
  END IF;
  IF NOT public.can_manage_social_post(p_post_id, v_uid) THEN
    RAISE EXCEPTION 'Not authorized to manage this post' USING ERRCODE = '42501';
  END IF;
  IF p_new_utc IS NULL OR p_new_utc < v_now + interval '60 seconds' THEN
    RAISE EXCEPTION 'New time must be at least 60 seconds in the future' USING ERRCODE = '22023';
  END IF;
  IF p_new_tz IS NULL OR length(trim(p_new_tz)) = 0 THEN
    RAISE EXCEPTION 'Timezone is required' USING ERRCODE = '22023';
  END IF;
  BEGIN
    PERFORM v_now AT TIME ZONE p_new_tz;
  EXCEPTION WHEN others THEN
    RAISE EXCEPTION 'Invalid IANA timezone: %', p_new_tz USING ERRCODE = '22023';
  END;

  SELECT * INTO v_post FROM public.social_posts WHERE id = p_post_id FOR UPDATE;
  IF v_post.id IS NULL THEN
    RAISE EXCEPTION 'Post not found' USING ERRCODE = 'P0002';
  END IF;
  IF v_post.status NOT IN ('scheduled','failed','partially_published') THEN
    RAISE EXCEPTION 'Cannot reschedule a % post', v_post.status USING ERRCODE = '55000';
  END IF;
  IF EXISTS (SELECT 1 FROM public.social_post_targets
             WHERE social_post_id = p_post_id AND status = 'publishing') THEN
    RAISE EXCEPTION 'Some destinations are currently publishing' USING ERRCODE = '55000';
  END IF;

  UPDATE public.social_posts
     SET scheduled_at = p_new_utc,
         scheduled_timezone = p_new_tz,
         status = CASE WHEN status = 'failed' THEN 'scheduled' ELSE status END,
         updated_at = v_now,
         updated_by = v_uid,
         last_error = NULL
   WHERE id = p_post_id;

  WITH upd AS (
    UPDATE public.social_post_targets
       SET next_attempt_at = p_new_utc,
           status = CASE WHEN status IN ('failed','retry_wait') THEN 'scheduled' ELSE status END,
           last_error = NULL,
           updated_at = v_now
     WHERE social_post_id = p_post_id
       AND status IN ('scheduled','retry_wait','failed')
    RETURNING id
  )
  SELECT count(*)::int INTO v_updated_targets FROM upd;

  RETURN jsonb_build_object(
    'post_id', p_post_id,
    'scheduled_at', p_new_utc,
    'scheduled_timezone', p_new_tz,
    'targets_updated', v_updated_targets
  );
END;
$function$
;

CREATE OR REPLACE FUNCTION public.social_post_target_retry(p_target_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_uid uuid := auth.uid();
  v_target public.social_post_targets;
  v_post_id uuid;
  v_post public.social_posts;
  v_now timestamptz := now();
  v_new_parent text;
  v_published_count int;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Not authenticated' USING ERRCODE = '42501';
  END IF;

  SELECT * INTO v_target FROM public.social_post_targets WHERE id = p_target_id FOR UPDATE;
  IF v_target.id IS NULL THEN
    RAISE EXCEPTION 'Target not found' USING ERRCODE = 'P0002';
  END IF;
  v_post_id := v_target.social_post_id;
  IF NOT public.can_manage_social_post(v_post_id, v_uid) THEN
    RAISE EXCEPTION 'Not authorized to manage this post' USING ERRCODE = '42501';
  END IF;
  IF v_target.status <> 'failed' THEN
    RAISE EXCEPTION 'Only failed targets can be retried (current: %)', v_target.status USING ERRCODE = '55000';
  END IF;

  UPDATE public.social_post_targets
     SET status = 'scheduled',
         next_attempt_at = v_now,
         locked_at = NULL,
         locked_by = NULL,
         last_error = NULL,
         meta_error_code = NULL,
         meta_error_subcode = NULL,
         attempt_count = 0,
         updated_at = v_now
   WHERE id = p_target_id;

  SELECT * INTO v_post FROM public.social_posts WHERE id = v_post_id FOR UPDATE;
  SELECT count(*)::int INTO v_published_count
    FROM public.social_post_targets
   WHERE social_post_id = v_post_id AND status = 'published';

  IF v_post.status IN ('failed') THEN
    v_new_parent := CASE WHEN v_published_count > 0 THEN 'partially_published' ELSE 'scheduled' END;
    UPDATE public.social_posts
       SET status = v_new_parent,
           last_error = NULL,
           updated_at = v_now,
           updated_by = v_uid
     WHERE id = v_post_id;
  ELSE
    v_new_parent := v_post.status;
  END IF;

  RETURN jsonb_build_object(
    'target_id', p_target_id,
    'target_status', 'scheduled',
    'parent_status', v_new_parent
  );
END;
$function$
;

CREATE OR REPLACE FUNCTION public.social_post_targets_guard_update()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO 'public'
AS $function$
BEGIN
  IF NEW.social_post_id IS DISTINCT FROM OLD.social_post_id THEN
    RAISE EXCEPTION 'Changing social_post_id is not permitted' USING ERRCODE = '42501';
  END IF;
  IF NEW.meta_account_id IS DISTINCT FROM OLD.meta_account_id THEN
    RAISE EXCEPTION 'Changing meta_account_id is not permitted' USING ERRCODE = '42501';
  END IF;
  IF NEW.idempotency_key IS DISTINCT FROM OLD.idempotency_key THEN
    RAISE EXCEPTION 'Changing idempotency_key is not permitted' USING ERRCODE = '42501';
  END IF;
  IF OLD.status IN ('published','cancelled')
     AND NEW.status <> OLD.status
     AND current_setting('role', true) <> 'service_role' THEN
    RAISE EXCEPTION 'Cannot change status of a % target', OLD.status USING ERRCODE = '42501';
  END IF;
  RETURN NEW;
END; $function$
;

CREATE OR REPLACE FUNCTION public.social_posts_guard_update()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO 'public'
AS $function$
BEGIN
  IF NEW.user_id IS DISTINCT FROM OLD.user_id THEN
    RAISE EXCEPTION 'Changing user_id is not permitted' USING ERRCODE = '42501';
  END IF;
  IF NEW.team_id IS DISTINCT FROM OLD.team_id THEN
    RAISE EXCEPTION 'Changing team_id is not permitted' USING ERRCODE = '42501';
  END IF;
  IF NEW.created_by IS DISTINCT FROM OLD.created_by THEN
    RAISE EXCEPTION 'Changing created_by is not permitted' USING ERRCODE = '42501';
  END IF;

  -- Terminal states cannot be revived through non-service updates.
  IF OLD.status IN ('published','cancelled')
     AND NEW.status <> OLD.status
     AND current_setting('role', true) <> 'service_role' THEN
    RAISE EXCEPTION 'Cannot change status of a % post' , OLD.status USING ERRCODE = '42501';
  END IF;

  RETURN NEW;
END;
$function$
;

CREATE OR REPLACE FUNCTION public.transfer_team_ownership(p_team_id uuid, p_new_owner_id uuid)
 RETURNS teams
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_caller uuid := auth.uid();
  v_current_owner uuid;
  v_team public.teams;
BEGIN
  IF v_caller IS NULL THEN
    RAISE EXCEPTION 'Not authenticated';
  END IF;
  IF p_new_owner_id = v_caller THEN
    RAISE EXCEPTION 'Cannot transfer ownership to yourself';
  END IF;

  SELECT owner_id INTO v_current_owner
  FROM public.teams
  WHERE id = p_team_id
  FOR UPDATE;

  IF v_current_owner IS NULL THEN
    RAISE EXCEPTION 'Team not found';
  END IF;
  IF v_current_owner <> v_caller THEN
    RAISE EXCEPTION 'Only the current team owner can transfer ownership';
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM public.team_members
    WHERE team_id = p_team_id
      AND user_id = p_new_owner_id
      AND status = 'active'
  ) THEN
    RAISE EXCEPTION 'New owner must be an active member of the team';
  END IF;

  UPDATE public.teams
     SET owner_id = p_new_owner_id,
         updated_at = now()
   WHERE id = p_team_id
  RETURNING * INTO v_team;

  DELETE FROM public.team_members
   WHERE team_id = p_team_id
     AND user_id = p_new_owner_id;

  -- Add previous owner as active member (update if a row already exists)
  IF EXISTS (
    SELECT 1 FROM public.team_members
    WHERE team_id = p_team_id AND user_id = v_caller
  ) THEN
    UPDATE public.team_members
       SET status = 'active', invited_by = p_new_owner_id
     WHERE team_id = p_team_id AND user_id = v_caller;
  ELSE
    INSERT INTO public.team_members (team_id, user_id, invited_by, status)
    VALUES (p_team_id, v_caller, p_new_owner_id, 'active');
  END IF;

  RETURN v_team;
END;
$function$
;

CREATE OR REPLACE FUNCTION public.trigger_social_publish_dispatch()
 RETURNS bigint
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'extensions'
AS $function$
DECLARE
  v_url text;
  v_secret text;
  v_request_id bigint;
BEGIN
  SELECT decrypted_secret INTO v_url
    FROM vault.decrypted_secrets
   WHERE name = 'social_publish_worker_url'
   LIMIT 1;

  SELECT decrypted_secret INTO v_secret
    FROM vault.decrypted_secrets
   WHERE name = 'internal_function_secret'
   LIMIT 1;

  IF v_url IS NULL OR v_secret IS NULL THEN
    RAISE NOTICE 'social-publish dispatcher: vault secrets missing; skipping';
    RETURN NULL;
  END IF;

  SELECT net.http_post(
    url     := v_url,
    headers := jsonb_build_object(
                 'Content-Type', 'application/json',
                 'Authorization', 'Bearer ' || v_secret
               ),
    body    := jsonb_build_object('source', 'pg_cron', 'invoked_at', now())
  ) INTO v_request_id;

  RETURN v_request_id;
END;
$function$
;

CREATE OR REPLACE FUNCTION public.update_updated_at_column()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO 'public'
AS $function$
BEGIN
  NEW.updated_at = now();
  RETURN NEW;
END;
$function$
;
-- ============================================================
-- STORAGE BUCKETS
-- ============================================================
-- avatar-files  public=false  file_size_limit=26214400
-- brand-assets  public=false  file_size_limit=none
-- campaign-assets  public=false  file_size_limit=none
-- campaign-inputs  public=false  file_size_limit=none
-- campaign-zips  public=false  file_size_limit=none
-- product-files  public=false  file_size_limit=none
-- profile-media  public=true  file_size_limit=none
-- social-publishing-media  public=false  file_size_limit=none
-- team-files  public=false  file_size_limit=26214400

-- ============================================================
-- CRON JOBS
-- ============================================================
-- (cron catalog not readable from this role; see docs/SOCIAL_SCHEDULER_RUNBOOK.md)
-- social-publish-dispatch-every-minute  [* * * * *]  calls public.trigger_social_publish_dispatch()


-- ============================================================
-- Standalone AI Chat + Standalone Assets (Phase 1) — live catalog export
-- Generated: 2026-07-27T18:25:58Z
-- ============================================================

-- ---------- public.ai_chat_conversations ----------
CREATE TABLE public.ai_chat_conversations (
  id uuid DEFAULT gen_random_uuid() NOT NULL,
  user_id uuid NOT NULL,
  title text DEFAULT 'New chat'::text NOT NULL,
  selected_avatar_id uuid,
  selected_product_id uuid,
  selected_brand_kit_id uuid,
  created_at timestamp with time zone DEFAULT now() NOT NULL,
  updated_at timestamp with time zone DEFAULT now() NOT NULL,
);
-- CONSTRAINT ai_chat_conversations_pkey: PRIMARY KEY (id)
-- CONSTRAINT ai_chat_conversations_selected_avatar_id_fkey: FOREIGN KEY (selected_avatar_id) REFERENCES avatars(id) ON DELETE SET NULL
-- CONSTRAINT ai_chat_conversations_selected_brand_kit_id_fkey: FOREIGN KEY (selected_brand_kit_id) REFERENCES brand_kits(id) ON DELETE SET NULL
-- CONSTRAINT ai_chat_conversations_selected_product_id_fkey: FOREIGN KEY (selected_product_id) REFERENCES products(id) ON DELETE SET NULL
-- CONSTRAINT ai_chat_conversations_user_id_fkey: FOREIGN KEY (user_id) REFERENCES profiles(id) ON DELETE CASCADE
CREATE UNIQUE INDEX ai_chat_conversations_pkey ON public.ai_chat_conversations USING btree (id);
CREATE INDEX idx_ai_chat_conversations_user_updated ON public.ai_chat_conversations USING btree (user_id, updated_at DESC);
ALTER TABLE public.ai_chat_conversations ENABLE ROW LEVEL SECURITY;
-- GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE TO authenticated;
-- GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE TO service_role;
-- POLICY own conversations delete (DELETE, roles=authenticated) USING (user_id = auth.uid()) WITH CHECK -
-- POLICY own conversations insert (INSERT, roles=authenticated) USING - WITH CHECK (user_id = auth.uid())
-- POLICY own conversations select (SELECT, roles=authenticated) USING (user_id = auth.uid()) WITH CHECK -
-- POLICY own conversations update (UPDATE, roles=authenticated) USING (user_id = auth.uid()) WITH CHECK (user_id = auth.uid())
-- TRIGGER guard_ai_chat_conversations: CREATE TRIGGER guard_ai_chat_conversations BEFORE UPDATE ON public.ai_chat_conversations FOR EACH ROW EXECUTE FUNCTION guard_ai_chat_conversation_owner()
-- TRIGGER set_updated_at_ai_chat_conversations: CREATE TRIGGER set_updated_at_ai_chat_conversations BEFORE UPDATE ON public.ai_chat_conversations FOR EACH ROW EXECUTE FUNCTION update_updated_at_column()

-- ---------- public.ai_chat_messages ----------
CREATE TABLE public.ai_chat_messages (
  id uuid DEFAULT gen_random_uuid() NOT NULL,
  conversation_id uuid NOT NULL,
  role text NOT NULL,
  message_kind text DEFAULT 'text'::text NOT NULL,
  content text DEFAULT ''::text NOT NULL,
  asset_type text,
  structured_content jsonb,
  generation_status text DEFAULT 'completed'::text NOT NULL,
  error_message text,
  created_at timestamp with time zone DEFAULT now() NOT NULL,
  updated_at timestamp with time zone DEFAULT now() NOT NULL,
);
-- CONSTRAINT ai_chat_messages_asset_shape: CHECK (((message_kind <> 'asset'::text) OR (generation_status <> 'completed'::text) OR ((asset_type IS NOT NULL) AND (structured_content IS NOT NULL) AND (jsonb_typeof(structured_content) = 'object'::text))))
-- CONSTRAINT ai_chat_messages_asset_type_check: CHECK ((asset_type = ANY (ARRAY['ad_copy'::text, 'banner_graphics'::text, 'blog_post'::text, 'campaign_brief'::text, 'metadata'::text, 'cta_variations'::text, 'email_copy'::text, 'image_prompts'::text, 'landing_page_copy'::text, 'offer_variations'::text, 'social_captions'::text, 'video_script'::text])))
-- CONSTRAINT ai_chat_messages_conversation_id_fkey: FOREIGN KEY (conversation_id) REFERENCES ai_chat_conversations(id) ON DELETE CASCADE
-- CONSTRAINT ai_chat_messages_generation_status_check: CHECK ((generation_status = ANY (ARRAY['pending'::text, 'generating'::text, 'completed'::text, 'failed'::text])))
-- CONSTRAINT ai_chat_messages_message_kind_check: CHECK ((message_kind = ANY (ARRAY['text'::text, 'asset'::text])))
-- CONSTRAINT ai_chat_messages_pkey: PRIMARY KEY (id)
-- CONSTRAINT ai_chat_messages_role_check: CHECK ((role = ANY (ARRAY['user'::text, 'assistant'::text, 'system'::text])))
-- CONSTRAINT ai_chat_messages_text_shape: CHECK (((message_kind <> 'text'::text) OR ((asset_type IS NULL) AND (structured_content IS NULL))))
CREATE UNIQUE INDEX ai_chat_messages_pkey ON public.ai_chat_messages USING btree (id);
CREATE INDEX idx_ai_chat_messages_conv_created ON public.ai_chat_messages USING btree (conversation_id, created_at);
ALTER TABLE public.ai_chat_messages ENABLE ROW LEVEL SECURITY;
-- GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE TO authenticated;
-- GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE TO service_role;
-- POLICY own messages delete (DELETE, roles=authenticated) USING owns_ai_chat_conversation(conversation_id, auth.uid()) WITH CHECK -
-- POLICY own messages insert (INSERT, roles=authenticated) USING - WITH CHECK owns_ai_chat_conversation(conversation_id, auth.uid())
-- POLICY own messages select (SELECT, roles=authenticated) USING owns_ai_chat_conversation(conversation_id, auth.uid()) WITH CHECK -
-- POLICY own messages update (UPDATE, roles=authenticated) USING owns_ai_chat_conversation(conversation_id, auth.uid()) WITH CHECK owns_ai_chat_conversation(conversation_id, auth.uid())
-- TRIGGER guard_ai_chat_messages: CREATE TRIGGER guard_ai_chat_messages BEFORE UPDATE ON public.ai_chat_messages FOR EACH ROW EXECUTE FUNCTION guard_ai_chat_message_parent()
-- TRIGGER set_updated_at_ai_chat_messages: CREATE TRIGGER set_updated_at_ai_chat_messages BEFORE UPDATE ON public.ai_chat_messages FOR EACH ROW EXECUTE FUNCTION update_updated_at_column()
-- TRIGGER touch_conversation_on_message: CREATE TRIGGER touch_conversation_on_message AFTER INSERT OR UPDATE ON public.ai_chat_messages FOR EACH ROW EXECUTE FUNCTION touch_ai_chat_conversation()

-- ---------- public.ai_chat_attachments ----------
CREATE TABLE public.ai_chat_attachments (
);
-- CONSTRAINT ai_chat_attachments_conversation_id_fkey: FOREIGN KEY (conversation_id) REFERENCES ai_chat_conversations(id) ON DELETE CASCADE
-- CONSTRAINT ai_chat_attachments_extraction_status_check: CHECK ((extraction_status = ANY (ARRAY['pending'::text, 'complete'::text, 'failed'::text, 'unsupported'::text])))
-- CONSTRAINT ai_chat_attachments_pkey: PRIMARY KEY (id)
-- CONSTRAINT ai_chat_attachments_uploaded_by_fkey: FOREIGN KEY (uploaded_by) REFERENCES profiles(id) ON DELETE CASCADE
CREATE UNIQUE INDEX ai_chat_attachments_pkey ON public.ai_chat_attachments USING btree (id);
CREATE INDEX idx_ai_chat_attachments_conv ON public.ai_chat_attachments USING btree (conversation_id, created_at);
ALTER TABLE public.ai_chat_attachments ENABLE ROW LEVEL SECURITY;
-- GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE TO authenticated;
-- GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE TO service_role;
-- POLICY own attachments delete (DELETE, roles=authenticated) USING owns_ai_chat_conversation(conversation_id, auth.uid()) WITH CHECK -
-- POLICY own attachments insert (INSERT, roles=authenticated) USING - WITH CHECK ((uploaded_by = auth.uid()) AND owns_ai_chat_conversation(conversation_id, auth.uid()))
-- POLICY own attachments select (SELECT, roles=authenticated) USING owns_ai_chat_conversation(conversation_id, auth.uid()) WITH CHECK -
-- POLICY own attachments update (UPDATE, roles=authenticated) USING owns_ai_chat_conversation(conversation_id, auth.uid()) WITH CHECK ((uploaded_by = auth.uid()) AND owns_ai_chat_conversation(conversation_id, auth.uid()))
-- TRIGGER guard_ai_chat_attachments: CREATE TRIGGER guard_ai_chat_attachments BEFORE UPDATE ON public.ai_chat_attachments FOR EACH ROW EXECUTE FUNCTION guard_ai_chat_attachment_parent()

-- ---------- public.ai_chat_message_images ----------
CREATE TABLE public.ai_chat_message_images (
  id uuid DEFAULT gen_random_uuid() NOT NULL,
  message_id uuid NOT NULL,
  variation_index integer NOT NULL,
  prompt text NOT NULL,
  file_path text,
  status text DEFAULT 'queued'::text NOT NULL,
  error_message text,
  width integer,
  height integer,
  mime_type text,
  created_at timestamp with time zone DEFAULT now() NOT NULL,
  updated_at timestamp with time zone DEFAULT now() NOT NULL,
);
-- CONSTRAINT ai_chat_message_images_message_id_fkey: FOREIGN KEY (message_id) REFERENCES ai_chat_messages(id) ON DELETE CASCADE
-- CONSTRAINT ai_chat_message_images_pkey: PRIMARY KEY (id)
-- CONSTRAINT ai_chat_message_images_status_check: CHECK ((status = ANY (ARRAY['queued'::text, 'generating'::text, 'completed'::text, 'failed'::text])))
-- CONSTRAINT ai_chat_message_images_unique: UNIQUE (message_id, variation_index)
CREATE UNIQUE INDEX ai_chat_message_images_pkey ON public.ai_chat_message_images USING btree (id);
CREATE UNIQUE INDEX ai_chat_message_images_unique ON public.ai_chat_message_images USING btree (message_id, variation_index);
CREATE INDEX idx_ai_chat_message_images_message ON public.ai_chat_message_images USING btree (message_id, variation_index);
ALTER TABLE public.ai_chat_message_images ENABLE ROW LEVEL SECURITY;
-- GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE TO authenticated;
-- GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE TO service_role;
-- POLICY own message images delete (DELETE, roles=authenticated) USING owns_ai_chat_message(message_id, auth.uid()) WITH CHECK -
-- POLICY own message images insert (INSERT, roles=authenticated) USING - WITH CHECK owns_ai_chat_message(message_id, auth.uid())
-- POLICY own message images select (SELECT, roles=authenticated) USING owns_ai_chat_message(message_id, auth.uid()) WITH CHECK -
-- POLICY own message images update (UPDATE, roles=authenticated) USING owns_ai_chat_message(message_id, auth.uid()) WITH CHECK owns_ai_chat_message(message_id, auth.uid())
-- TRIGGER guard_ai_chat_message_images: CREATE TRIGGER guard_ai_chat_message_images BEFORE UPDATE ON public.ai_chat_message_images FOR EACH ROW EXECUTE FUNCTION guard_ai_chat_message_image_parent()
-- TRIGGER set_updated_at_ai_chat_message_images: CREATE TRIGGER set_updated_at_ai_chat_message_images BEFORE UPDATE ON public.ai_chat_message_images FOR EACH ROW EXECUTE FUNCTION update_updated_at_column()

-- ---------- public.standalone_assets ----------
CREATE TABLE public.standalone_assets (
  id uuid DEFAULT gen_random_uuid() NOT NULL,
  user_id uuid NOT NULL,
  source_conversation_id uuid,
  source_message_id uuid,
  asset_type text NOT NULL,
  title text NOT NULL,
  content jsonb NOT NULL,
  text_content text,
  version_number integer DEFAULT 1 NOT NULL,
  status text DEFAULT 'completed'::text NOT NULL,
  created_at timestamp with time zone DEFAULT now() NOT NULL,
  updated_at timestamp with time zone DEFAULT now() NOT NULL,
);
-- CONSTRAINT standalone_assets_asset_type_check: CHECK ((asset_type = ANY (ARRAY['ad_copy'::text, 'banner_graphics'::text, 'blog_post'::text, 'campaign_brief'::text, 'metadata'::text, 'cta_variations'::text, 'email_copy'::text, 'image_prompts'::text, 'landing_page_copy'::text, 'offer_variations'::text, 'social_captions'::text, 'video_script'::text])))
-- CONSTRAINT standalone_assets_pkey: PRIMARY KEY (id)
-- CONSTRAINT standalone_assets_source_conversation_id_fkey: FOREIGN KEY (source_conversation_id) REFERENCES ai_chat_conversations(id) ON DELETE SET NULL
-- CONSTRAINT standalone_assets_source_message_id_fkey: FOREIGN KEY (source_message_id) REFERENCES ai_chat_messages(id) ON DELETE SET NULL
-- CONSTRAINT standalone_assets_status_check: CHECK ((status = ANY (ARRAY['completed'::text, 'failed'::text])))
-- CONSTRAINT standalone_assets_user_id_fkey: FOREIGN KEY (user_id) REFERENCES profiles(id) ON DELETE CASCADE
CREATE UNIQUE INDEX idx_standalone_assets_source_message ON public.standalone_assets USING btree (source_message_id) WHERE (source_message_id IS NOT NULL);
CREATE INDEX idx_standalone_assets_user_type ON public.standalone_assets USING btree (user_id, asset_type);
CREATE INDEX idx_standalone_assets_user_updated ON public.standalone_assets USING btree (user_id, updated_at DESC);
CREATE UNIQUE INDEX standalone_assets_pkey ON public.standalone_assets USING btree (id);
ALTER TABLE public.standalone_assets ENABLE ROW LEVEL SECURITY;
-- GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE TO authenticated;
-- GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE TO service_role;
-- POLICY own standalone assets delete (DELETE, roles=authenticated) USING (user_id = auth.uid()) WITH CHECK -
-- POLICY own standalone assets insert (INSERT, roles=authenticated) USING - WITH CHECK (user_id = auth.uid())
-- POLICY own standalone assets select (SELECT, roles=authenticated) USING (user_id = auth.uid()) WITH CHECK -
-- POLICY own standalone assets update (UPDATE, roles=authenticated) USING (user_id = auth.uid()) WITH CHECK (user_id = auth.uid())
-- TRIGGER guard_standalone_assets: CREATE TRIGGER guard_standalone_assets BEFORE UPDATE ON public.standalone_assets FOR EACH ROW EXECUTE FUNCTION guard_standalone_asset_owner()
-- TRIGGER set_updated_at_standalone_assets: CREATE TRIGGER set_updated_at_standalone_assets BEFORE UPDATE ON public.standalone_assets FOR EACH ROW EXECUTE FUNCTION update_updated_at_column()

-- ---------- public.standalone_asset_images ----------
CREATE TABLE public.standalone_asset_images (
  id uuid DEFAULT gen_random_uuid() NOT NULL,
  standalone_asset_id uuid NOT NULL,
  variation_index integer NOT NULL,
  prompt text,
  file_path text,
  status text DEFAULT 'queued'::text NOT NULL,
  error_message text,
  width integer,
  height integer,
  mime_type text,
  created_at timestamp with time zone DEFAULT now() NOT NULL,
  updated_at timestamp with time zone DEFAULT now() NOT NULL,
);
-- CONSTRAINT standalone_asset_images_pkey: PRIMARY KEY (id)
-- CONSTRAINT standalone_asset_images_standalone_asset_id_fkey: FOREIGN KEY (standalone_asset_id) REFERENCES standalone_assets(id) ON DELETE CASCADE
-- CONSTRAINT standalone_asset_images_status_check: CHECK ((status = ANY (ARRAY['queued'::text, 'generating'::text, 'completed'::text, 'failed'::text])))
-- CONSTRAINT standalone_asset_images_unique: UNIQUE (standalone_asset_id, variation_index)
CREATE INDEX idx_standalone_asset_images_asset ON public.standalone_asset_images USING btree (standalone_asset_id, variation_index);
CREATE UNIQUE INDEX standalone_asset_images_pkey ON public.standalone_asset_images USING btree (id);
CREATE UNIQUE INDEX standalone_asset_images_unique ON public.standalone_asset_images USING btree (standalone_asset_id, variation_index);
ALTER TABLE public.standalone_asset_images ENABLE ROW LEVEL SECURITY;
-- GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE TO authenticated;
-- GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE TO service_role;
-- POLICY own standalone asset images delete (DELETE, roles=authenticated) USING owns_standalone_asset(standalone_asset_id, auth.uid()) WITH CHECK -
-- POLICY own standalone asset images insert (INSERT, roles=authenticated) USING - WITH CHECK owns_standalone_asset(standalone_asset_id, auth.uid())
-- POLICY own standalone asset images select (SELECT, roles=authenticated) USING owns_standalone_asset(standalone_asset_id, auth.uid()) WITH CHECK -
-- POLICY own standalone asset images update (UPDATE, roles=authenticated) USING owns_standalone_asset(standalone_asset_id, auth.uid()) WITH CHECK owns_standalone_asset(standalone_asset_id, auth.uid())
-- TRIGGER guard_standalone_asset_images: CREATE TRIGGER guard_standalone_asset_images BEFORE UPDATE ON public.standalone_asset_images FOR EACH ROW EXECUTE FUNCTION guard_standalone_asset_image_parent()
-- TRIGGER set_updated_at_standalone_asset_images: CREATE TRIGGER set_updated_at_standalone_asset_images BEFORE UPDATE ON public.standalone_asset_images FOR EACH ROW EXECUTE FUNCTION update_updated_at_column()

-- ---------- public.standalone_asset_versions ----------
CREATE TABLE public.standalone_asset_versions (
  id uuid DEFAULT gen_random_uuid() NOT NULL,
  standalone_asset_id uuid NOT NULL,
  version_number integer NOT NULL,
  content jsonb NOT NULL,
  text_content text,
  created_by uuid,
  created_at timestamp with time zone DEFAULT now() NOT NULL,
);
-- CONSTRAINT standalone_asset_versions_created_by_fkey: FOREIGN KEY (created_by) REFERENCES profiles(id) ON DELETE SET NULL
-- CONSTRAINT standalone_asset_versions_pkey: PRIMARY KEY (id)
-- CONSTRAINT standalone_asset_versions_standalone_asset_id_fkey: FOREIGN KEY (standalone_asset_id) REFERENCES standalone_assets(id) ON DELETE CASCADE
-- CONSTRAINT standalone_asset_versions_unique: UNIQUE (standalone_asset_id, version_number)
CREATE INDEX idx_standalone_asset_versions_asset ON public.standalone_asset_versions USING btree (standalone_asset_id, version_number DESC);
CREATE UNIQUE INDEX standalone_asset_versions_pkey ON public.standalone_asset_versions USING btree (id);
CREATE UNIQUE INDEX standalone_asset_versions_unique ON public.standalone_asset_versions USING btree (standalone_asset_id, version_number);
ALTER TABLE public.standalone_asset_versions ENABLE ROW LEVEL SECURITY;
-- GRANT INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE TO authenticated;
-- GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE TO service_role;
-- POLICY own standalone asset versions insert (INSERT, roles=authenticated) USING - WITH CHECK (owns_standalone_asset(standalone_asset_id, auth.uid()) AND ((created_by IS NULL) OR (created_by = auth.uid())))
-- POLICY own standalone asset versions select (SELECT, roles=authenticated) USING owns_standalone_asset(standalone_asset_id, auth.uid()) WITH CHECK -

-- ---------- Functions ----------
CREATE OR REPLACE FUNCTION public.guard_ai_chat_attachment_parent()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO 'public'
AS $function$
BEGIN
  IF NEW.conversation_id IS DISTINCT FROM OLD.conversation_id
     OR NEW.uploaded_by IS DISTINCT FROM OLD.uploaded_by THEN
    RAISE EXCEPTION 'Changing attachment ownership is not permitted' USING ERRCODE = '42501';
  END IF;
  RETURN NEW;
END; $function$
;
CREATE OR REPLACE FUNCTION public.guard_ai_chat_conversation_owner()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO 'public'
AS $function$
BEGIN
  IF NEW.user_id IS DISTINCT FROM OLD.user_id THEN
    RAISE EXCEPTION 'Changing user_id is not permitted' USING ERRCODE = '42501';
  END IF;
  RETURN NEW;
END; $function$
;
CREATE OR REPLACE FUNCTION public.guard_ai_chat_message_image_parent()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO 'public'
AS $function$
BEGIN
  IF NEW.message_id IS DISTINCT FROM OLD.message_id THEN
    RAISE EXCEPTION 'Changing message_id is not permitted' USING ERRCODE = '42501';
  END IF;
  RETURN NEW;
END; $function$
;
CREATE OR REPLACE FUNCTION public.guard_ai_chat_message_parent()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO 'public'
AS $function$
BEGIN
  IF NEW.conversation_id IS DISTINCT FROM OLD.conversation_id THEN
    RAISE EXCEPTION 'Changing conversation_id is not permitted' USING ERRCODE = '42501';
  END IF;
  RETURN NEW;
END; $function$
;
CREATE OR REPLACE FUNCTION public.guard_standalone_asset_image_parent()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO 'public'
AS $function$
BEGIN
  IF NEW.standalone_asset_id IS DISTINCT FROM OLD.standalone_asset_id THEN
    RAISE EXCEPTION 'Changing standalone_asset_id is not permitted' USING ERRCODE = '42501';
  END IF;
  RETURN NEW;
END; $function$
;
CREATE OR REPLACE FUNCTION public.guard_standalone_asset_owner()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO 'public'
AS $function$
BEGIN
  IF NEW.user_id IS DISTINCT FROM OLD.user_id
     OR NEW.source_message_id IS DISTINCT FROM OLD.source_message_id
     OR NEW.source_conversation_id IS DISTINCT FROM OLD.source_conversation_id THEN
    RAISE EXCEPTION 'Changing standalone asset ownership or source is not permitted' USING ERRCODE = '42501';
  END IF;
  RETURN NEW;
END; $function$
;
CREATE OR REPLACE FUNCTION public.owns_ai_chat_conversation(_conversation_id uuid, _uid uuid)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  SELECT EXISTS (
    SELECT 1 FROM public.ai_chat_conversations c
    WHERE c.id = _conversation_id AND c.user_id = _uid
  );
$function$
;
CREATE OR REPLACE FUNCTION public.owns_ai_chat_message(_message_id uuid, _uid uuid)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  SELECT EXISTS (
    SELECT 1
    FROM public.ai_chat_messages m
    JOIN public.ai_chat_conversations c ON c.id = m.conversation_id
    WHERE m.id = _message_id AND c.user_id = _uid
  );
$function$
;
CREATE OR REPLACE FUNCTION public.owns_standalone_asset(_asset_id uuid, _uid uuid)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  SELECT EXISTS (
    SELECT 1 FROM public.standalone_assets a
    WHERE a.id = _asset_id AND a.user_id = _uid
  );
$function$
;
CREATE OR REPLACE FUNCTION public.save_ai_chat_output_as_asset(p_message_id uuid)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_uid uuid := auth.uid();
  v_msg public.ai_chat_messages;
  v_conv public.ai_chat_conversations;
  v_existing uuid;
  v_asset_id uuid;
  v_title text;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Not authenticated' USING ERRCODE = '42501';
  END IF;

  SELECT * INTO v_msg FROM public.ai_chat_messages WHERE id = p_message_id FOR UPDATE;
  IF v_msg.id IS NULL THEN
    RAISE EXCEPTION 'Message not found' USING ERRCODE = 'P0002';
  END IF;

  SELECT * INTO v_conv FROM public.ai_chat_conversations WHERE id = v_msg.conversation_id;
  IF v_conv.user_id IS DISTINCT FROM v_uid THEN
    RAISE EXCEPTION 'Not authorized to save this message' USING ERRCODE = '42501';
  END IF;

  SELECT id INTO v_existing
    FROM public.standalone_assets
   WHERE source_message_id = p_message_id AND user_id = v_uid;
  IF v_existing IS NOT NULL THEN
    RETURN v_existing;
  END IF;

  IF v_msg.message_kind <> 'asset' THEN
    RAISE EXCEPTION 'Only asset messages can be saved' USING ERRCODE = '55000';
  END IF;
  IF v_msg.generation_status <> 'completed' THEN
    RAISE EXCEPTION 'Only completed outputs can be saved (current: %)', v_msg.generation_status
      USING ERRCODE = '55000';
  END IF;
  IF v_msg.asset_type IS NULL
     OR v_msg.structured_content IS NULL
     OR jsonb_typeof(v_msg.structured_content) <> 'object' THEN
    RAISE EXCEPTION 'Message does not contain a valid structured asset' USING ERRCODE = '22023';
  END IF;

  v_title := COALESCE(
    NULLIF(trim(v_msg.structured_content->>'title'), ''),
    initcap(replace(v_msg.asset_type, '_', ' '))
  );

  INSERT INTO public.standalone_assets (
    user_id, source_conversation_id, source_message_id,
    asset_type, title, content, text_content, version_number, status
  ) VALUES (
    v_uid, v_msg.conversation_id, v_msg.id,
    v_msg.asset_type, v_title, v_msg.structured_content,
    NULLIF(v_msg.content, ''), 1, 'completed'
  )
  RETURNING id INTO v_asset_id;

  INSERT INTO public.standalone_asset_images (
    standalone_asset_id, variation_index, prompt, file_path,
    status, width, height, mime_type
  )
  SELECT v_asset_id, i.variation_index, i.prompt, i.file_path,
         'completed', i.width, i.height, i.mime_type
    FROM public.ai_chat_message_images i
   WHERE i.message_id = p_message_id
     AND i.status = 'completed'
     AND i.file_path IS NOT NULL
  ON CONFLICT (standalone_asset_id, variation_index) DO NOTHING;

  INSERT INTO public.standalone_asset_versions (
    standalone_asset_id, version_number, content, text_content, created_by
  ) VALUES (
    v_asset_id, 1, v_msg.structured_content, NULLIF(v_msg.content, ''), v_uid
  );

  RETURN v_asset_id;
END;
$function$
;
CREATE OR REPLACE FUNCTION public.touch_ai_chat_conversation()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
BEGIN
  UPDATE public.ai_chat_conversations
     SET updated_at = now()
   WHERE id = NEW.conversation_id;
  RETURN NEW;
END;
$function$
;

-- ---------- Storage ----------
-- storage policy ai chat files own delete (DELETE) USING ((bucket_id = 'ai-chat-files'::text) AND ((storage.foldername(name))[1] = (auth.uid())::text)) WITH CHECK -
-- storage policy ai chat files own insert (INSERT) USING - WITH CHECK ((bucket_id = 'ai-chat-files'::text) AND ((storage.foldername(name))[1] = (auth.uid())::text))
-- storage policy ai chat files own read (SELECT) USING ((bucket_id = 'ai-chat-files'::text) AND ((storage.foldername(name))[1] = (auth.uid())::text)) WITH CHECK -
-- storage policy ai chat files own update (UPDATE) USING ((bucket_id = 'ai-chat-files'::text) AND ((storage.foldername(name))[1] = (auth.uid())::text)) WITH CHECK ((bucket_id = 'ai-chat-files'::text) AND ((storage.foldername(name))[1] = (auth.uid())::text))

-- ---------- Phase 3 (standalone AI chat: attachments + async images) ----------
-- Image job rows and attachment extraction results are server-owned.
DROP POLICY IF EXISTS "own message images insert" ON public.ai_chat_message_images;
DROP POLICY IF EXISTS "own message images update" ON public.ai_chat_message_images;
DROP POLICY IF EXISTS "own standalone asset images insert" ON public.standalone_asset_images;
DROP POLICY IF EXISTS "own standalone asset images update" ON public.standalone_asset_images;
DROP POLICY IF EXISTS "own attachments update" ON public.ai_chat_attachments;

REVOKE INSERT, UPDATE ON public.ai_chat_message_images FROM authenticated;
REVOKE INSERT, UPDATE ON public.standalone_asset_images FROM authenticated;
REVOKE UPDATE ON public.ai_chat_attachments FROM authenticated;
GRANT SELECT, DELETE ON public.ai_chat_message_images TO authenticated;
GRANT SELECT, DELETE ON public.standalone_asset_images TO authenticated;
GRANT SELECT, INSERT, DELETE ON public.ai_chat_attachments TO authenticated;
GRANT ALL ON public.ai_chat_message_images TO service_role;
GRANT ALL ON public.standalone_asset_images TO service_role;
GRANT ALL ON public.ai_chat_attachments TO service_role;

-- Queue: standalone chat images run as automation_jobs rows with
-- job_type = 'ai_chat_image', payload {"message_id": <uuid>} and
-- idempotency_key = 'ai_chat_image:' || message_id (unique on job_type+key).

-- Phase 5 (Standalone AI Chat): explicit Save as Asset hardening
CREATE UNIQUE INDEX standalone_assets_source_message_unique
  ON public.standalone_assets (source_message_id) WHERE source_message_id IS NOT NULL;
-- public.sync_saved_asset_image() [SECURITY DEFINER] + trigger sync_saved_asset_image_trg
--   AFTER INSERT OR UPDATE OF status, file_path ON public.ai_chat_message_images
--   Attaches late-completing chat images to an already-saved Standalone Asset
--   (ON CONFLICT (standalone_asset_id, variation_index) DO NOTHING => never duplicates).

-- =====================================================================
-- Phase 6 — Standalone Assets library, editing, versioning, regeneration
-- =====================================================================
-- Mutations to standalone asset content are RPC-only. Each RPC snapshots the
-- state it replaces into standalone_asset_versions before bumping
-- version_number, so history is never overwritten.
--
--   public.standalone_asset_commit_version(p_asset_id, p_content, p_text_content, p_actor, p_source)
--     SECURITY DEFINER, service_role only. Locks the asset row, verifies the
--     actor owns it, snapshots current state, writes the new version, logs to
--     activity_logs. Used by regenerate-standalone-asset.
--
--   public.standalone_asset_save_edit(p_asset_id, p_content, p_text_content)
--     SECURITY DEFINER, authenticated. Manual owner edit -> new version.
--
--   public.standalone_asset_restore_version(p_asset_id, p_version_number)
--     SECURITY DEFINER, authenticated. Replays an older version forward as a
--     NEW version (adds "restored_from" to content). History stays intact.
--
-- anon has EXECUTE revoked on all three.
--
-- Edge Functions:
--   regenerate-standalone-asset       (JWT) validates schema, retries, commits
--   generate-standalone-asset-images  (JWT or internal job) fulfils queued images
--   delete-standalone-asset           (JWT) ownership-checked delete + storage cleanup
--
-- automation_jobs job_type 'standalone_asset_image' is dispatched by
-- automation-worker to generate-standalone-asset-images. Its idempotency key is
-- version-scoped: standalone_asset_image:{asset_id}:v{version}.

-- =====================================================================
-- People Profiles (Phase 1 — additive foundation, 2026-09-07)
-- =====================================================================
-- public.people_profile_connections
--   one row per team (team_id UNIQUE), provider = 'people_cloner',
--   token_prefix (display fragment only), status
--   connected|syncing|error|disconnected|revoked, last_synced_at,
--   last_checked_at, last_error_code.
--   RLS: SELECT to authenticated team members via
--        is_team_member_or_owner(team_id, auth.uid()).
--        INSERT/UPDATE/DELETE revoked from anon+authenticated (service_role only).
--   Trigger people_profile_connections_guard: team_id/created_by/provider immutable.
--
-- public.people_profile_connection_secrets
--   connection_id PK, credential_ciphertext, credential_iv,
--   credential_key_version, created_at, rotated_at.
--   RLS enabled with NO policies; all privileges revoked from anon+authenticated;
--   service_role only. Never exposed to the browser.
--
-- public.people_profiles
--   connection_id, team_id, external_person_id, display_name,
--   availability active|revoked|deleted|error, current_version_id
--   (FK -> people_profile_versions ON DELETE SET NULL),
--   last_consent_updated_at, allow_output_retention, last_seen_at.
--   UNIQUE(connection_id, external_person_id).
--   Indexes: (team_id, availability, display_name), (connection_id, availability),
--            (current_version_id).
--   RLS: SELECT for team members only. Guard trigger blocks reparenting of
--        team_id / connection_id / external_person_id.
--
-- public.people_profile_versions
--   people_profile_id, external_profile_id, version (>0), schema_version,
--   published_at, imported_at. UNIQUE(people_profile_id, version).
--   Immutable: BEFORE UPDATE trigger raises. RLS SELECT only when the parent
--   person is availability='active' and the caller is a team member.
--
-- public.people_profile_files
--   people_profile_version_id, filename constrained to the six canonical
--   Markdown filenames, content, content_sha256, created_at.
--   UNIQUE(people_profile_version_id, filename). Immutable on UPDATE.
--   RLS SELECT mirrors people_profile_versions.
--
-- campaigns (additive columns)
--   people_profile_version_id uuid NULL REFERENCES people_profile_versions(id)
--     ON DELETE SET NULL
--   people_profile_access_status text NOT NULL DEFAULT 'not_selected'
--     CHECK (not_selected|active|revoked)
--   Trigger campaigns_validate_people_profile_version (SECURITY DEFINER) rejects
--   pinning a version whose person is not active or belongs to a team the
--   campaign owner is not an active member/owner of. avatar_id unchanged.
--
-- Service-role-only functions (EXECUTE revoked from PUBLIC/anon/authenticated):
--   public.people_profile_import_snapshot(
--     p_connection_id uuid, p_external_person_id uuid, p_display_name text,
--     p_external_profile_id uuid, p_version int, p_schema_version int,
--     p_files jsonb, p_published_at timestamptz, p_last_consent_updated_at
--     timestamptz, p_allow_output_retention boolean) RETURNS uuid
--     — validates exactly the six filenames, upserts the person, creates the
--       version only if absent, inserts files idempotently, verifies six files
--       exist, then flips current_version_id. Retry-safe.
--   public.people_profile_reconcile(
--     p_connection_id uuid, p_external_person_ids uuid[],
--     p_listing_complete boolean) RETURNS integer
--     — no-op unless the provider listing was complete; marks missing people
--       'revoked', deletes their synchronized files, flags pinned campaigns as
--       people_profile_access_status='revoked', stamps last_checked_at.
