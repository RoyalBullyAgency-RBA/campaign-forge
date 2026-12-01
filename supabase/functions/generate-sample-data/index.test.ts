// Pins what generate-sample-data does today: only a caller the auth server
// knows gets in; the body's type picks the avatar, product or campaign form;
// the active sample_* prompts, read with the service role, replace the built-in
// system and user prompts one by one; the system prompt gets the form's JSON
// schema appended and goes to the AI gateway with the user prompt; the first
// choice's content, parsed as JSON, comes back as `data` (null content as
// data: null). A missing key, a bad body, a gateway error or content that isn't
// plain JSON is a 500 with the error's message. The auth server, the database
// and the AI gateway are faked at fetch, behind the real Supabase client.

import { assertEquals } from "https://deno.land/std@0.224.0/assert/mod.ts";
import { loadFunction, type RecordedRequest, type Route } from "../_shared/testing/functionHarness.ts";

const URL_BASE = "https://project.example";
const AI_URL = "https://ai.gateway.lovable.dev/v1/chat/completions";
const ENV = {
  SUPABASE_URL: URL_BASE,
  SUPABASE_ANON_KEY: "anon-key",
  SUPABASE_SERVICE_ROLE_KEY: "service-role-key",
  LOVABLE_API_KEY: "lovable-key",
};
const USER_ID = "e6f70819-2a3b-44c5-96d7-e8f9a0b1c2d3";
const CORS_HEADERS =
  "authorization, x-client-info, apikey, content-type, x-supabase-client-platform, x-supabase-client-platform-version, x-supabase-client-runtime, x-supabase-client-runtime-version";

const fn = await loadFunction("generate-sample-data", ENV);

function sampleRequest(body: unknown, authorization: string | null = "Bearer user-jwt") {
  const headers = new Headers({ "Content-Type": "application/json" });
  if (authorization !== null) headers.set("Authorization", authorization);
  return new Request(`${URL_BASE}/functions/v1/generate-sample-data`, {
    method: "POST",
    headers,
    body: typeof body === "string" ? body : JSON.stringify(body),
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
      usage: { prompt_tokens: 400, completion_tokens: 300, total_tokens: 700 },
    });
}

const SAMPLE_CAMPAIGN = {
  name: "Spring Pipeline Push",
  objective: "Book 40 demo calls from mid-market ops leads in six weeks.",
  notes: "Lean on the case study from the logistics pilot.",
  channel_mix: ["Email", "LinkedIn"],
};

interface PromptRow {
  prompt_key: string;
  system_prompt: string | null;
  user_prompt: string;
}

interface World {
  /** The active sample prompts the database holds. */
  prompts?: PromptRow[];
  /** The prompt read's answer instead of the rows. */
  promptRead?: Route["respond"];
  ai?: Route["respond"];
}

function routes(world: World = {}): Route[] {
  return [
    signedIn,
    { method: "GET", url: `${URL_BASE}/rest/v1/ai_prompts`, respond: world.promptRead ?? (() => Response.json(world.prompts ?? [])) },
    { method: "POST", url: AI_URL, respond: world.ai ?? completion(JSON.stringify(SAMPLE_CAMPAIGN)) },
  ];
}

function summary(requests: RecordedRequest[]) {
  return requests.map((r) => `${r.method} ${decodeURIComponent(r.url)}`);
}

interface Message {
  role: string;
  content: string;
}

function isMessage(value: unknown): value is Message {
  return typeof value === "object" && value !== null && "role" in value && "content" in value &&
    typeof value.role === "string" && typeof value.content === "string";
}

/** The messages the gateway was sent. */
function messagesOf(requests: RecordedRequest[]): Message[] {
  const body: unknown = JSON.parse(requests.find((r) => r.url === AI_URL)?.body ?? "null");
  const messages: unknown = typeof body === "object" && body !== null && "messages" in body ? body.messages : [];
  return Array.isArray(messages) ? messages.filter(isMessage) : [];
}

const SCHEMA_MARKER = "\n\nYou MUST respond with ONLY a valid JSON object (no markdown, no code fences) matching this JSON schema:\n";
const SCHEMA_END = "\nFill in ALL required keys with realistic, high-quality content.";

/** Splits the system prompt into the prompt itself and the JSON schema appended to it. */
function splitSystem(system: string): { prompt: string; schema: unknown } {
  const at = system.indexOf(SCHEMA_MARKER);
  const rest = system.slice(at + SCHEMA_MARKER.length);
  assertEquals(rest.endsWith(SCHEMA_END), true, "the schema instruction ends the system prompt");
  return { prompt: system.slice(0, at), schema: JSON.parse(rest.slice(0, -SCHEMA_END.length)) };
}

