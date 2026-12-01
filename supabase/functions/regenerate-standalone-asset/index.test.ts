// Pins what regenerate-standalone-asset does today: only POST from a
// signed-in user with a uuid asset_id gets in; the asset must be the
// caller's own, read through their RLS-scoped client; the source
// conversation's avatar, product and brand kit, when still the caller's,
// become the prompt's context; it asks the AI gateway for the asset's schema
// filled in, retrying twice with the rejection when the answer isn't valid;
// a valid answer is committed as a new version through
// standalone_asset_commit_version; image prompts in it replace the asset's
// image rows and queue one standalone_asset_image job per version, with a
// worker kick; and it logs the outcome. The auth server, the database, the AI
// gateway and automation-worker are faked at fetch, behind the real Supabase
// client.

import { assertEquals } from "https://deno.land/std@0.224.0/assert/mod.ts";
import { getSchemaTemplate } from "../_shared/assetSchemas.ts";
import { maxTokensForAsset } from "../_shared/tokenBudget.ts";
import { loadFunction, type RecordedRequest, type Route } from "../_shared/testing/functionHarness.ts";

const URL_BASE = "https://project.example";
const AI_URL = "https://ai.gateway.lovable.dev/v1/chat/completions";
const ENV = {
  SUPABASE_URL: URL_BASE,
  SUPABASE_ANON_KEY: "anon-key",
  SUPABASE_SERVICE_ROLE_KEY: "service-role-key",
  LOVABLE_API_KEY: "lovable-key",
};
const USER_ID = "a2b3c4d5-e6f7-4809-91a2-b3c4d5e6f7a8";
const ASSET_ID = "b3c4d5e6-f708-491a-a2b3-c4d5e6f7a8b9";
const CONVERSATION_ID = "c4d5e6f7-0819-4a2b-b3c4-d5e6f7a8b9ca";
const AVATAR_ID = "d5e6f708-192a-4b3c-84d5-e6f7a8b9cadb";
const PRODUCT_ID = "e6f70819-2a3b-4c4d-95e6-f7a8b9cadbec";
const BRAND_KIT_ID = "f708192a-3b4c-4d5e-a6f7-a8b9cadbecfd";
const JOB_ID = "08192a3b-4c5d-4e6f-b7a8-b9cadbecfd0e";

const fn = await loadFunction("regenerate-standalone-asset", ENV);

type Row = Record<string, unknown>;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

function regenerateRequest(body: unknown, authorization: string | null = "Bearer user-jwt", method = "POST") {
  const headers = new Headers({ "Content-Type": "application/json" });
  if (authorization !== null) headers.set("Authorization", authorization);
  return new Request(`${URL_BASE}/functions/v1/regenerate-standalone-asset`, {
    method,
    headers,
    body: method === "GET" ? undefined : typeof body === "string" ? body : JSON.stringify(body),
  });
}

/** GoTrue's GET /auth/v1/user answer for a valid access token. */
const signedIn: Route = {
  method: "GET",
  url: `${URL_BASE}/auth/v1/user`,
  respond: () =>
    Response.json({
      id: USER_ID,
      aud: "authenticated",
      role: "authenticated",
      email: "person@example.test",
      app_metadata: { provider: "email", providers: ["email"] },
      user_metadata: {},
      identities: [],
      created_at: "2026-01-01T00:00:00Z",
      updated_at: "2026-01-01T00:00:00Z",
      is_anonymous: false,
    }),
};

/** The AI gateway's OpenAI-shaped chat completion answer with this content. */
function completion(content: string | null) {
  return () =>
    Response.json({
      id: "chatcmpl-faked",
      object: "chat.completion",
      created: 1764324000,
      model: "google/gemini-3-flash-preview",
      choices: [{ index: 0, message: { role: "assistant", content }, finish_reason: "stop" }],
      usage: { prompt_tokens: 1200, completion_tokens: 600, total_tokens: 1800 },
    });
}

