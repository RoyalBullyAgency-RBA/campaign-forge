import { z } from "zod";

// ─── Ad Copy ──────────────────────────────────────────────────────────
const adCopyVariationSchema = z.object({
  index: z.number(),
  angle: z.string(),
  headline: z.string(),
  body_text: z.string(),
  call_to_action: z.string(),
});

const adCopyChannelSchema = z.object({
  channel_key: z.string(),
  channel_label: z.string(),
  variations: z.array(adCopyVariationSchema).min(1),
});

const adCopySchema = z.object({
  asset_type: z.literal("ad_copy"),
  campaign_name: z.string(),
  channels: z.array(adCopyChannelSchema).min(1),
});

// ─── Banner Graphics ──────────────────────────────────────────────────
const bannerItemSchema = z.object({
  index: z.number(),
  size: z.string(),
  headline: z.string(),
  body_text: z.string(),
  cta_text: z.string(),
  visual_direction: z.string(),
  primary_angle: z.string(),
});

const bannerGraphicsSchema = z.object({
  asset_type: z.literal("banner_graphics"),
  campaign_name: z.string(),
  banner_items: z.array(bannerItemSchema).min(1),
});

// ─── Blog Post ────────────────────────────────────────────────────────
const blogSectionSchema = z.object({
  index: z.number(),
  heading: z.string(),
  subheadings: z.array(z.string()),
});

const blogPostSchema = z.object({
  asset_type: z.literal("blog_post"),
  campaign_name: z.string(),
  blog_title: z.string(),
  meta_description: z.string(),
  blog_angle: z.string(),
  target_keyword_theme: z.string(),
  introduction_hook: z.string(),
  sections: z.array(blogSectionSchema).min(1),
  body_markdown: z.string(),
  cta_text: z.string(),
  link_anchor_texts: z.array(z.string()),
});

// ─── Campaign Brief ──────────────────────────────────────────────────
const campaignBriefSchema = z.object({
  asset_type: z.literal("campaign_brief"),
  campaign_name: z.string(),
  campaign_overview: z.string(),
  campaign_objective: z.object({
    primary_goal: z.string(),
    desired_audience_action: z.string(),
    qualitative_success_definition: z.string(),
  }),
  target_audience_summary: z.string(),
  audience_insight: z.string(),
  product_positioning: z.string(),
  value_proposition: z.string(),
  key_messaging_pillars: z.array(z.object({
    index: z.number(),
    pillar_name: z.string(),
    strategic_purpose: z.string(),
    core_message: z.string(),
    audience_driver_addressed: z.string(),
  })).min(1),
  objections_and_response_strategy: z.array(z.object({
    index: z.number(),
    objection: z.string(),
    why_it_matters: z.string(),
    recommended_response_angle: z.string(),
  })).min(1),
  tone_and_voice_guidelines: z.object({
    tone_to_emphasize: z.array(z.string()),
    tone_to_avoid: z.array(z.string()),
    brand_expression_guidance: z.string(),
  }),
  creative_direction: z.object({
    overall_messaging_feel: z.string(),
    visual_themes: z.array(z.string()),
    creative_mood: z.string(),
    value_presentation_guidance: z.string(),
    effective_creative_approaches: z.array(z.string()),
    avoid: z.array(z.string()),
  }),
  channel_strategy: z.array(z.object({
    index: z.number(),
    channel_key: z.string(),
    channel_label: z.string(),
    role_in_campaign: z.string(),
    message_style: z.string(),
    asset_emphasis: z.string(),
    cta_intensity_guidance: z.string(),
  })).min(1),
  cta_strategy: z.object({
    ideal_next_step: z.string(),
    cta_friction_level: z.string(),
    cold_audience_cta_guidance: z.string(),
    warm_audience_cta_guidance: z.string(),
  }),
  success_metrics: z.object({
    performance_indicators: z.array(z.string()),
    positive_quality_signals: z.array(z.string()),
    warning_signs: z.array(z.string()),
  }),
  execution_notes: z.object({
    important_constraints: z.array(z.string()),
    consistency_reminders: z.array(z.string()),
    proof_claim_limitations: z.array(z.string()),
    offer_handling_cautions: z.array(z.string()),
    overstatement_risks: z.array(z.string()),
  }),
});