function requiredOf(schema: unknown): unknown {
  return typeof schema === "object" && schema !== null && "required" in schema ? schema.required : undefined;
}

const AUTH = `GET ${URL_BASE}/auth/v1/user`;
const PROMPTS =
  `GET ${URL_BASE}/rest/v1/ai_prompts?select=prompt_key,system_prompt,user_prompt&is_active=eq.true&prompt_key=in.(sample_avatar,sample_product,sample_campaign)`;
const AI = `POST ${AI_URL}`;

const BUILT_IN = {
  avatar: {
    system:
      "You are a marketing strategist. Generate creative, realistic, and diverse sample data for a customer avatar / ideal customer profile. Each call should produce a completely different persona from a random industry. Be specific and realistic — avoid generic placeholders. Vary the industries, demographics, and psychographics widely.",
    user: "Generate a single, creative, and realistic sample avatar. Make it unique and different from typical examples.",
    required: ["name", "industry", "audience_type", "demographics", "psychographics", "pain_points", "desires", "objections", "buying_triggers", "tone_preferences", "notes"],
  },
  product: {
    system:
      "You are a product marketing expert. Generate creative, realistic, and diverse sample data for a product or service. Each call should produce a completely different product from a random category. Be specific with features, benefits, and pricing — avoid generic placeholders. Vary the product types and industries widely.",
    user: "Generate a single, creative, and realistic sample product. Make it unique and different from typical examples.",
    required: ["name", "category", "description", "key_features", "benefits", "pricing", "usp", "offer_details", "brand_voice", "call_to_action", "notes"],
  },
  campaign: {
    system: (channels: string) =>
      `You are a digital marketing strategist. Generate creative, realistic sample data for a marketing campaign. The channel_mix MUST only include channels from this exact list: ${channels}. Pick 2-5 channels from that list. Each call should produce a completely different campaign idea.`,
    user: "Generate a single, creative, and realistic sample campaign. Make it unique and different from typical examples.",
    required: ["name", "objective", "notes", "channel_mix"],
  },
};

Deno.test("generate-sample-data: a preflight gets the CORS headers and calls nothing", async () => {
  const { response, requests } = await fn.call(new Request(`${URL_BASE}/functions/v1/generate-sample-data`, { method: "OPTIONS" }));
  assertEquals(response.status, 200);
  assertEquals(await response.text(), "");
  assertEquals(response.headers.get("Access-Control-Allow-Origin"), "*");
  assertEquals(response.headers.get("Access-Control-Allow-Headers"), CORS_HEADERS);
  assertEquals(requests, []);
});

Deno.test("generate-sample-data: without an Authorization header it is 401 and calls nothing", async () => {
  const { response, requests } = await fn.call(sampleRequest({ type: "avatar" }, null), routes());
  assertEquals(response.status, 401);
  assertEquals(response.headers.get("Access-Control-Allow-Origin"), "*");
  assertEquals(await response.json(), { error: "Unauthorized" });
  assertEquals(requests, []);
});

Deno.test("generate-sample-data: a token the auth server rejects is 401 after the auth check alone", async () => {
  const rejected: Route = {
    method: "GET",
    url: `${URL_BASE}/auth/v1/user`,
    respond: () => Response.json({ code: 403, error_code: "bad_jwt", msg: "invalid JWT" }, { status: 403 }),
  };
  const { response, requests } = await fn.call(sampleRequest({ type: "avatar" }), [rejected]);
  assertEquals(response.status, 401);
  assertEquals(await response.json(), { error: "Unauthorized" });
  assertEquals(summary(requests), [AUTH]);
  assertEquals([requests[0]?.headers["authorization"], requests[0]?.headers["apikey"]], ["Bearer user-jwt", "anon-key"]);
});

Deno.test("generate-sample-data: a body that isn't JSON is 500 with the parse error, after the auth check", async () => {
  let parseError = "";
  try {
    JSON.parse("not json");
  } catch (error) {
    parseError = error instanceof Error ? error.message : "";
  }
  const { response, requests, logs } = await fn.call(sampleRequest("not json"), routes());
  assertEquals(response.status, 500);
  assertEquals(await response.json(), { error: parseError });
  assertEquals(summary(requests), [AUTH]);
  assertEquals(logs.map((line) => [line.level, line.args[0]]), [["error", "generate-sample-data error:"]]);
});

Deno.test("generate-sample-data: without LOVABLE_API_KEY it is 500 after the auth check, before the prompts are read", async () => {
  const noKey = await loadFunction("generate-sample-data", { ...ENV, LOVABLE_API_KEY: "" });
  const { response, requests } = await noKey.call(sampleRequest({ type: "avatar" }), routes());
  assertEquals(response.status, 500);
  assertEquals(await response.json(), { error: "LOVABLE_API_KEY is not configured" });
  assertEquals(summary(requests), [AUTH]);
});

