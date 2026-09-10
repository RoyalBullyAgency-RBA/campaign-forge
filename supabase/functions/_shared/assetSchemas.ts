// Lightweight schema validation for Deno edge functions (no Zod dependency)

// Required keys per asset type — maps asset_type to expected shape
const REQUIRED_SCHEMAS: Record<string, Record<string, string>> = {
  ad_copy: { channels: 'array' },
  banner_graphics: { banner_items: 'array' },
  blog_post: { blog_title: 'string', meta_description: 'string', body_markdown: 'string', sections: 'array' },
  campaign_brief: {
    campaign_overview: 'string', campaign_objective: 'object',
    key_messaging_pillars: 'array', tone_and_voice_guidelines: 'object',
    channel_strategy: 'array', success_metrics: 'object',
  },
  metadata: { meta_title: 'string', meta_description: 'string', og_tags: 'object', utm_parameters: 'array' },
  cta_variations: { intent_groups: 'array' },
  email_copy: { emails: 'array' },
  image_prompts: { image_prompts: 'array' },
  landing_page_copy: { hero_section: 'object', benefit_sections: 'array', faq_items: 'array', final_cta_section: 'object' },
  offer_variations: { offer_variations: 'array' },
  social_captions: { captions: 'array' },
  video_script: { video_title: 'string', scenes: 'array', duration_seconds: 'number' },
  custom_asset: {
    custom_type_label: 'string',
    title: 'string',
    summary: 'string',
    intent_keywords: 'array',
    items: 'array',
  },
};

// Array item required keys
const ARRAY_ITEM_KEYS: Record<string, Record<string, string[]>> = {
  ad_copy: { channels: ['channel_key', 'channel_label', 'variations'] },
  banner_graphics: { banner_items: ['index', 'size', 'headline', 'body_text', 'cta_text', 'visual_direction'] },
  blog_post: { sections: ['index', 'heading'] },
  campaign_brief: {
    key_messaging_pillars: ['index', 'pillar_name', 'core_message'],
    channel_strategy: ['index', 'channel_key', 'channel_label'],
  },
  metadata: {
    utm_parameters: ['index', 'channel_key', 'utm_source', 'utm_medium', 'utm_campaign'],
    ab_test_hypotheses: ['index', 'test_variable', 'hypothesis'],
  },
  cta_variations: { intent_groups: ['intent_index', 'intent_key', 'intent_label', 'variations'] },
  email_copy: { emails: ['index', 'email_key', 'subject_line', 'body_copy', 'primary_cta_text'] },
  image_prompts: { image_prompts: ['index', 'category_key', 'prompt_text', 'orientation', 'recommended_aspect_ratio'] },
  landing_page_copy: {
    benefit_sections: ['index', 'headline', 'paragraph'],
    faq_items: ['index', 'question', 'answer'],
  },
  offer_variations: { offer_variations: ['index', 'offer_name', 'core_angle', 'primary_hook', 'value_proposition_framing'] },
  social_captions: { captions: ['index', 'caption_text', 'cta_text', 'hashtags', 'platform_fit', 'tone_style'] },
  video_script: { scenes: ['index', 'visual_direction', 'voiceover', 'on_screen_text'] },
  custom_asset: { items: ['index', 'kind'] },
};

