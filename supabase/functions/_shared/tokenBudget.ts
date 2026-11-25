/**
 * Output token budget for one structured asset generation.
 *
 * Scales with the schema template because `ad_copy`'s grows with the campaign's
 * channel count (`getSchemaTemplate` emits five variations per channel). Too
 * small a budget cuts the response off mid-object and `JSON.parse` throws.
 */

/** Floor for schema-driven assets. */
export const MIN_BUDGET = 4096;

/** Floor for long-form prose assets. */
export const LONG_FORM_BUDGET = 8192;

/** Ceiling, so a pathological channel list cannot ask for an unbounded completion. */
export const MAX_BUDGET = 16384;

/**
 * Long-form prose: a small template that expands into a lot of writing. Template
 * size predicts nothing here (`blog_post`'s template is 384 characters), so
 * these keep a fixed floor instead of a scaled estimate.
 */
export const LONG_FORM_TYPES = [
  'campaign_brief',
  'landing_page_copy',
  'blog_post',
  'cta_variations',
];

const CHARS_PER_TOKEN = 4;

/** Completed output divided by empty template, measured on ad_copy at 7 channels. */
const FILL_RATIO = 2.6;

/** Headroom for a verbose completion, so the budget is the cap and not the target. */
const SAFETY_FACTOR = 1.5;

/**
 * How many output tokens this asset should be allowed.
 *
 * Pass `schemaTemplate` wherever it is in scope — without it the result is the
 * type's floor, which is correct for every asset type whose template is
 * fixed-size.
 */
export function maxTokensForAsset(assetType: string, schemaTemplate?: string): number {
  const floor = LONG_FORM_TYPES.includes(assetType) ? LONG_FORM_BUDGET : MIN_BUDGET;
  if (!schemaTemplate) return floor;

  const estimated = Math.ceil(
    (schemaTemplate.length / CHARS_PER_TOKEN) * FILL_RATIO * SAFETY_FACTOR,
  );
  return Math.min(MAX_BUDGET, Math.max(floor, estimated));
}
