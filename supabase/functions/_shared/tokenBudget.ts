/**
 * Output token budget for one structured asset generation.
 *
 * The budget used to be a flat 4096 for every asset type outside a short
 * long-form list. That silently truncated `ad_copy`. Its schema template is the
 * only one that grows with the campaign's channel count — `getSchemaTemplate`
 * emits five variations per channel — so a wide enough campaign asks for more
 * JSON than the model is allowed to finish. The response comes back cut off
 * mid-object and `JSON.parse` throws, which the queue then reports as
 * "AI service temporarily unavailable".
 *
 * Measured against the live gateway on 2026-09-16: at 7 channels a completed
 * response was 15,918 characters against a 6,140-character template — a fill
 * ratio of ~2.6x. Generation was green at 1, 6 and 7 channels and red at 9, 11
 * and 12, which is exactly where that ratio crosses 4096 tokens.
 *
 * The fix scales the budget with the template rather than raising the constant,
 * because a constant only moves the cliff: 8192 would fail again around 15
 * channels.
 */

/** Floor for schema-driven assets — the historical default. */
export const MIN_BUDGET = 4096;

/** Floor for long-form prose assets — the historical exception. */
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
 * type's floor, which is the old behaviour and stays correct for every asset
 * type whose template is fixed-size.
 */
export function maxTokensForAsset(assetType: string, schemaTemplate?: string): number {
  const floor = LONG_FORM_TYPES.includes(assetType) ? LONG_FORM_BUDGET : MIN_BUDGET;
  if (!schemaTemplate) return floor;

  const estimated = Math.ceil(
    (schemaTemplate.length / CHARS_PER_TOKEN) * FILL_RATIO * SAFETY_FACTOR,
  );
  return Math.min(MAX_BUDGET, Math.max(floor, estimated));
}