export function validateAgainstSchema(
  assetType: string,
  parsed: unknown,
): { valid: boolean; errors: string[] } {
  const errors: string[] = [];

  if (!parsed || typeof parsed !== 'object') {
    return { valid: false, errors: ['Response is not a valid JSON object'] };
  }

  const obj = parsed as Record<string, unknown>;
  const requiredKeys = REQUIRED_SCHEMAS[assetType];

  if (!requiredKeys) {
    return { valid: false, errors: [`Unknown asset type: ${assetType}`] };
  }

  // Check required top-level keys and types
  for (const [key, expectedType] of Object.entries(requiredKeys)) {
    if (!(key in obj)) {
      errors.push(`Missing required key: ${key}`);
      continue;
    }
    const val = obj[key];
    if (expectedType === 'array' && !Array.isArray(val)) {
      errors.push(`${key} must be an array, got ${typeof val}`);
    } else if (expectedType === 'object' && (typeof val !== 'object' || val === null || Array.isArray(val))) {
      errors.push(`${key} must be an object, got ${typeof val}`);
    } else if (expectedType === 'string' && typeof val !== 'string') {
      errors.push(`${key} must be a string, got ${typeof val}`);
    } else if (expectedType === 'number' && typeof val !== 'number') {
      errors.push(`${key} must be a number, got ${typeof val}`);
    }
  }

  // Check array items have required keys
  const arrayItemKeys = ARRAY_ITEM_KEYS[assetType];
  if (arrayItemKeys) {
    for (const [arrayKey, requiredItemKeys] of Object.entries(arrayItemKeys)) {
      const arr = obj[arrayKey];
      if (!Array.isArray(arr)) continue;
      if (arr.length === 0) {
        errors.push(`${arrayKey} must have at least one item`);
        continue;
      }
      // Check first item only for performance
      const firstItem = arr[0];
      if (typeof firstItem !== 'object' || firstItem === null) {
        errors.push(`${arrayKey}[0] must be an object`);
        continue;
      }
      for (const itemKey of requiredItemKeys) {
        if (!(itemKey in firstItem)) {
          errors.push(`${arrayKey}[0] missing required key: ${itemKey}`);
        }
      }
    }
  }

  // Custom asset: enforce per-item kind/text/image invariants and contiguous indices
  if (assetType === 'custom_asset') {
    const items = (obj as any).items;
    if (Array.isArray(items)) {
      items.forEach((it: any, i: number) => {
        if (!it || typeof it !== 'object') {
          errors.push(`items[${i}] must be an object`);
          return;
        }
        const kind = it.kind;
        const hasText = it.text_content !== null && it.text_content !== undefined;
        const hasImage = it.image !== null && it.image !== undefined;

        if (kind === 'text' && (!hasText || hasImage)) {
          errors.push(`items[${i}] kind='text' requires text_content set and image=null`);
        } else if (kind === 'image' && (hasText || !hasImage)) {
          errors.push(`items[${i}] kind='image' requires image set and text_content=null`);
        } else if (kind === 'mixed' && (!hasText || !hasImage)) {
          errors.push(`items[${i}] kind='mixed' requires both text_content and image set`);
        } else if (kind && kind !== 'text' && kind !== 'image' && kind !== 'mixed') {
          errors.push(`items[${i}].kind must be one of text|image|mixed, got '${kind}'`);
        }

        if (typeof it.index !== 'number' || it.index < 1 || !Number.isInteger(it.index)) {
          errors.push(`items[${i}].index must be a positive integer`);
        }
      });

      const sorted = items
        .map((it: any) => it?.index)
        .filter((n: any) => typeof n === 'number')
        .sort((a: number, b: number) => a - b);
      for (let i = 0; i < sorted.length; i++) {
        if (sorted[i] !== i + 1) {
          errors.push(`items must be indexed contiguously from 1 (got ${sorted.join(',')})`);
          break;
        }
      }
    }
  }

  return { valid: errors.length === 0, errors };
}

/** Try to extract JSON from AI response text (handles code fences, surrounding text) */
export function extractJson(rawText: string): { parsed: unknown; error?: string } {
  if (!rawText?.trim()) return { parsed: null, error: 'Empty response' };

  // Direct parse
  try { return { parsed: JSON.parse(rawText) }; } catch { /* continue */ }

  // Code fence
  const fenceMatch = rawText.match(/```(?:json)?\s*\n?([\s\S]*?)```/);
  if (fenceMatch) {
    try { return { parsed: JSON.parse(fenceMatch[1].trim()) }; } catch { /* continue */ }
  }

  // First { to last }
  const first = rawText.indexOf('{');
  const last = rawText.lastIndexOf('}');
  if (first !== -1 && last > first) {
    try { return { parsed: JSON.parse(rawText.substring(first, last + 1)) }; } catch { /* continue */ }
  }

  return { parsed: null, error: 'Could not extract valid JSON from response' };
}