const noContent = () => new Response(null, { status: 204 });
const created = () => new Response(null, { status: 201 });

function rest(method: string, table: string, respond: Route["respond"]): Route {
  return { method, url: `${URL_BASE}/rest/v1/${table}`, respond };
}

function imagePrompt(index: number, promptText: string): Row {
  return {
    index,
    category_key: "hero",
    category_label: "Hero Image",
    prompt_text: promptText,
    primary_angle: "freshness",
    orientation: "landscape",
    recommended_aspect_ratio: "16:9",
  };
}

const IMAGE_PROMPTS = {
  asset_type: "image_prompts",
  campaign_name: "Spring visuals",
  image_prompts: [
    imagePrompt(1, "A tray of warm croissants on a marble counter"),
    imagePrompt(2, "short"),
    imagePrompt(3, "Bakery storefront at   dawn with soft light"),
  ],
};

function assetRow(overrides: Row = {}): Row {
  return {
    id: ASSET_ID,
    user_id: USER_ID,
    asset_type: "image_prompts",
    title: "Spring visuals",
    content: { image_prompts: [imagePrompt(1, "An older take on croissants")] },
    text_content: "1. An older take",
    version_number: 3,
    source_conversation_id: null,
    ...overrides,
  };
}

interface World {
  /** The asset the caller's client can read, or null when it finds none. */
  asset?: Row | null;
  /** The asset read's answer, replacing the asset. */
  assetRead?: () => Response;
  /** The source conversation the caller's client can read, or null when it finds none. */
  conversation?: Row | null;
  /** Active ai_prompts rows. */
  prompts?: Row[];
  /** The gateway's answer to each call, in order; the last repeats. */
  ai?: (() => Response)[];
  /** The commit RPC's answer; the default returns the asset at version 4. */
  commit?: () => Response;
  /** The image rows insert's answer. */
  imagesInsert?: () => Response;
  /** The job upsert's answer; the default returns the new job. */
  jobUpsert?: () => Response;
}

/** The auth server, database, AI gateway and worker as they answer the function: a maybeSingle() GET reads a list. */
function routes(world: World = {}): Route[] {
  const asset = world.asset === undefined ? assetRow() : world.asset;
  const conversation = world.conversation === undefined
    ? { selected_avatar_id: AVATAR_ID, selected_product_id: PRODUCT_ID, selected_brand_kit_id: BRAND_KIT_ID }
    : world.conversation;
  const answers = world.ai ?? [completion(JSON.stringify(IMAGE_PROMPTS))];
  let calls = 0;
  return [
    signedIn,
    rest("GET", "standalone_assets", () => world.assetRead ? world.assetRead() : Response.json(asset ? [asset] : [])),
    rest("GET", "ai_chat_conversations", () => Response.json(conversation ? [conversation] : [])),
    rest("GET", "avatars", () => Response.json([{ id: AVATAR_ID, name: "Busy parent", industry: "Food" }])),
    rest("GET", "products", () => Response.json([{ id: PRODUCT_ID, name: "Example Bakery", category: "pastries" }])),
    rest("GET", "brand_kits", () => Response.json([{ id: BRAND_KIT_ID, name: "Example Brand", banned_words: ["cheap", " ", "deal"] }])),
    rest("GET", "ai_prompts", () => Response.json(world.prompts ?? [])),
    {
      method: "POST",
      url: AI_URL,
      respond: () => {
        calls += 1;
        return answers[Math.min(calls, answers.length) - 1]();
      },
    },
    rest("POST", "rpc/standalone_asset_commit_version", () =>
      world.commit ? world.commit() : Response.json({ ...assetRow(), version_number: 4 })),
    rest("DELETE", "standalone_asset_images", noContent),
    rest("POST", "standalone_asset_images", () => world.imagesInsert ? world.imagesInsert() : created()),
    rest("POST", "automation_jobs", () => world.jobUpsert ? world.jobUpsert() : Response.json({ id: JOB_ID }, { status: 201 })),
    rest("POST", "generation_logs", created),
    {
      method: "POST",
      url: `${URL_BASE}/functions/v1/automation-worker`,
      respond: () => Response.json({ processed: 0, results: [] }),
    },
  ];
}

