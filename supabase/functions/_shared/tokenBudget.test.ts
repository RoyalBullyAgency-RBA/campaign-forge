// Deno tests for the structured-asset output token budget.
// Run with: deno test supabase/functions/_shared/tokenBudget.test.ts
//
// These are pure functions over a schema template string, so the tests never
// touch the network, the gateway or a real project.

import { assert, assertEquals } from "https://deno.land/std@0.224.0/assert/mod.ts";
import {
  LONG_FORM_BUDGET,
  MAX_BUDGET,
  MIN_BUDGET,
  maxTokensForAsset,
} from "./tokenBudget.ts";
import { getSchemaTemplate } from "./assetSchemas.ts";

const channels = (n: number) => Array.from({ length: n }, (_, i) => `Channel ${i + 1}`);
const adCopyTemplate = (n: number) => getSchemaTemplate("ad_copy", "A Campaign", channels(n));

// --------------------------------------------------------------- the regression

// The bug: a 12-channel campaign asked for ~6,800 output tokens against a flat
// 4096 cap, so the JSON came back truncated and JSON.parse threw. Bisected on
// 2026-09-16: green at 7 channels, red at 9, 11 and 12.
Deno.test("ad_copy at 12 channels gets more than the old flat 4096", () => {
  const budget = maxTokensForAsset("ad_copy", adCopyTemplate(12));
  assert(
    budget > MIN_BUDGET,
    `12-channel ad_copy must exceed the old ${MIN_BUDGET} cap, got ${budget}`,
  );
  assert(budget >= 6800, `budget must cover the ~6,800 tokens measured, got ${budget}`);
});

Deno.test("every channel count that was observed red now clears its measured need", () => {
  // Measured fill ratio was ~2.6x the template; the budget carries headroom on top.
  for (const n of [9, 11, 12, 18]) {
    const template = adCopyTemplate(n);
    const need = Math.ceil((template.length / 4) * 2.6);
    const budget = maxTokensForAsset("ad_copy", template);
    assert(budget >= need, `${n} channels: budget ${budget} below measured need ${need}`);
  }
});

Deno.test("the budget grows with the channel count", () => {
  const small = maxTokensForAsset("ad_copy", adCopyTemplate(1));
  const medium = maxTokensForAsset("ad_copy", adCopyTemplate(7));
  const large = maxTokensForAsset("ad_copy", adCopyTemplate(12));
  assert(small <= medium, `${small} should not exceed ${medium}`);
  assert(medium < large, `${medium} should be below ${large}`);
});

// ------------------------------------------------------- unchanged behaviour

Deno.test("long-form prose keeps its 8192 floor despite a tiny template", () => {
  // blog_post's template is under 400 characters but the output is an article,
  // so the scaled estimate must never drag it below the old floor.
  for (const type of ["campaign_brief", "landing_page_copy", "blog_post", "cta_variations"]) {
    const budget = maxTokensForAsset(type, getSchemaTemplate(type, "A Campaign", channels(12)));
    assertEquals(budget, LONG_FORM_BUDGET, `${type} should stay at ${LONG_FORM_BUDGET}`);
  }
});

Deno.test("fixed-size schema assets keep the 4096 floor", () => {
  for (const type of ["social_captions", "offer_variations", "image_prompts", "video_script"]) {
    const budget = maxTokensForAsset(type, getSchemaTemplate(type, "A Campaign", channels(12)));
    assertEquals(budget, MIN_BUDGET, `${type} should stay at ${MIN_BUDGET}`);
  }
});

Deno.test("omitting the template falls back to the type's floor", () => {
  assertEquals(maxTokensForAsset("ad_copy"), MIN_BUDGET);
  assertEquals(maxTokensForAsset("blog_post"), LONG_FORM_BUDGET);
});

Deno.test("an absurd channel list is capped rather than unbounded", () => {
  const budget = maxTokensForAsset("ad_copy", adCopyTemplate(500));
  assertEquals(budget, MAX_BUDGET);
});
