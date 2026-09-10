
-- Create ai_prompts table
CREATE TABLE public.ai_prompts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  prompt_key text NOT NULL UNIQUE,
  category text NOT NULL,
  title text NOT NULL,
  system_prompt text,
  user_prompt text NOT NULL,
  is_active boolean NOT NULL DEFAULT true,
  updated_at timestamptz NOT NULL DEFAULT now(),
  updated_by uuid REFERENCES public.profiles(id)
);

-- Enable RLS
ALTER TABLE public.ai_prompts ENABLE ROW LEVEL SECURITY;

-- Only admins can CRUD
CREATE POLICY "Admins can view all prompts" ON public.ai_prompts FOR SELECT TO authenticated USING (is_admin(auth.uid()));
CREATE POLICY "Admins can insert prompts" ON public.ai_prompts FOR INSERT TO authenticated WITH CHECK (is_admin(auth.uid()));
CREATE POLICY "Admins can update prompts" ON public.ai_prompts FOR UPDATE TO authenticated USING (is_admin(auth.uid()));
CREATE POLICY "Admins can delete prompts" ON public.ai_prompts FOR DELETE TO authenticated USING (is_admin(auth.uid()));

-- Allow service role (edge functions) to read prompts
CREATE POLICY "Service can read prompts" ON public.ai_prompts FOR SELECT USING (true);

-- Updated_at trigger
CREATE TRIGGER update_ai_prompts_updated_at BEFORE UPDATE ON public.ai_prompts FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();