function summary(requests: RecordedRequest[]) {
  return requests.map((r) => `${r.method} ${decodeURIComponent(r.url)}`);
}

function bodyOf(request: RecordedRequest | undefined): unknown {
  return request?.body ? JSON.parse(request.body) : undefined;
}

function find(requests: RecordedRequest[], method: string, prefix: string) {
  return requests.filter((r) => r.method === method && r.url.startsWith(prefix));
}

function logRows(requests: RecordedRequest[]): unknown[] {
  return find(requests, "POST", `${URL_BASE}/rest/v1/generation_logs`).map((r) => {
    const body = bodyOf(r);
    const row: unknown = Array.isArray(body) ? body[0] : body;
    return row;
  });
}

/** The messages of each gateway call. */
function aiMessages(requests: RecordedRequest[]): unknown[] {
  return find(requests, "POST", AI_URL).map((r) => {
    const body = bodyOf(r);
    return isRecord(body) ? body["messages"] : body;
  });
}

const AUTH = `GET ${URL_BASE}/auth/v1/user`;
const ASSET_READ =
  `GET ${URL_BASE}/rest/v1/standalone_assets?select=id,user_id,asset_type,title,content,text_content,version_number,source_conversation_id&id=eq.${ASSET_ID}&user_id=eq.${USER_ID}`;
const PROMPTS_READ = `GET ${URL_BASE}/rest/v1/ai_prompts?select=prompt_key,system_prompt,user_prompt,is_active&is_active=eq.true`;
const COMMIT = `POST ${URL_BASE}/rest/v1/rpc/standalone_asset_commit_version`;
const IMAGES_DELETE = `DELETE ${URL_BASE}/rest/v1/standalone_asset_images?standalone_asset_id=eq.${ASSET_ID}`;
const IMAGES_INSERT = `POST ${URL_BASE}/rest/v1/standalone_asset_images?columns="standalone_asset_id","variation_index","prompt","status"`;
const JOB_UPSERT = `POST ${URL_BASE}/rest/v1/automation_jobs?on_conflict=job_type,idempotency_key&select=id`;
const LOG = `POST ${URL_BASE}/rest/v1/generation_logs?columns="user_id","campaign_id","level","event_type","message","metadata"`;
const KICK_LOG = `POST ${URL_BASE}/rest/v1/generation_logs`;
const KICK = `POST ${URL_BASE}/functions/v1/automation-worker`;

const NO_CONTEXT = "(No Avatar, Product, Brand Kit, or files selected.)";

/** The built-in system prompt with this context, as the function sends it. */
function defaultSystemPrompt(context: string, title = "Spring visuals") {
  return `You are a senior marketing strategist inside the Campaign Forge app.

Return ONLY one valid JSON object matching the schema given by the user turn. No prose, no markdown, no code fences. Fill every string field with high-quality, specific content — never leave a field empty, and never add or remove keys.

CONTEXT (may be empty — use only what is relevant):
${context}

Notes:
- The schema contains a "campaign_name" compatibility field. Fill it with the working title provided. It is only a label — this deliverable does NOT belong to a campaign, so never reference "the campaign" in copy unless asked.

WORKING TITLE (use for the campaign_name compatibility field): ${title}`;
}

const TEMPLATE = getSchemaTemplate("image_prompts", "Spring visuals", ["Facebook", "Instagram", "Email", "Google Ads"]);

function userPrompt(steer: string) {
  return `Regenerate this "image_prompts" deliverable titled "Spring visuals".

The current version (v3) is:
${JSON.stringify(assetRow()["content"])}

${steer}
Return ONLY valid JSON matching this exact schema (same keys, filled in):
${TEMPLATE}`;
}