// ─── Metadata ─────────────────────────────────────────────────────────
const metadataSchema = z.object({
  asset_type: z.literal("metadata"),
  campaign_name: z.string(),
  meta_title: z.string(),
  meta_description: z.string(),
  og_tags: z.object({
    og_title: z.string(),
    og_description: z.string(),
    og_type: z.string(),
    og_image_alt: z.string(),
  }),
  utm_parameters: z.array(z.object({
    index: z.number(),
    channel_key: z.string(),
    channel_label: z.string(),
    utm_source: z.string(),
    utm_medium: z.string(),
    utm_campaign: z.string(),
    utm_content: z.string(),
    utm_term: z.string(),
  })).min(1),
  tracking_event_names: z.array(z.string()),
  ab_test_hypotheses: z.array(z.object({
    index: z.number(),
    test_variable: z.string(),
    variation_a: z.string(),
    variation_b: z.string(),
    hypothesis: z.string(),
    expected_influence_metric: z.string(),
  })).min(1),
});

// ─── CTA Variations ──────────────────────────────────────────────────
const ctaVariationItemSchema = z.object({
  index: z.number(),
  button_text: z.string(),
  surrounding_context_copy: z.string(),
  primary_angle: z.string(),
  funnel_stage_fit: z.string(),
});

const ctaIntentGroupSchema = z.object({
  intent_index: z.number(),
  intent_key: z.string(),
  intent_label: z.string(),
  variations: z.array(ctaVariationItemSchema).min(1),
});

const ctaVariationsSchema = z.object({
  asset_type: z.literal("cta_variations"),
  campaign_name: z.string(),
  intent_groups: z.array(ctaIntentGroupSchema).min(1),
});

// ─── Email Copy ──────────────────────────────────────────────────────
const emailItemSchema = z.object({
  index: z.number(),
  email_key: z.string(),
  email_label: z.string(),
  subject_line: z.string(),
  preview_text: z.string(),
  body_copy: z.string(),
  primary_cta_text: z.string(),
  primary_cta_intensity: z.string(),
  primary_angle: z.string(),
});

const emailCopySchema = z.object({
  asset_type: z.literal("email_copy"),
  campaign_name: z.string(),
  emails: z.array(emailItemSchema).min(1),
});

// ─── Image Prompts ───────────────────────────────────────────────────
const imagePromptItemSchema = z.object({
  index: z.number(),
  category_key: z.string(),
  category_label: z.string(),
  prompt_text: z.string(),
  primary_angle: z.string(),
  orientation: z.string(),
  recommended_aspect_ratio: z.string(),
});

const imagePromptsSchema = z.object({
  asset_type: z.literal("image_prompts"),
  campaign_name: z.string(),
  image_prompts: z.array(imagePromptItemSchema).min(1),
});

// ─── Landing Page Copy ───────────────────────────────────────────────
const landingPageSchema = z.object({
  asset_type: z.literal("landing_page_copy"),
  campaign_name: z.string(),
  hero_section: z.object({
    headline: z.string(),
    subheadline: z.string(),
    primary_cta: z.string(),
    secondary_cta: z.string(),
    supporting_paragraph: z.string(),
  }),
  benefit_sections: z.array(z.object({
    index: z.number(),
    headline: z.string(),
    paragraph: z.string(),
    bullets: z.array(z.string()),
  })).min(1),
  credibility_section: z.object({
    headline: z.string(),
    paragraph: z.string(),
    credibility_points: z.array(z.string()),
  }),
  faq_items: z.array(z.object({
    index: z.number(),
    question: z.string(),
    answer: z.string(),
  })).min(1),
  final_cta_section: z.object({
    headline: z.string(),
    paragraph: z.string(),
    primary_cta: z.string(),
    reassurance_line: z.string(),
  }),
  full_page_markdown: z.string(),
});