/** Convert structured JSON asset output to a flat text representation for text_content */
export function structuredToText(assetType: string, data: Record<string, unknown>): string {
  try {
    switch (assetType) {
      case 'ad_copy': {
        const channels = (data.channels as any[]) || [];
        return channels.map((ch: any) => {
          const vars = (ch.variations || []).map((v: any) =>
            `### ${ch.channel_label} - Variation ${v.index}\n**Angle:** ${v.angle}\n**Headline:** ${v.headline}\n**Body:** ${v.body_text}\n**CTA:** ${v.call_to_action}`
          ).join('\n\n---\n\n');
          return `## ${ch.channel_label}\n\n${vars}`;
        }).join('\n\n');
      }
      case 'banner_graphics': {
        const items = (data.banner_items as any[]) || [];
        return items.map((b: any) =>
          `### Banner ${b.index}: ${b.size}\n**Headline:** ${b.headline}\n**Body:** ${b.body_text}\n**CTA:** ${b.cta_text}\n**Visual Direction:** ${b.visual_direction}\n**Angle:** ${b.primary_angle}`
        ).join('\n\n---\n\n');
      }
      case 'blog_post':
        return (data.body_markdown as string) || JSON.stringify(data, null, 2);
      case 'email_copy': {
        const emails = (data.emails as any[]) || [];
        return emails.map((e: any) =>
          `### ${e.email_label}\n**Subject:** ${e.subject_line}\n**Preview:** ${e.preview_text}\n\n${e.body_copy}\n\n**CTA:** ${e.primary_cta_text}`
        ).join('\n\n---\n\n');
      }
      case 'social_captions': {
        const captions = (data.captions as any[]) || [];
        return captions.map((c: any, i: number) =>
          `${i + 1}. ${c.caption_text}\n\n${c.cta_text}\n\n${(c.hashtags || []).join(' ')}\n\nPlatforms: ${(c.platform_fit || []).join(', ')} | Tone: ${c.tone_style}`
        ).join('\n\n---\n\n');
      }
      case 'video_script': {
        return (data.full_script_text as string) || JSON.stringify(data, null, 2);
      }
      case 'landing_page_copy': {
        return (data.full_page_markdown as string) || JSON.stringify(data, null, 2);
      }
      case 'image_prompts': {
        const prompts = (data.image_prompts as any[]) || [];
        return prompts.map((p: any) =>
          `${p.index}. **${p.category_label}** (${p.orientation}, ${p.recommended_aspect_ratio})\n${p.prompt_text}`
        ).join('\n\n');
      }
      case 'offer_variations': {
        const vars = (data.offer_variations as any[]) || [];
        return vars.map((v: any) =>
          `## ${v.offer_name}\n**Angle:** ${v.core_angle}\n**Hook:** ${v.primary_hook}\n**Value Prop:** ${v.value_proposition_framing}\n**Pain Point:** ${v.target_pain_point_or_desire}\n**Buyer Trigger:** ${v.key_buyer_trigger}\n**Objection Addressed:** ${v.objection_addressed}\n**Urgency:** ${v.urgency_mechanism_or_alternative}\n**Bonus:** ${v.bonus_structure_or_included_value_alternative}\n**Appeal:** ${v.audience_appeal_explanation}\n**CTA Direction:** ${v.cta_direction}`
        ).join('\n\n---\n\n');
      }
      default:
        return JSON.stringify(data, null, 2);
    }
  } catch {
    return JSON.stringify(data, null, 2);
  }
}