const FRESH = "Produce a materially fresh, higher-quality take. Do not simply restate the current version.\n";

Deno.test("regenerate-standalone-asset: a preflight gets the CORS headers, any other method but POST is 405, and nothing is called", async () => {
  const preflight = await fn.call(new Request(`${URL_BASE}/functions/v1/regenerate-standalone-asset`, { method: "OPTIONS" }));
  assertEquals(preflight.response.status, 200);
  assertEquals(await preflight.response.text(), "");
  assertEquals(preflight.response.headers.get("Access-Control-Allow-Origin"), "*");
  const get = await fn.call(regenerateRequest(null, "Bearer user-jwt", "GET"));
  assertEquals(get.response.status, 405);
  assertEquals(await get.response.json(), { error: "Method not allowed" });
  assertEquals([...preflight.requests, ...get.requests], []);
});

Deno.test("regenerate-standalone-asset: without a Bearer token it is 401 and calls nothing; a token auth rejects is 401 after the auth check", async () => {
  for (const authorization of [null, "Basic abc"]) {
    const { response, requests } = await fn.call(regenerateRequest({ asset_id: ASSET_ID }, authorization));
    assertEquals(response.status, 401);
    assertEquals(await response.json(), { error: "Unauthorized" });
    assertEquals(requests, []);
  }
  const rejected: Route = {
    method: "GET",
    url: `${URL_BASE}/auth/v1/user`,
    respond: () => Response.json({ code: 403, error_code: "bad_jwt", msg: "invalid JWT" }, { status: 403 }),
  };
  const { response, requests } = await fn.call(regenerateRequest({ asset_id: ASSET_ID }, "Bearer service-role-key"), [rejected]);
  assertEquals(response.status, 401);
  assertEquals(summary(requests), [AUTH]);
});

Deno.test("regenerate-standalone-asset: a missing, non-uuid or unreadable asset_id is 400 after only the auth check", async () => {
  for (const body of [{}, { asset_id: "asset-1" }, { asset_id: 5 }, "not json"]) {
    const { response, requests } = await fn.call(regenerateRequest(body), routes());
    assertEquals(response.status, 400, JSON.stringify(body));
    assertEquals(await response.json(), { error: "asset_id is required" });
    assertEquals(summary(requests), [AUTH]);
  }
});

Deno.test("regenerate-standalone-asset: an asset the caller can't read is 404 and a failed read is 500, before any AI call", async () => {
  const missing = await fn.call(regenerateRequest({ asset_id: ASSET_ID }), routes({ asset: null }));
  assertEquals(missing.response.status, 404);
  assertEquals(await missing.response.json(), { error: "Asset not found" });
  assertEquals(summary(missing.requests), [AUTH, ASSET_READ]);
  assertEquals(missing.requests[1]?.headers["authorization"], "Bearer user-jwt");

  const failed = await fn.call(
    regenerateRequest({ asset_id: ASSET_ID }),
    routes({ assetRead: () => Response.json({ code: "42501", details: null, hint: null, message: "permission denied" }, { status: 403 }) }),
  );
  assertEquals(failed.response.status, 500);
  assertEquals(await failed.response.json(), { error: "Could not load the asset" });
  assertEquals(summary(failed.requests), [AUTH, ASSET_READ]);
});