// ─── Offer Variations ────────────────────────────────────────────────
const offerVariationItemSchema = z.object({
  index: z.number(),
  offer_name: z.string(),
  core_angle: z.string(),
  primary_hook: z.string(),
  value_proposition_framing: z.string(),
  target_pain_point_or_desire: z.string(),
  key_buyer_trigger: z.string(),
  objection_addressed: z.string(),
  urgency_mechanism_or_alternative: z.string(),
  bonus_structure_or_included_value_alternative: z.string(),
  audience_appeal_explanation: z.string(),
  cta_direction: z.string(),
});

const offerVariationsSchema = z.object({
  asset_type: z.literal("offer_variations"),
  campaign_name: z.string(),
  offer_variations: z.array(offerVariationItemSchema).min(1),
});

// ─── Social Captions ─────────────────────────────────────────────────
const socialCaptionItemSchema = z.object({
  index: z.number(),
  primary_angle: z.string(),
  caption_text: z.string(),
  cta_text: z.string(),
  hashtags: z.array(z.string()),
  emojis_used: z.array(z.string()),
  platform_fit: z.array(z.string()),
  length_type: z.string(),
  tone_style: z.string(),
});

const socialCaptionsSchema = z.object({
  asset_type: z.literal("social_captions"),
  campaign_name: z.string(),
  captions: z.array(socialCaptionItemSchema).min(1),
});

// ─── Video Script ────────────────────────────────────────────────────
const videoSceneSchema = z.object({
  index: z.number(),
  duration_seconds: z.number(),
  scene_role: z.string(),
  visual_direction: z.string(),
  voiceover: z.string(),
  on_screen_text: z.array(z.string()),
  sound_direction: z.string(),
});

const videoScriptSchema = z.object({
  asset_type: z.literal("video_script"),
  campaign_name: z.string(),
  video_title: z.string(),
  duration_seconds: z.number(),
  opening_hook: z.string(),
  primary_angle: z.string(),
  cta_text: z.string(),
  music_direction: z.string(),
  scenes: z.array(videoSceneSchema).min(1),
  full_script_text: z.string(),
});

// ─── Custom Asset (chat-generated) ───────────────────────────────────
const customAssetTextContentSchema = z.object({
  format: z.enum(["markdown", "plain", "html"]),
  body: z.string(),
  word_count_estimate: z.number().int().nonnegative(),
});

const customAssetImageSchema = z.object({
  prompt: z.string(),
  alt_text: z.string(),
  aspect_ratio: z.enum(["1:1", "4:5", "16:9", "9:16", "3:2", "2:3"]),
  orientation: z.enum(["square", "portrait", "landscape"]),
  style_notes: z.string(),
  public_url: z.string().nullable(),
  file_path: z.string().nullable(),
  status: z.enum(["pending", "generating", "ready", "failed"]),
});

const customAssetItemSchema = z.object({
  index: z.number().int().positive(),
  kind: z.enum(["text", "image", "mixed"]),
  item_title: z.string().nullable(),
  text_content: customAssetTextContentSchema.nullable(),
  image: customAssetImageSchema.nullable(),
  notes: z.string().nullable(),
}).refine(
  (it) =>
    (it.kind === "text"  && it.text_content !== null && it.image === null) ||
    (it.kind === "image" && it.text_content === null && it.image !== null) ||
    (it.kind === "mixed" && it.text_content !== null && it.image !== null),
  { message: "kind must match populated fields" }
);

const customAssetSchema = z.object({
  asset_type: z.literal("custom_asset"),
  campaign_name: z.string(),
  custom_type_label: z.string().min(1),
  title: z.string().min(1),
  summary: z.string(),
  intent_keywords: z.array(z.string()),
  items: z.array(customAssetItemSchema).min(1),
  delivery_notes: z.string().nullable(),
});