/** Get the JSON schema template string for a given asset type (used in prompts) */
export function getSchemaTemplate(assetType: string, campaignName: string, channels: string[]): string {
  const templates: Record<string, unknown> = {
    ad_copy: {
      asset_type: "ad_copy",
      campaign_name: campaignName,
      channels: channels.map(ch => ({
        channel_key: ch.toLowerCase().replace(/[\s/]+/g, '_'),
        channel_label: ch,
        variations: [
          { index: 1, angle: "", headline: "", body_text: "", call_to_action: "" },
          { index: 2, angle: "", headline: "", body_text: "", call_to_action: "" },
          { index: 3, angle: "", headline: "", body_text: "", call_to_action: "" },
          { index: 4, angle: "", headline: "", body_text: "", call_to_action: "" },
          { index: 5, angle: "", headline: "", body_text: "", call_to_action: "" },
        ],
      })),
    },
    banner_graphics: {
      asset_type: "banner_graphics",
      campaign_name: campaignName,
      banner_items: [
        { index: 1, size: "728x90", headline: "", body_text: "", cta_text: "", visual_direction: "", primary_angle: "" },
        { index: 2, size: "300x250", headline: "", body_text: "", cta_text: "", visual_direction: "", primary_angle: "" },
        { index: 3, size: "160x600", headline: "", body_text: "", cta_text: "", visual_direction: "", primary_angle: "" },
        { index: 4, size: "320x50", headline: "", body_text: "", cta_text: "", visual_direction: "", primary_angle: "" },
        { index: 5, size: "970x250", headline: "", body_text: "", cta_text: "", visual_direction: "", primary_angle: "" },
      ],
    },
    blog_post: {
      asset_type: "blog_post",
      campaign_name: campaignName,
      blog_title: "", meta_description: "", blog_angle: "", target_keyword_theme: "",
      introduction_hook: "",
      sections: [{ index: 1, heading: "", subheadings: [] }],
      body_markdown: "",
      cta_text: "",
      link_anchor_texts: ["", "", "", "", ""],
    },
    campaign_brief: {
      asset_type: "campaign_brief",
      campaign_name: campaignName,
      campaign_overview: "",
      campaign_objective: { primary_goal: "", desired_audience_action: "", qualitative_success_definition: "" },
      target_audience_summary: "", audience_insight: "", product_positioning: "", value_proposition: "",
      key_messaging_pillars: [{ index: 1, pillar_name: "", strategic_purpose: "", core_message: "", audience_driver_addressed: "" }],
      objections_and_response_strategy: [{ index: 1, objection: "", why_it_matters: "", recommended_response_angle: "" }],
      tone_and_voice_guidelines: { tone_to_emphasize: [], tone_to_avoid: [], brand_expression_guidance: "" },
      creative_direction: { overall_messaging_feel: "", visual_themes: [], creative_mood: "", value_presentation_guidance: "", effective_creative_approaches: [], avoid: [] },
      channel_strategy: [{ index: 1, channel_key: "", channel_label: "", role_in_campaign: "", message_style: "", asset_emphasis: "", cta_intensity_guidance: "" }],
      cta_strategy: { ideal_next_step: "", cta_friction_level: "", cold_audience_cta_guidance: "", warm_audience_cta_guidance: "" },
      success_metrics: { performance_indicators: [], positive_quality_signals: [], warning_signs: [] },
      execution_notes: { important_constraints: [], consistency_reminders: [], proof_claim_limitations: [], offer_handling_cautions: [], overstatement_risks: [] },
    },
    metadata: {
      asset_type: "metadata",
      campaign_name: campaignName,
      meta_title: "", meta_description: "",
      og_tags: { og_title: "", og_description: "", og_type: "", og_image_alt: "" },
      utm_parameters: channels.map((ch, i) => ({
        index: i + 1, channel_key: ch.toLowerCase().replace(/[\s/]+/g, '_'),
        channel_label: ch, utm_source: "", utm_medium: "", utm_campaign: "", utm_content: "", utm_term: "",
      })),
      tracking_event_names: [""],
      ab_test_hypotheses: [{ index: 1, test_variable: "", variation_a: "", variation_b: "", hypothesis: "", expected_influence_metric: "" }],
    },
    cta_variations: {
      asset_type: "cta_variations",
      campaign_name: campaignName,
      intent_groups: [
        { intent_index: 1, intent_key: "learn_more", intent_label: "Learn More", variations: [{ index: 1, button_text: "", surrounding_context_copy: "", primary_angle: "", funnel_stage_fit: "" }] },
        { intent_index: 2, intent_key: "buy_now", intent_label: "Buy Now", variations: [{ index: 1, button_text: "", surrounding_context_copy: "", primary_angle: "", funnel_stage_fit: "" }] },
        { intent_index: 3, intent_key: "sign_up", intent_label: "Sign Up", variations: [{ index: 1, button_text: "", surrounding_context_copy: "", primary_angle: "", funnel_stage_fit: "" }] },
        { intent_index: 4, intent_key: "book_a_call", intent_label: "Book a Call", variations: [{ index: 1, button_text: "", surrounding_context_copy: "", primary_angle: "", funnel_stage_fit: "" }] },
        { intent_index: 5, intent_key: "download", intent_label: "Download", variations: [{ index: 1, button_text: "", surrounding_context_copy: "", primary_angle: "", funnel_stage_fit: "" }] },
      ],
    },
    email_copy: {
      asset_type: "email_copy",
      campaign_name: campaignName,
      emails: [
        { index: 1, email_key: "welcome_intro", email_label: "Welcome / Intro Email", subject_line: "", preview_text: "", body_copy: "", primary_cta_text: "", primary_cta_intensity: "low", primary_angle: "" },
        { index: 2, email_key: "value_benefit", email_label: "Value / Benefit Email", subject_line: "", preview_text: "", body_copy: "", primary_cta_text: "", primary_cta_intensity: "medium", primary_angle: "" },
        { index: 3, email_key: "conversion_cta", email_label: "Conversion / CTA Email", subject_line: "", preview_text: "", body_copy: "", primary_cta_text: "", primary_cta_intensity: "high", primary_angle: "" },
      ],
    },
    image_prompts: {
      asset_type: "image_prompts",
      campaign_name: campaignName,
      image_prompts: [
        { index: 1, category_key: "hero", category_label: "Hero Image", prompt_text: "", primary_angle: "", orientation: "", recommended_aspect_ratio: "" },
        { index: 2, category_key: "hero", category_label: "Hero Image", prompt_text: "", primary_angle: "", orientation: "", recommended_aspect_ratio: "" },
        { index: 3, category_key: "social_media", category_label: "Social Media Graphic", prompt_text: "", primary_angle: "", orientation: "", recommended_aspect_ratio: "" },
        { index: 4, category_key: "social_media", category_label: "Social Media Graphic", prompt_text: "", primary_angle: "", orientation: "", recommended_aspect_ratio: "" },
        { index: 5, category_key: "paid_ad", category_label: "Paid Ad Creative", prompt_text: "", primary_angle: "", orientation: "", recommended_aspect_ratio: "" },
        { index: 6, category_key: "paid_ad", category_label: "Paid Ad Creative", prompt_text: "", primary_angle: "", orientation: "", recommended_aspect_ratio: "" },
        { index: 7, category_key: "email_header", category_label: "Email Header", prompt_text: "", primary_angle: "", orientation: "", recommended_aspect_ratio: "" },
        { index: 8, category_key: "email_header", category_label: "Email Header", prompt_text: "", primary_angle: "", orientation: "", recommended_aspect_ratio: "" },
        { index: 9, category_key: "landing_page", category_label: "Landing Page Visual", prompt_text: "", primary_angle: "", orientation: "", recommended_aspect_ratio: "" },
        { index: 10, category_key: "landing_page", category_label: "Landing Page Visual", prompt_text: "", primary_angle: "", orientation: "", recommended_aspect_ratio: "" },
      ],
    },
    landing_page_copy: {
      asset_type: "landing_page_copy",
      campaign_name: campaignName,
      hero_section: { headline: "", subheadline: "", primary_cta: "", secondary_cta: "", supporting_paragraph: "" },
      benefit_sections: [
        { index: 1, headline: "", paragraph: "", bullets: ["", "", ""] },
        { index: 2, headline: "", paragraph: "", bullets: ["", "", ""] },
        { index: 3, headline: "", paragraph: "", bullets: ["", "", ""] },
      ],
      credibility_section: { headline: "", paragraph: "", credibility_points: ["", "", ""] },
      faq_items: [
        { index: 1, question: "", answer: "" },
        { index: 2, question: "", answer: "" },
        { index: 3, question: "", answer: "" },
        { index: 4, question: "", answer: "" },
        { index: 5, question: "", answer: "" },
      ],
      final_cta_section: { headline: "", paragraph: "", primary_cta: "", reassurance_line: "" },
      full_page_markdown: "",
    },
    offer_variations: {
      asset_type: "offer_variations",
      campaign_name: campaignName,
      offer_variations: Array.from({ length: 5 }, (_, i) => ({
        index: i + 1, offer_name: "", core_angle: "", primary_hook: "", value_proposition_framing: "",
        target_pain_point_or_desire: "", key_buyer_trigger: "", objection_addressed: "",
        urgency_mechanism_or_alternative: "", bonus_structure_or_included_value_alternative: "",
        audience_appeal_explanation: "", cta_direction: "",
      })),
    },
    social_captions: {
      asset_type: "social_captions",
      campaign_name: campaignName,
      captions: Array.from({ length: 10 }, (_, i) => ({
        index: i + 1, primary_angle: "", caption_text: "", cta_text: "",
        hashtags: [""], emojis_used: [""], platform_fit: ["facebook", "instagram"],
        length_type: "", tone_style: "",
      })),
    },
    video_script: {
      asset_type: "video_script",
      campaign_name: campaignName,
      video_title: "", duration_seconds: 60, opening_hook: "", primary_angle: "",
      cta_text: "", music_direction: "",
      scenes: [{ index: 1, duration_seconds: 0, scene_role: "", visual_direction: "", voiceover: "", on_screen_text: [""], sound_direction: "" }],
      full_script_text: "",
    },
  };

  return JSON.stringify(templates[assetType] || {}, null, 2);
}