Deno.test("regenerate-standalone-asset: a valid answer is committed as a new version, its image prompts replace the images, and one job is queued and kicked", async () => {
  const { response, requests } = await fn.call(regenerateRequest({ asset_id: ASSET_ID }), routes());
  assertEquals(response.status, 200);
  assertEquals(await response.json(), { ok: true, asset_id: ASSET_ID, version_number: 4, images_queued: 2 });
  assertEquals(summary(requests).slice(0, 9), [AUTH, ASSET_READ, PROMPTS_READ, `POST ${AI_URL}`, COMMIT, IMAGES_DELETE, IMAGES_INSERT, JOB_UPSERT, KICK]);
  // The kick's log is written in the background, so which of the two logs lands first is not the function's choice.
  assertEquals(summary(requests).slice(9).sort(), [KICK_LOG, LOG].sort());

  const [ai] = find(requests, "POST", AI_URL);
  assertEquals(ai?.headers["authorization"], "Bearer lovable-key");
  assertEquals(bodyOf(ai), {
    model: "google/gemini-3-flash-preview",
    messages: [
      { role: "system", content: defaultSystemPrompt(NO_CONTEXT) },
      { role: "user", content: userPrompt(FRESH) },
    ],
    max_tokens: maxTokensForAsset("image_prompts", TEMPLATE),
    stream: false,
  });

  const commit = find(requests, "POST", `${URL_BASE}/rest/v1/rpc/`)[0];
  assertEquals(commit?.headers["authorization"], "Bearer service-role-key");
  const committed = bodyOf(commit);
  assertEquals(isRecord(committed) ? { ...committed, p_text_content: typeof committed["p_text_content"] } : committed, {
    p_asset_id: ASSET_ID,
    p_content: IMAGE_PROMPTS,
    p_text_content: "string",
    p_actor: USER_ID,
    p_source: "regenerated",
  });

  assertEquals(bodyOf(find(requests, "POST", `${URL_BASE}/rest/v1/standalone_asset_images`)[0]), [
    { standalone_asset_id: ASSET_ID, variation_index: 0, prompt: "A tray of warm croissants on a marble counter", status: "queued" },
    { standalone_asset_id: ASSET_ID, variation_index: 1, prompt: "Bakery storefront at dawn with soft light", status: "queued" },
  ]);

  const upsert = find(requests, "POST", `${URL_BASE}/rest/v1/automation_jobs`)[0];
  assertEquals(upsert?.headers["prefer"]?.includes("resolution=ignore-duplicates"), true, upsert?.headers["prefer"]);
  const job = bodyOf(upsert);
  assertEquals(isRecord(job) ? { ...job, run_after: typeof job["run_after"] } : job, {
    user_id: USER_ID,
    campaign_id: null,
    job_type: "standalone_asset_image",
    payload: { standalone_asset_id: ASSET_ID },
    status: "queued",
    idempotency_key: `standalone_asset_image:${ASSET_ID}:v4`,
    run_after: "string",
  });

  const kick = find(requests, "POST", `${URL_BASE}/functions/`)[0];
  assertEquals(kick?.headers["authorization"], "Bearer service-role-key");
  const byEvent = (a: unknown, b: unknown) => String(isRecord(a) ? a["event_type"] : a).localeCompare(String(isRecord(b) ? b["event_type"] : b));
  assertEquals(logRows(requests).sort(byEvent), [
    {
      user_id: USER_ID,
      campaign_id: null,
      level: "info",
      event_type: "standalone_asset_regenerated",
      message: "Standalone image_prompts regenerated to v4",
      metadata: { asset_id: ASSET_ID, version: 4, images_queued: 2 },
    },
    {
      user_id: USER_ID,
      campaign_id: null,
      automation_job_id: JOB_ID,
      level: "info",
      event_type: "worker_kicked",
      message: "Queue worker invoked after enqueue/resume",
      metadata: {},
    },
  ]);
});

Deno.test("regenerate-standalone-asset: the user's instructions steer the prompt, trimmed", async () => {
  const { requests } = await fn.call(regenerateRequest({ asset_id: ASSET_ID, user_instructions: "  Warmer, more rustic.  " }), routes());
  const [messages] = aiMessages(requests);
  assertEquals(Array.isArray(messages) ? messages[1] : messages, {
    role: "user",
    content: userPrompt('Apply these instructions:\n"""Warmer, more rustic."""\n'),
  });
});