export type CustomAssetOutput = z.infer<typeof customAssetSchema>;

// ─── Schema Registry ─────────────────────────────────────────────────
export const ASSET_OUTPUT_SCHEMAS: Record<string, z.ZodSchema> = {
  ad_copy: adCopySchema,
  banner_graphics: bannerGraphicsSchema,
  blog_post: blogPostSchema,
  campaign_brief: campaignBriefSchema,
  metadata: metadataSchema,
  cta_variations: ctaVariationsSchema,
  email_copy: emailCopySchema,
  image_prompts: imagePromptsSchema,
  landing_page_copy: landingPageSchema,
  offer_variations: offerVariationsSchema,
  social_captions: socialCaptionsSchema,
  video_script: videoScriptSchema,
  custom_asset: customAssetSchema,
};

// ─── Types ───────────────────────────────────────────────────────────
export type AdCopyOutput = z.infer<typeof adCopySchema>;
export type BannerGraphicsOutput = z.infer<typeof bannerGraphicsSchema>;
export type BlogPostOutput = z.infer<typeof blogPostSchema>;
export type CampaignBriefOutput = z.infer<typeof campaignBriefSchema>;
export type MetadataOutput = z.infer<typeof metadataSchema>;
export type CtaVariationsOutput = z.infer<typeof ctaVariationsSchema>;
export type EmailCopyOutput = z.infer<typeof emailCopySchema>;
export type ImagePromptsOutput = z.infer<typeof imagePromptsSchema>;
export type LandingPageOutput = z.infer<typeof landingPageSchema>;
export type OfferVariationsOutput = z.infer<typeof offerVariationsSchema>;
export type SocialCaptionsOutput = z.infer<typeof socialCaptionsSchema>;
export type VideoScriptOutput = z.infer<typeof videoScriptSchema>;

// ─── Validation ──────────────────────────────────────────────────────
export function validateAssetOutput(
  assetType: string,
  data: unknown,
): { success: true; data: unknown } | { success: false; errors: string[] } {
  const schema = ASSET_OUTPUT_SCHEMAS[assetType];
  if (!schema) {
    return { success: false, errors: [`Unknown asset type: ${assetType}`] };
  }
  const result = schema.safeParse(data);
  if (result.success) {
    return { success: true, data: result.data };
  }
  const errors = result.error.issues.map(
    (issue) => `${issue.path.join(".")}: ${issue.message}`,
  );
  return { success: false, errors };
}

// ─── JSON Extraction ─────────────────────────────────────────────────
/** Extract JSON from AI response that may contain markdown code fences or surrounding text */
export function tryParseJsonContent(rawText: string): { parsed: unknown; error?: string } {
  if (!rawText || !rawText.trim()) {
    return { parsed: null, error: "Empty response" };
  }

  // Try direct parse first
  try {
    return { parsed: JSON.parse(rawText) };
  } catch {
    // continue
  }

  // Try extracting from markdown code fence
  const fenceMatch = rawText.match(/```(?:json)?\s*\n?([\s\S]*?)```/);
  if (fenceMatch) {
    try {
      return { parsed: JSON.parse(fenceMatch[1].trim()) };
    } catch {
      // continue
    }
  }

  // Try finding first { to last }
  const firstBrace = rawText.indexOf("{");
  const lastBrace = rawText.lastIndexOf("}");
  if (firstBrace !== -1 && lastBrace > firstBrace) {
    try {
      return { parsed: JSON.parse(rawText.substring(firstBrace, lastBrace + 1)) };
    } catch {
      // continue
    }
  }

  return { parsed: null, error: "Could not extract valid JSON from response" };
}

/** Try to get structured data from a campaign asset's content field */
export function tryGetStructured(asset: { content?: unknown; text_content?: string | null }): unknown | null {
  if (!asset.content) return null;
  const content = asset.content as Record<string, unknown>;
  if (content.structured && typeof content.structured === "object") {
    return content.structured;
  }
  return null;
}
