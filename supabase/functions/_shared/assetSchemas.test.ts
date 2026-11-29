// Pins what the asset schema helpers do today: which keys each asset type
// requires, how JSON is pulled out of a model reply, how structured assets
// render as text and what the schema templates look like.

import { assert, assertEquals } from "https://deno.land/std@0.224.0/assert/mod.ts";
import { extractJson, getSchemaTemplate, structuredToText, validateAgainstSchema } from "./assetSchemas.ts";

Deno.test("validateAgainstSchema: a non-object is rejected before anything else", () => {
  assertEquals(validateAgainstSchema("ad_copy", null), { valid: false, errors: ["Response is not a valid JSON object"] });
  assertEquals(validateAgainstSchema("ad_copy", "text"), { valid: false, errors: ["Response is not a valid JSON object"] });
});

Deno.test("validateAgainstSchema: an unknown asset type is rejected", () => {
  assertEquals(validateAgainstSchema("podcast", {}), { valid: false, errors: ["Unknown asset type: podcast"] });
});

Deno.test("validateAgainstSchema: each missing or mistyped top-level key is reported", () => {
  const result = validateAgainstSchema("video_script", { video_title: 3, scenes: {} });
  assertEquals(result, {
    valid: false,
    errors: [
      "video_title must be a string, got number",
      "scenes must be an array, got object",
      "Missing required key: duration_seconds",
    ],
  });
});

Deno.test("validateAgainstSchema: an object key rejects null and arrays", () => {
  const result = validateAgainstSchema("metadata", {
    meta_title: "t",
    meta_description: "d",
    og_tags: [],
    utm_parameters: [{ index: 1, channel_key: "a", utm_source: "s", utm_medium: "m", utm_campaign: "c" }],
  });
  assertEquals(result.errors, ["og_tags must be an object, got object"]);
  assertEquals(
    validateAgainstSchema("metadata", { meta_title: "t", meta_description: "d", og_tags: null, utm_parameters: [] }).errors,
    ["og_tags must be an object, got object", "utm_parameters must have at least one item"],
  );
});

Deno.test("validateAgainstSchema: only the first array item's keys are checked", () => {
  const result = validateAgainstSchema("email_copy", {
    emails: [{ index: 1, email_key: "k", subject_line: "s" }, "not checked"],
  });
  assertEquals(result.errors, ["emails[0] missing required key: body_copy", "emails[0] missing required key: primary_cta_text"]);
  assertEquals(validateAgainstSchema("email_copy", { emails: ["x"] }).errors, ["emails[0] must be an object"]);
});

Deno.test("validateAgainstSchema: an optional array is checked only when present", () => {
  const base = {
    meta_title: "t",
    meta_description: "d",
    og_tags: {},
    utm_parameters: [{ index: 1, channel_key: "a", utm_source: "s", utm_medium: "m", utm_campaign: "c" }],
  };
  assertEquals(validateAgainstSchema("metadata", base), { valid: true, errors: [] });
  assertEquals(validateAgainstSchema("metadata", { ...base, ab_test_hypotheses: [{ index: 1 }] }).errors, [
    "ab_test_hypotheses[0] missing required key: test_variable",
    "ab_test_hypotheses[0] missing required key: hypothesis",
  ]);
});

Deno.test("validateAgainstSchema: every template is valid for its own type once arrays are filled", () => {
  const types = [
    "ad_copy",
    "banner_graphics",
    "blog_post",
    "campaign_brief",
    "metadata",
    "cta_variations",
    "email_copy",
    "image_prompts",
    "landing_page_copy",
    "offer_variations",
    "social_captions",
    "video_script",
  ];
  for (const type of types) {
    const template: unknown = JSON.parse(getSchemaTemplate(type, "Spring Sale", ["Facebook"]));
    assertEquals(validateAgainstSchema(type, template), { valid: true, errors: [] }, type);
  }
});

function templateField(type: string, channels: string[], key: string): unknown {
  const template: unknown = JSON.parse(getSchemaTemplate(type, "Spring Sale", channels));
  return typeof template === "object" && template !== null && !Array.isArray(template)
    ? Object.entries(template).find(([k]) => k === key)?.[1]
    : undefined;
}