-- Seed default prompts: Text Generation
INSERT INTO public.ai_prompts (prompt_key, category, title, system_prompt, user_prompt) VALUES
('system_prompt', 'system', 'Global System Prompt', NULL, 'You are an expert marketing copywriter and strategist. Generate high-quality marketing content based on the campaign context. Output only the requested content, no meta-commentary.'),
('campaign_brief', 'text_generation', 'Campaign Brief', NULL, 'Create a comprehensive campaign brief including objectives, target audience summary, key messaging pillars, tone guidelines, and success metrics.

{{context}}'),
('ad_copy', 'text_generation', 'Ad Copy', NULL, 'Write 5 variations of ad copy for each channel listed. Each variation should have a headline, body text, and call-to-action. Optimize for the specific channel format.

{{context}}'),
('social_captions', 'text_generation', 'Social Media Captions', NULL, 'Write 10 social media captions optimized for engagement. Include relevant hashtags and emoji. Vary the tone and angle.

{{context}}'),
('email_copy', 'text_generation', 'Email Copy', NULL, 'Write a complete email marketing sequence (3 emails): welcome/intro email, value/benefit email, and conversion/CTA email. Include subject lines, preview text, and body.

{{context}}'),
('landing_page_copy', 'text_generation', 'Landing Page Copy', NULL, 'Write complete landing page copy including: hero headline + subhead, 3 benefit sections, social proof section, FAQ section (5 questions), and final CTA section.

{{context}}'),
('blog_post', 'text_generation', 'Blog Post', NULL, 'Write a complete, SEO-optimized blog post (1500-2000 words) that educates and converts. Include: an engaging title, meta description, introduction with a hook, 4-6 sections with H2/H3 subheadings, practical tips or insights, a conclusion with a clear CTA, and 5 suggested internal/external link anchor texts. Write in the brand voice and naturally weave in the product benefits without being overly promotional.

{{context}}'),
('image_prompts', 'text_generation', 'Image Prompts', NULL, 'Create 10 detailed image generation prompts for marketing visuals. Include hero images, social media graphics, ad creatives, and email headers. Be specific about composition, style, colors, and mood.

{{context}}'),
('banner_graphics', 'text_generation', 'Banner Graphics', NULL, 'Create detailed specifications and copy for 5 banner ad sizes (728x90, 300x250, 160x600, 320x50, 970x250). Include headline, body text, CTA text, and visual direction for each.

{{context}}'),
('video_script', 'text_generation', 'Video Script', NULL, 'Write a 60-second video script including visual directions, voiceover narration, on-screen text overlays, and music/sound suggestions.

{{context}}'),
('offer_variations', 'text_generation', 'Offer Variations', NULL, 'Create 5 different offer framings/angles for the same product. Each should have a unique hook, value proposition framing, urgency mechanism, and bonus structure.

{{context}}'),
('cta_variations', 'text_generation', 'CTA Variations', NULL, 'Create 20 unique call-to-action variations organized by intent (learn more, buy now, sign up, book a call, download). Include both button text and surrounding context copy.

{{context}}'),
('metadata', 'text_generation', 'Campaign Metadata', NULL, 'Generate SEO and campaign metadata including: meta title, meta description, OG tags, UTM parameters for each channel, tracking event names, and A/B test hypotheses.

{{context}}'),

-- Image Generation Prompts
('image_ad_copy', 'image_generation', 'Ad Copy Image', NULL, 'Create a professional, eye-catching digital advertisement image for a marketing campaign.
{{brand_context}}

The ad should be visually compelling with:
- Clean, modern design suitable for Facebook/Instagram ads
- Bold typography with the brand message
- Professional color scheme matching the brand
- High-quality, photorealistic or polished graphic style
- 16:9 aspect ratio suitable for social media ads

Content context (use for visual direction, don''t include all text):
{{text_snippet}}

Generate variation #{{variation_number}} with a unique visual angle.'),
('image_social_captions', 'image_generation', 'Social Captions Image', NULL, 'Create a stunning social media post image for Instagram/Facebook.
{{brand_context}}

Requirements:
- Square format (1:1 ratio) perfect for social feeds
- Visually engaging and scroll-stopping
- Modern, trendy aesthetic
- Minimal text overlay if any
- Professional photography or illustration style

Content context:
{{text_snippet}}

Generate variation #{{variation_number}} with a unique visual style.'),
('image_email_copy', 'image_generation', 'Email Header Image', NULL, 'Create a professional email header/hero image for an email marketing campaign.
{{brand_context}}

Requirements:
- Wide banner format suitable for email headers
- Clean, professional design
- Brand-appropriate colors and imagery
- Should complement email marketing content
- High quality, polished look

Content context:
{{text_snippet}}

Generate variation #{{variation_number}}.'),
('image_banner_graphics', 'image_generation', 'Banner Graphics Image', NULL, 'Create a professional digital banner advertisement.
{{brand_context}}

Requirements:
- Clean, high-impact banner design
- Bold call-to-action visual
- Professional brand aesthetics
- Suitable for web display advertising
- Eye-catching but not cluttered

Content context:
{{text_snippet}}

Generate variation #{{variation_number}} with unique creative direction.'),
('image_landing_page_copy', 'image_generation', 'Landing Page Image', NULL, 'Create a high-quality, professional image for a landing page section.
{{brand_context}}

Requirements:
- Modern, clean web design aesthetic suitable for a landing page
- Photorealistic or polished illustration style
- Visually communicates the value proposition
- Works well as a hero image, feature illustration, or section background
- 16:9 or 3:2 aspect ratio suitable for web layouts
- Professional, trustworthy, and conversion-focused

Content context:
{{text_snippet}}

Generate variation #{{variation_number}} — each variation should suit a different section of the landing page (hero, features, testimonials, CTA, etc.).'),

-- Sample Data Generation Prompts
('sample_avatar', 'sample_data', 'Sample Avatar Generator', 'You are a marketing strategist. Generate creative, realistic, and diverse sample data for a customer avatar / ideal customer profile. Each call should produce a completely different persona from a random industry. Be specific and realistic — avoid generic placeholders. Vary the industries, demographics, and psychographics widely.', 'Generate a single, creative, and realistic sample avatar. Make it unique and different from typical examples.'),
('sample_product', 'sample_data', 'Sample Product Generator', 'You are a product marketing expert. Generate creative, realistic, and diverse sample data for a product or service. Each call should produce a completely different product from a random category. Be specific with features, benefits, and pricing — avoid generic placeholders. Vary the product types and industries widely.', 'Generate a single, creative, and realistic sample product. Make it unique and different from typical examples.'),
('sample_campaign', 'sample_data', 'Sample Campaign Generator', NULL, 'Generate a single, creative, and realistic sample campaign. Make it unique and different from typical examples.');