Deno.test("generate-sample-data: a type other than avatar, product or campaign is 400 after the prompts are read", async () => {
  for (const type of ["persona", undefined, "Avatar"]) {
    const { response, requests } = await fn.call(sampleRequest({ type }), routes());
    assertEquals(response.status, 400, String(type));
    assertEquals(await response.json(), { error: "Invalid type. Use: avatar, product, or campaign" });
    assertEquals(summary(requests), [AUTH, PROMPTS]);
  }
});

Deno.test("generate-sample-data: the prompts are read with the service role and the gateway is called with the Lovable key", async () => {
  const { requests } = await fn.call(sampleRequest({ type: "avatar" }), routes());
  assertEquals(summary(requests), [AUTH, PROMPTS, AI]);
  assertEquals(requests.map((r) => [r.headers["authorization"], r.headers["apikey"]]), [
    ["Bearer user-jwt", "anon-key"],
    ["Bearer service-role-key", "service-role-key"],
    ["Bearer lovable-key", undefined],
  ]);
  assertEquals(requests[2]?.headers["content-type"], "application/json");
});

Deno.test("generate-sample-data: each form uses its built-in prompts and schema, with the same model and settings", async () => {
  const cases: [string, string, string, unknown][] = [
    ["avatar", BUILT_IN.avatar.system, BUILT_IN.avatar.user, BUILT_IN.avatar.required],
    ["product", BUILT_IN.product.system, BUILT_IN.product.user, BUILT_IN.product.required],
    ["campaign", BUILT_IN.campaign.system("Email, LinkedIn, TikTok"), BUILT_IN.campaign.user, BUILT_IN.campaign.required],
  ];
  for (const [type, system, user, required] of cases) {
    const { requests } = await fn.call(sampleRequest({ type, channelOptions: ["Email", "LinkedIn", "TikTok"] }), routes());
    const body: unknown = JSON.parse(requests[2]?.body ?? "null");
    const settings = typeof body === "object" && body !== null && "model" in body && "temperature" in body && "max_tokens" in body
      ? [body.model, body.temperature, body.max_tokens]
      : body;
    assertEquals(settings, ["google/gemini-3-flash-preview", 0.8, 2048], type);
    const [systemMessage, userMessage, ...more] = messagesOf(requests);
    assertEquals([systemMessage?.role, userMessage?.role, more], ["system", "user", []]);
    const { prompt, schema } = splitSystem(systemMessage?.content ?? "");
    assertEquals(prompt, system, type);
    assertEquals(userMessage?.content, user, type);
    assertEquals(requiredOf(schema), required, type);
  }
});

Deno.test("generate-sample-data: the campaign schema sent is the fill_campaign tool's parameters in full", async () => {
  const { requests } = await fn.call(sampleRequest({ type: "campaign", channelOptions: ["Email"] }), routes());
  const { schema } = splitSystem(messagesOf(requests)[0]?.content ?? "");
  assertEquals(schema, {
    type: "object",
    properties: {
      name: { type: "string", description: "Creative campaign name" },
      objective: { type: "string", description: "1-2 sentence campaign objective with specific goals" },
      notes: { type: "string", description: "1-2 sentence internal campaign notes" },
      channel_mix: { type: "array", items: { type: "string" }, description: "2-5 channels from the allowed list" },
    },
    required: ["name", "objective", "notes", "channel_mix"],
    additionalProperties: false,
  });
});

Deno.test("generate-sample-data: a campaign without channelOptions lists no channels in its built-in prompt", async () => {
  const { requests } = await fn.call(sampleRequest({ type: "campaign" }), routes());
  assertEquals(splitSystem(messagesOf(requests)[0]?.content ?? "").prompt, BUILT_IN.campaign.system(""));
});

Deno.test("generate-sample-data: an active stored prompt replaces the built-in system and user prompts", async () => {
  const prompts: PromptRow[] = [
    { prompt_key: "sample_avatar", system_prompt: "Stored avatar system.", user_prompt: "Stored avatar user." },
    { prompt_key: "sample_product", system_prompt: "Stored product system.", user_prompt: "Stored product user." },
    { prompt_key: "sample_campaign", system_prompt: "Stored campaign system.", user_prompt: "Stored campaign user." },
  ];
  for (const type of ["avatar", "product", "campaign"]) {
    const { requests } = await fn.call(sampleRequest({ type, channelOptions: ["Email"] }), routes({ prompts }));
    const [systemMessage, userMessage] = messagesOf(requests);
    assertEquals(splitSystem(systemMessage?.content ?? "").prompt, `Stored ${type} system.`);
    assertEquals(userMessage?.content, `Stored ${type} user.`);
  }
});