function customAsset(items: unknown[]) {
  return { custom_type_label: "Flyer", title: "T", summary: "S", intent_keywords: [], items };
}

Deno.test("validateAgainstSchema: custom_asset items must match their kind", () => {
  const result = validateAgainstSchema(
    "custom_asset",
    customAsset([
      { index: 1, kind: "text", text_content: "hi", image: null },
      { index: 2, kind: "text", text_content: null, image: null },
      { index: 3, kind: "image", text_content: "x", image: {} },
      { index: 4, kind: "mixed", text_content: "x", image: null },
      { index: 5, kind: "video" },
      { index: 6, kind: "image", image: {} },
      { index: 7, kind: "mixed", text_content: "x", image: {} },
    ]),
  );
  assertEquals(result.errors, [
    "items[1] kind='text' requires text_content set and image=null",
    "items[2] kind='image' requires image set and text_content=null",
    "items[3] kind='mixed' requires both text_content and image set",
    "items[4].kind must be one of text|image|mixed, got 'video'",
  ]);
});

Deno.test("validateAgainstSchema: custom_asset indexes must be positive integers counting from 1", () => {
  const result = validateAgainstSchema(
    "custom_asset",
    customAsset([
      { index: 1, kind: "text", text_content: "a" },
      { index: 1.5, kind: "text", text_content: "b" },
      { index: 3, kind: "text", text_content: "c" },
      null,
    ]),
  );
  assertEquals(result.errors, [
    "items[1].index must be a positive integer",
    "items[3] must be an object",
    "items must be indexed contiguously from 1 (got 1,1.5,3)",
  ]);
});

Deno.test("extractJson: plain JSON, fenced JSON and JSON inside prose are all read", () => {
  assertEquals(extractJson('{"a":1}'), { parsed: { a: 1 } });
  assertEquals(extractJson('Here:\n```json\n{"a":2}\n```\nDone'), { parsed: { a: 2 } });
  assertEquals(extractJson('```\n{"a":3}```'), { parsed: { a: 3 } });
  assertEquals(extractJson('Sure! {"a":{"b":4}} hope that helps'), { parsed: { a: { b: 4 } } });
});

Deno.test("extractJson: empty and unreadable replies give an error", () => {
  assertEquals(extractJson(""), { parsed: null, error: "Empty response" });
  assertEquals(extractJson("   \n"), { parsed: null, error: "Empty response" });
  assertEquals(extractJson("no json { here"), { parsed: null, error: "Could not extract valid JSON from response" });
});

Deno.test("structuredToText: ad copy renders a section per channel and variation", () => {
  const text = structuredToText("ad_copy", {
    channels: [{
      channel_label: "Facebook",
      variations: [
        { index: 1, angle: "A", headline: "H1", body_text: "B1", call_to_action: "Buy" },
        { index: 2, angle: "B", headline: "H2", body_text: "B2", call_to_action: "Go" },
      ],
    }],
  });
  assertEquals(
    text,
    "## Facebook\n\n### Facebook - Variation 1\n**Angle:** A\n**Headline:** H1\n**Body:** B1\n**CTA:** Buy\n\n---\n\n### Facebook - Variation 2\n**Angle:** B\n**Headline:** H2\n**Body:** B2\n**CTA:** Go",
  );
});

Deno.test("structuredToText: social captions are numbered with hashtags and platforms", () => {
  const text = structuredToText("social_captions", {
    captions: [{ caption_text: "Hello", cta_text: "Shop", hashtags: ["#a", "#b"], platform_fit: ["facebook", "instagram"], tone_style: "fun" }],
  });
  assertEquals(text, "1. Hello\n\nShop\n\n#a #b\n\nPlatforms: facebook, instagram | Tone: fun");
});

