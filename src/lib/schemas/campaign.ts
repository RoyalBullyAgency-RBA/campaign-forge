export const ASSET_TYPE_OPTIONS = [
  { value: "ad_copy", label: "Ad Copy" },
  { value: "social_captions", label: "Social Assets" },
  { value: "email_copy", label: "Email Copy" },
  { value: "video_script", label: "Video Script" },
  { value: "banner_graphics", label: "Banner Graphics" },
  { value: "blog_post", label: "Blog Post" },
] as const;

export const GENERAL_ASSET_OPTIONS = [
  { value: "campaign_brief", label: "Campaign Brief" },
  { value: "metadata", label: "Campaign Metadata" },
  { value: "cta_variations", label: "CTA Variations" },
  { value: "offer_variations", label: "Offer Variations" },
  { value: "image_prompts", label: "Images & Prompts" },
  { value: "landing_page_copy", label: "Landing Page Copy" },
] as const;

export const ASSET_TYPE_LABELS: Record<string, string> = Object.fromEntries(
  [...ASSET_TYPE_OPTIONS, ...GENERAL_ASSET_OPTIONS].map((o) => [o.value, o.label])
);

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

export const INPUT_TYPES = [
  { value: "logo", label: "Logo" },
  { value: "product_image", label: "Product Image" },
  { value: "brand_guidelines", label: "Brand Guidelines" },
  { value: "reference_creative", label: "Reference Creative" },
  { value: "avatar_reference", label: "Avatar Reference" },
  { value: "other", label: "Other" },
] as const;

export interface CampaignFormData {
  name: string;
  avatar_id: string;
  product_id: string;
  objective: string;
  channel_mix: string[];
  generation_mode: "full" | "selective";
  notes: string;
}
