import { z } from "zod";

// Asset types the user can select in the channel mix
export const ASSET_TYPE_OPTIONS = [
  { value: "ad_copy", label: "Ad Copy" },
  { value: "social_captions", label: "Social Assets" },
  { value: "email_copy", label: "Email Copy" },
  { value: "video_script", label: "Video Script" },
  { value: "banner_graphics", label: "Banner Graphics" },
  { value: "blog_post", label: "Blog Post" },
] as const;

// General/foundational assets that can optionally be included
export const GENERAL_ASSET_OPTIONS = [
  { value: "campaign_brief", label: "Campaign Brief" },
  { value: "metadata", label: "Campaign Metadata" },
  { value: "cta_variations", label: "CTA Variations" },
  { value: "offer_variations", label: "Offer Variations" },
  { value: "image_prompts", label: "Images & Prompts" },
  { value: "landing_page_copy", label: "Landing Page Copy" },
] as const;

// Friendly display labels for every asset_type (derived from the options above)
export const ASSET_TYPE_LABELS: Record<string, string> = Object.fromEntries(
  [...ASSET_TYPE_OPTIONS, ...GENERAL_ASSET_OPTIONS].map((o) => [o.value, o.label])
);

// Short one-line descriptions for each asset_type, shown on tiles and detail pages.
export const ASSET_TYPE_DESCRIPTIONS: Record<string, string> = {
  ad_copy: "Headline, body & CTA variations for paid ads.",
  social_captions: "Captions, hashtags & matching images for each social platform.",
  email_copy: "Subject lines and email body variations.",
  video_script: "Scene-by-scene script for video content.",
  banner_graphics: "Display banner concepts with generated graphics.",
  blog_post: "Full long-form blog article.",
  campaign_brief: "The strategic overview of the campaign.",
  metadata: "SEO titles, descriptions & metadata.",
  cta_variations: "Call-to-action button/line variations.",
  offer_variations: "Different ways to frame the offer.",
  image_prompts: "AI image prompts plus the generated images for your campaign visuals.",
  landing_page_copy: "Full landing page copy, section by section.",
};

// Keep CHANNEL_OPTIONS for backward compat (used in sample data generation etc.)
export const CHANNEL_OPTIONS = ASSET_TYPE_OPTIONS.map((o) => o.value);

export const INPUT_TYPES = [
  { value: "logo", label: "Logo" },
  { value: "product_image", label: "Product Image" },
  { value: "brand_guidelines", label: "Brand Guidelines" },
  { value: "reference_creative", label: "Reference Creative" },
  { value: "avatar_reference", label: "Avatar Reference" },
  { value: "other", label: "Other" },
] as const;

export const campaignSchema = z.object({
  name: z.string().trim().min(1, "Campaign name is required").max(150),
  avatar_id: z.string().uuid("Please select an avatar"),
  product_id: z.string().uuid("Please select a product"),
  objective: z.string().trim().max(2000).optional().default(""),
  channel_mix: z.array(z.string()).min(1, "Select at least one asset type"),
  generation_mode: z.enum(["full", "selective"]).default("full"),
  notes: z.string().trim().max(2000).optional().default(""),
});

export type CampaignFormData = z.infer<typeof campaignSchema>;

export const defaultCampaignValues: CampaignFormData = {
  name: "",
  avatar_id: "",
  product_id: "",
  objective: "",
  channel_mix: [],
  generation_mode: "full",
  notes: "",
};