Deno.test("regenerate-standalone-asset: the caller's source conversation gives the context and banned words", async () => {
  const { response, requests } = await fn.call(
    regenerateRequest({ asset_id: ASSET_ID }),
    routes({ asset: assetRow({ source_conversation_id: CONVERSATION_ID }) }),
  );
  assertEquals(response.status, 200);
  assertEquals(summary(requests).slice(0, 3), [
    AUTH,
    ASSET_READ,
    `GET ${URL_BASE}/rest/v1/ai_chat_conversations?select=selected_avatar_id,selected_product_id,selected_brand_kit_id&id=eq.${CONVERSATION_ID}&user_id=eq.${USER_ID}`,
  ]);
  // The three reads run together, so only which were made is pinned.
  assertEquals(summary(requests).slice(3, 6).sort(), [
    `GET ${URL_BASE}/rest/v1/avatars?select=*&id=eq.${AVATAR_ID}`,
    `GET ${URL_BASE}/rest/v1/brand_kits?select=*&id=eq.${BRAND_KIT_ID}`,
    `GET ${URL_BASE}/rest/v1/products?select=*&id=eq.${PRODUCT_ID}`,
  ]);
  for (const request of requests.slice(1, 6)) assertEquals(request.headers["authorization"], "Bearer user-jwt", request.url);
  const [messages] = aiMessages(requests);
  const system = Array.isArray(messages) && isRecord(messages[0]) ? String(messages[0]["content"]) : "";
  assertEquals(system.includes("TARGET AUDIENCE / AVATAR:\n- Name: Busy parent\n- Industry: Food"), true, system);
  assertEquals(system.includes("PRODUCT / OFFER:\n- Name: Example Bakery\n- Category: pastries"), true, system);
  assertEquals(system.includes("- Brand: Example Brand"), true, system);
  assertEquals(system.endsWith("\n\nBanned words that must never appear: cheap, deal."), true, system);

  const gone = await fn.call(regenerateRequest({ asset_id: ASSET_ID }), routes({ asset: assetRow({ source_conversation_id: CONVERSATION_ID }), conversation: null }));
  assertEquals(summary(gone.requests)[3], PROMPTS_READ);
  const [goneMessages] = aiMessages(gone.requests);
  assertEquals(Array.isArray(goneMessages) ? goneMessages[0] : goneMessages, { role: "system", content: defaultSystemPrompt(NO_CONTEXT) });
});

Deno.test("regenerate-standalone-asset: a stored standalone_chat_asset_system prompt, else standalone_chat_system, replaces the built-in one", async () => {
  const prompts = [
    { prompt_key: "standalone_chat_system", system_prompt: "Chat system. Context: {{context}}", user_prompt: "", is_active: true },
    { prompt_key: "standalone_chat_asset_system", system_prompt: "Asset system. Context: {{ context }}", user_prompt: "", is_active: true },
  ];
  const suffix = "\n\nWORKING TITLE (use for the campaign_name compatibility field): Spring visuals";
  for (const [rows, system] of [[prompts, "Asset system. Context: "], [prompts.slice(0, 1), "Chat system. Context: "]] as const) {
    const { requests } = await fn.call(regenerateRequest({ asset_id: ASSET_ID }), routes({ prompts: [...rows] }));
    const [messages] = aiMessages(requests);
    assertEquals(Array.isArray(messages) ? messages[0] : messages, { role: "system", content: `${system}${NO_CONTEXT}${suffix}` });
  }
});