Deno.test("structuredToText: banners, emails, image prompts and offers render their fields", () => {
  assertEquals(
    structuredToText("banner_graphics", {
      banner_items: [{ index: 1, size: "728x90", headline: "H", body_text: "B", cta_text: "C", visual_direction: "V", primary_angle: "A" }],
    }),
    "### Banner 1: 728x90\n**Headline:** H\n**Body:** B\n**CTA:** C\n**Visual Direction:** V\n**Angle:** A",
  );
  assertEquals(
    structuredToText("email_copy", {
      emails: [{ email_label: "Welcome", subject_line: "S", preview_text: "P", body_copy: "Body", primary_cta_text: "C" }],
    }),
    "### Welcome\n**Subject:** S\n**Preview:** P\n\nBody\n\n**CTA:** C",
  );
  assertEquals(
    structuredToText("image_prompts", {
      image_prompts: [{ index: 1, category_label: "Hero", orientation: "landscape", recommended_aspect_ratio: "16:9", prompt_text: "A beach" }],
    }),
    "1. **Hero** (landscape, 16:9)\nA beach",
  );
  const offer = structuredToText("offer_variations", { offer_variations: [{ offer_name: "Deal", core_angle: "Save" }] });
  assert(offer.startsWith("## Deal\n**Angle:** Save\n**Hook:** undefined"));
  assert(offer.endsWith("**CTA Direction:** undefined"));
});

Deno.test("structuredToText: long-form types use their markdown field, else pretty JSON", () => {
  assertEquals(structuredToText("blog_post", { body_markdown: "# Post" }), "# Post");
  assertEquals(structuredToText("video_script", { full_script_text: "Scene 1" }), "Scene 1");
  assertEquals(structuredToText("landing_page_copy", { full_page_markdown: "# Page" }), "# Page");
  assertEquals(structuredToText("blog_post", { blog_title: "T" }), '{\n  "blog_title": "T"\n}');
  assertEquals(structuredToText("campaign_brief", { campaign_overview: "O" }), '{\n  "campaign_overview": "O"\n}');
});

Deno.test("structuredToText: missing arrays render empty, a renderer that throws falls back to JSON", () => {
  assertEquals(structuredToText("ad_copy", {}), "");
  assertEquals(structuredToText("social_captions", { captions: [null] }), '{\n  "captions": [\n    null\n  ]\n}');
});

Deno.test("getSchemaTemplate: ad copy has five variations for each channel, keyed from its label", () => {
  const template: unknown = JSON.parse(getSchemaTemplate("ad_copy", "Spring Sale", ["Google Search", "TikTok/Reels"]));
  assertEquals(template, {
    asset_type: "ad_copy",
    campaign_name: "Spring Sale",
    channels: ["Google Search", "TikTok/Reels"].map((label, i) => ({
      channel_key: ["google_search", "tiktok_reels"][i],
      channel_label: label,
      variations: [1, 2, 3, 4, 5].map((index) => ({ index, angle: "", headline: "", body_text: "", call_to_action: "" })),
    })),
  });
});

Deno.test("getSchemaTemplate: metadata has a UTM row per channel", () => {
  const blankUtm = { utm_source: "", utm_medium: "", utm_campaign: "", utm_content: "", utm_term: "" };
  assertEquals(templateField("metadata", ["Email", "Paid Social"], "utm_parameters"), [
    { index: 1, channel_key: "email", channel_label: "Email", ...blankUtm },
    { index: 2, channel_key: "paid_social", channel_label: "Paid Social", ...blankUtm },
  ]);
});

Deno.test("getSchemaTemplate: item counts per type", () => {
  const count = (type: string, key: string) => {
    const items = templateField(type, [], key);
    assert(Array.isArray(items), `${type}.${key} is an array`);
    return items.length;
  };
  assertEquals(count("banner_graphics", "banner_items"), 5);
  assertEquals(count("cta_variations", "intent_groups"), 5);
  assertEquals(count("email_copy", "emails"), 3);
  assertEquals(count("image_prompts", "image_prompts"), 10);
  assertEquals(count("offer_variations", "offer_variations"), 5);
  assertEquals(count("social_captions", "captions"), 10);
  assertEquals(count("landing_page_copy", "faq_items"), 5);
  assertEquals(count("video_script", "scenes"), 1);
});

Deno.test("getSchemaTemplate: an unknown type, including custom_asset, gives an empty object", () => {
  assertEquals(getSchemaTemplate("custom_asset", "C", []), "{}");
  assertEquals(getSchemaTemplate("podcast", "C", []), "{}");
});