Deno.test("generate-sample-data: a stored prompt without a system prompt keeps the built-in one and uses its user prompt", async () => {
  const prompts: PromptRow[] = [
    { prompt_key: "sample_product", system_prompt: null, user_prompt: "Stored product user." },
    { prompt_key: "sample_campaign", system_prompt: null, user_prompt: "Stored campaign user." },
  ];
  const product = messagesOf((await fn.call(sampleRequest({ type: "product" }), routes({ prompts }))).requests);
  assertEquals([splitSystem(product[0]?.content ?? "").prompt, product[1]?.content], [BUILT_IN.product.system, "Stored product user."]);
  const campaign = messagesOf((await fn.call(sampleRequest({ type: "campaign", channelOptions: ["SMS"] }), routes({ prompts }))).requests);
  assertEquals([splitSystem(campaign[0]?.content ?? "").prompt, campaign[1]?.content], [BUILT_IN.campaign.system("SMS"), "Stored campaign user."]);
});

Deno.test("generate-sample-data: a failed prompt read is ignored and the built-in prompts are used", async () => {
  const promptRead = () => Response.json({ code: "42P01", details: null, hint: null, message: "relation \"ai_prompts\" does not exist" }, { status: 404 });
  const { response, requests } = await fn.call(sampleRequest({ type: "avatar" }), routes({ promptRead }));
  assertEquals(response.status, 200);
  const [systemMessage, userMessage] = messagesOf(requests);
  assertEquals([splitSystem(systemMessage?.content ?? "").prompt, userMessage?.content], [BUILT_IN.avatar.system, BUILT_IN.avatar.user]);
});

Deno.test("generate-sample-data: the gateway's JSON content comes back as data", async () => {
  const { response, logs } = await fn.call(sampleRequest({ type: "campaign", channelOptions: ["Email", "LinkedIn"] }), routes());
  assertEquals(response.status, 200);
  assertEquals(response.headers.get("Content-Type"), "application/json");
  assertEquals(response.headers.get("Access-Control-Allow-Origin"), "*");
  assertEquals(await response.json(), { data: SAMPLE_CAMPAIGN });
  assertEquals(logs, []);
});

Deno.test("generate-sample-data: null content parses to null and comes back as data: null", async () => {
  const { response } = await fn.call(sampleRequest({ type: "campaign" }), routes({ ai: completion(null) }));
  assertEquals(response.status, 200);
  assertEquals(await response.json(), { data: null });
});

Deno.test("generate-sample-data: content that is fenced or prose, or no choice at all, is 500, asking to try again", async () => {
  const answers: Route["respond"][] = [
    completion(`\`\`\`json\n${JSON.stringify(SAMPLE_CAMPAIGN)}\n\`\`\``),
    completion("Here is a campaign idea."),
    () => Response.json({ id: "chatcmpl-faked", object: "chat.completion", choices: [] }),
  ];
  for (const ai of answers) {
    const { response, logs } = await fn.call(sampleRequest({ type: "campaign" }), routes({ ai }));
    assertEquals(response.status, 500);
    assertEquals(await response.json(), { error: "AI returned invalid JSON — please try again" });
    assertEquals(logs.map((line) => [line.level, line.args[0]]), [
      ["error", "generate-sample-data: AI did not return valid JSON:"],
      ["error", "generate-sample-data error:"],
    ]);
  }
});

Deno.test("generate-sample-data: a gateway error is 500 with its status and text, and is logged", async () => {
  for (const [status, text] of [[429, "Rate limit exceeded"], [402, "Payment required"], [500, "upstream failed"]] as const) {
    const ai = () => new Response(text, { status });
    const { response, logs } = await fn.call(sampleRequest({ type: "avatar" }), routes({ ai }));
    assertEquals(response.status, 500, String(status));
    assertEquals(await response.json(), { error: `AI gateway error: ${String(status)} — ${text}` });
    assertEquals(logs.map((line) => line.args), [
      ["AI gateway error:", status, text],
      ["generate-sample-data error:", new Error(`AI gateway error: ${String(status)} — ${text}`)],
    ]);
  }
});

Deno.test("generate-sample-data: a gateway answer that isn't JSON is 500 with the parse error", async () => {
  let parseError = "";
  try {
    JSON.parse("<html>");
  } catch (error) {
    parseError = error instanceof Error ? error.message : "";
  }
  const { response } = await fn.call(sampleRequest({ type: "avatar" }), routes({ ai: () => new Response("<html>") }));
  assertEquals(response.status, 500);
  assertEquals(await response.json(), { error: parseError });
});