Deno.test("regenerate-standalone-asset: an invalid answer is retried with the rejection, and a valid retry is committed", async () => {
  const { response, requests } = await fn.call(
    regenerateRequest({ asset_id: ASSET_ID }),
    routes({ ai: [completion('```json\n{"image_prompts": []}\n```'), completion(JSON.stringify(IMAGE_PROMPTS))] }),
  );
  assertEquals(response.status, 200);
  const [, retry] = aiMessages(requests);
  assertEquals(Array.isArray(retry) ? retry.slice(2) : retry, [
    { role: "assistant", content: '```json\n{"image_prompts": []}\n```' },
    {
      role: "user",
      content:
        "Your previous response was rejected:\nimage_prompts must have at least one item\n\nReturn ONLY a corrected JSON object matching the schema exactly. No prose, no code fences.",
    },
  ]);
});

Deno.test("regenerate-standalone-asset: three answers that aren't valid leave the version untouched, log it and answer 502", async () => {
  const { response, requests } = await fn.call(
    regenerateRequest({ asset_id: ASSET_ID }),
    routes({ ai: [completion("not json at all"), completion("[1, 2]"), completion(null)] }),
  );
  assertEquals(response.status, 502);
  assertEquals(await response.json(), { error: "The AI could not produce a valid version. Your current version was left untouched." });
  assertEquals(summary(requests), [AUTH, ASSET_READ, PROMPTS_READ, `POST ${AI_URL}`, `POST ${AI_URL}`, `POST ${AI_URL}`, LOG]);
  const [second, third] = aiMessages(requests).slice(1);
  assertEquals(Array.isArray(second) && isRecord(second[3]) ? second[3]["content"] : second, "Your previous response was rejected:\nCould not extract valid JSON from response\n\nReturn ONLY a corrected JSON object matching the schema exactly. No prose, no code fences.");
  assertEquals(Array.isArray(third) && isRecord(third[3]) ? third[3]["content"] : third, "Your previous response was rejected:\nCould not extract JSON from the AI response\n\nReturn ONLY a corrected JSON object matching the schema exactly. No prose, no code fences.");
  assertEquals(logRows(requests), [{
    user_id: USER_ID,
    campaign_id: null,
    level: "warn",
    event_type: "standalone_asset_regenerate_failed",
    message: "Regeneration of standalone image_prompts produced no valid output",
    metadata: { asset_id: ASSET_ID, validation_errors: ["Empty response"] },
  }]);
});

Deno.test("regenerate-standalone-asset: a gateway error answers 500 with the sanitized message, and without a key it is 500 before any call", async () => {
  const cases: [number, string, string][] = [
    [429, '{"error":"Too many requests"}', "Rate limit exceeded. Please try again in a moment."],
    [402, '{"error":"payment required"}', "AI credits exhausted. Please add funds in Settings > Workspace > Usage."],
    [503, "<html>bad gateway</html>", "AI service temporarily unavailable. Please try again in a few minutes."],
    [400, '{"error":"ai gateway error 400: bad request"}', "bad request"],
  ];
  for (const [status, body, error] of cases) {
    const { response, requests } = await fn.call(regenerateRequest({ asset_id: ASSET_ID }), routes({ ai: [() => new Response(body, { status })] }));
    assertEquals(response.status, 500, body);
    assertEquals(await response.json(), { error }, body);
    assertEquals(summary(requests), [AUTH, ASSET_READ, PROMPTS_READ, `POST ${AI_URL}`]);
  }
  const noKey = await loadFunction("regenerate-standalone-asset", { ...ENV, LOVABLE_API_KEY: "" });
  const { response, requests } = await noKey.call(regenerateRequest({ asset_id: ASSET_ID }), routes());
  assertEquals(response.status, 500);
  assertEquals(await response.json(), { error: "AI is not configured" });
  assertEquals(summary(requests), [AUTH, ASSET_READ, PROMPTS_READ]);
});

Deno.test(`regenerate-standalone-asset: a failed commit answers 500 with "[object Object]" and queues nothing`, async () => {
  const { response, requests } = await fn.call(
    regenerateRequest({ asset_id: ASSET_ID }),
    routes({ commit: () => Response.json({ code: "P0001", details: null, hint: null, message: "asset not found" }, { status: 400 }) }),
  );
  assertEquals(response.status, 500);
  // PostgREST's error is a plain object, not an Error, so its message is "[object Object]".
  assertEquals(await response.json(), { error: "[object Object]" });
  assertEquals(summary(requests), [AUTH, ASSET_READ, PROMPTS_READ, `POST ${AI_URL}`, COMMIT]);
});

Deno.test("regenerate-standalone-asset: without a version from the commit it uses the asset's next one", async () => {
  const { response, requests } = await fn.call(regenerateRequest({ asset_id: ASSET_ID }), routes({ commit: () => Response.json(null) }));
  assertEquals(await response.json(), { ok: true, asset_id: ASSET_ID, version_number: 4, images_queued: 2 });
  const job = bodyOf(find(requests, "POST", `${URL_BASE}/rest/v1/automation_jobs`)[0]);
  assertEquals(isRecord(job) ? job["idempotency_key"] : job, `standalone_asset_image:${ASSET_ID}:v4`);
});

Deno.test("regenerate-standalone-asset: a failed image insert queues no job and reports 0 images", async () => {
  const { response, requests, logs } = await fn.call(
    regenerateRequest({ asset_id: ASSET_ID }),
    routes({ imagesInsert: () => Response.json({ code: "23505", details: null, hint: null, message: "duplicate key" }, { status: 409 }) }),
  );
  assertEquals(await response.json(), { ok: true, asset_id: ASSET_ID, version_number: 4, images_queued: 0 });
  assertEquals(summary(requests), [AUTH, ASSET_READ, PROMPTS_READ, `POST ${AI_URL}`, COMMIT, IMAGES_DELETE, IMAGES_INSERT, LOG]);
  assertEquals(logs.map((line) => [line.level, line.args[0]]), [["error", "failed to queue standalone asset images:"]]);
});

Deno.test("regenerate-standalone-asset: a duplicate job the upsert ignores still kicks the worker, with no job id", async () => {
  // maybeSingle() on a POST asks for one object, so PostgREST answers an
  // ignored duplicate, which returns no row, with 406 PGRST116; the client
  // reads that as no data and no error.
  const ignoredDuplicate = () =>
    Response.json({
      code: "PGRST116",
      details: "The result contains 0 rows",
      hint: null,
      message: "JSON object requested, multiple (or no) rows returned",
    }, { status: 406 });
  const { response, requests } = await fn.call(regenerateRequest({ asset_id: ASSET_ID }), routes({ jobUpsert: ignoredDuplicate }));
  assertEquals(find(requests, "POST", `${URL_BASE}/rest/v1/automation_jobs`)[0]?.headers["accept"], "application/vnd.pgrst.object+json");
  assertEquals(await response.json(), { ok: true, asset_id: ASSET_ID, version_number: 4, images_queued: 2 });
  assertEquals(find(requests, "POST", `${URL_BASE}/functions/`).length, 1);
  const kickLog = logRows(requests).find((row) => isRecord(row) && row["event_type"] === "worker_kicked");
  assertEquals(isRecord(kickLog) ? kickLog["automation_job_id"] : kickLog, null);
});

Deno.test("regenerate-standalone-asset: a type with no image prompts is committed without touching images or jobs", async () => {
  const adCopy = { channels: [{ channel_key: "facebook", channel_label: "Facebook", variations: [] }] };
  const { response, requests } = await fn.call(
    regenerateRequest({ asset_id: ASSET_ID }),
    routes({ asset: assetRow({ asset_type: "ad_copy" }), ai: [completion(JSON.stringify(adCopy))] }),
  );
  assertEquals(await response.json(), { ok: true, asset_id: ASSET_ID, version_number: 4, images_queued: 0 });
  assertEquals(summary(requests), [AUTH, ASSET_READ, PROMPTS_READ, `POST ${AI_URL}`, COMMIT, LOG]);
});
