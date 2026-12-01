// Pins what custom-chat does today: a signed-in caller's message for a
// campaign their own client can read is saved to the given conversation, if
// it is theirs and the campaign's, or to a new one; the conversation's history
// goes to the AI gateway after a system prompt, the stored chat_system one or
// the built-in one, holding the campaign's context: its avatar and product or
// the conversation's accessible overrides, brand kit, uploaded files and
// People Profile voice; and the answer is streamed back as server-sent events
// while it is read as a custom asset, saved to custom_assets with an assistant
// message, and given an image job when an item has an image prompt. Every way
// the answer can fail is logged, streamed as a failed event and marked on the
// assistant message. The auth server, the database and the AI gateway are
// faked at fetch, behind the real Supabase client.

import { assertEquals } from "https://deno.land/std@0.224.0/assert/mod.ts";
import { loadFunction, type RecordedRequest, type Route } from "../_shared/testing/functionHarness.ts";
import { buildContextFromVars, buildPromptVars } from "../_shared/utils.ts";
import { PEOPLE_PROFILE_BLOCK_MESSAGE } from "../_shared/peopleProfileContext.ts";

const URL_BASE = "https://project.example";
const R = `${URL_BASE}/rest/v1`;
const AI_URL = "https://ai.gateway.lovable.dev/v1/chat/completions";
const ENV = {
  SUPABASE_URL: URL_BASE,
  SUPABASE_ANON_KEY: "anon-key",
  SUPABASE_SERVICE_ROLE_KEY: "service-role-key",
  LOVABLE_API_KEY: "lovable-key",
};
const USER_ID = "a2b3c4d5-e6f7-4809-91a2-b3c4d5e6f7a8";
const CAMPAIGN_ID = "b3c4d5e6-f708-491a-a2b3-c4d5e6f7a8b9";
const CONVERSATION_ID = "c4d5e6f7-0819-4a2b-b3c4-d5e6f7a8b9ca";
const AVATAR_ID = "d5e6f708-192a-4b3c-84d5-e6f7a8b9cadb";
const PRODUCT_ID = "e6f70819-2a3b-4c4d-95e6-f7a8b9cadbec";
const BRAND_KIT_ID = "f708192a-3b4c-4d5e-a6f7-a8b9cadbecfd";
const MESSAGE_ID = "08192a3b-4c5d-4e6f-b7a8-b9cadbecfd0e";
const ASSET_ID = "192a3b4c-5d6e-4f70-88b9-cadbecfd0e1f";
const JOB_ID = "2a3b4c5d-6e7f-4081-99ca-dbecfd0e1f20";
const OTHER_AVATAR_ID = "3b4c5d6e-7f80-4192-aadb-ecfd0e1f2031";
const OTHER_PRODUCT_ID = "4c5d6e7f-8091-42a3-bbec-fd0e1f203142";
const VERSION_ID = "7c516a8f-9e1d-4bcc-93f4-5162738495a6";
const PROFILE_ID = "8d627b90-af2e-4cdd-a405-62738495a6b7";
const TEAM_ID = "9e738ca1-b03f-4dee-b516-738495a6b7c8";
const CONNECTION_ID = "af849db2-c14f-4eff-8627-8495a6b7c8d9";

const fn = await loadFunction("custom-chat", ENV);

type Row = Record<string, unknown>;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

function chatRequest(body: unknown, authorization: string | null = "Bearer user-jwt") {
  const headers = new Headers({ "Content-Type": "application/json" });
  if (authorization !== null) headers.set("Authorization", authorization);
  return new Request(`${URL_BASE}/functions/v1/custom-chat`, {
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
function completion(content: unknown) {
  return () =>
    Response.json({
      id: "chatcmpl-faked",
      object: "chat.completion",
      created: 1764324000,
      model: "google/gemini-2.5-flash",
      choices: [{ index: 0, message: { role: "assistant", content }, finish_reason: "stop" }],
      usage: { prompt_tokens: 1500, completion_tokens: 700, total_tokens: 2200 },
    });
}

/** PostgREST's error body. */
function pgError(status: number, code: string, message: string) {
  return () => Response.json({ code, details: null, hint: null, message }, { status });
}

/**
 * PostgREST's answer with these rows: single() and maybeSingle() on a write
 * ask for one object and get it, or 406 PGRST116 when there isn't exactly one;
 * any other request gets the list.
 */
function rows(list: Row[]) {
  return (request: Request) => {
    if (request.headers.get("Accept") !== "application/vnd.pgrst.object+json") return Response.json(list);
    if (list.length === 1) return Response.json(list[0]);
    return Response.json({
      code: "PGRST116",
      details: `The result contains ${String(list.length)} rows`,
      hint: null,
      message: "JSON object requested, multiple (or no) rows returned",
    }, { status: 406 });
  };
}

const created = () => new Response(null, { status: 201 });
const noContent = () => new Response(null, { status: 204 });

function rest(method: string, table: string, respond: Route["respond"]): Route {
  return { method, url: `${R}/${table}`, respond };
}

const AVATAR = { id: AVATAR_ID, name: "Busy parent", industry: "Food", pain_points: ["No time for breakfast"] };
const PRODUCT = { id: PRODUCT_ID, name: "Example Bakery", category: "pastries", pricing: "$12 a box" };

function campaignRow(overrides: Row = {}): Row {
  return {
    id: CAMPAIGN_ID,
    user_id: USER_ID,
    name: "Spring launch",
    objective: "Sell the spring box",
    channel_mix: ["Facebook", "Email"],
    notes: null,
    avatar_id: AVATAR_ID,
    product_id: PRODUCT_ID,
    brand_kit_id: null,
    included_team_file_ids: [],
    people_profile_version_id: null,
    people_profile_access_status: null,
    avatars: AVATAR,
    products: PRODUCT,
    ...overrides,
  };
}

const HISTORY = [
  { role: "user", content: "We need a flyer." },
  { role: "assistant", content: "[asset]" },
  { role: "user", content: "Make a spring flyer." },
];

const ASSET = {
  custom_type_label: "Flyer",
  title: "Spring flyer",
  summary: "A one-page flyer for the spring box.",
  intent_keywords: ["flyer", "spring"],
  items: [
    { index: 1, kind: "text", text_content: "Fresh bread, every morning.", image: null },
    { index: 2, kind: "image", text_content: null, image: { prompt: "A loaf of sourdough on a sunny table" } },
  ],
};
const TEXT_ASSET = { ...ASSET, items: [ASSET.items[0]] };

interface World {
  /** The caller's own read of the campaign: its rows. */
  campaignAccess?: Row[];
  /** The service read of the campaign with its avatar and product. */
  campaign?: Row;
  /** The conversation read by id. */
  conversation?: Row[];
  /** The new conversation insert's answer. */
  conversationInsert?: () => Response;
  /** The conversation's context_config. */
  contextConfig?: Row | null;
  /** The rows the caller's own client finds for an avatar or product override. */
  avatars?: Row[];
  products?: Row[];
  /** The stored chat_system prompt row, if any. */
  prompt?: Row;
  /** The gateway's answer. */
  ai?: () => Response;
  /** The custom asset insert's answer. */
  assetInsert?: () => Response;
  /** The People Profile tables, present when given. */
  profile?: { connectionStatus?: string };
}

/** The auth server, database and AI gateway as they answer the function. */
function routes(world: World = {}): Route[] {
  const campaign = world.campaign ?? campaignRow();
  const profile = world.profile;
  return [
    signedIn,
    rest("GET", "campaigns", (request) => {
      const select = new URL(request.url).searchParams.get("select");
      return select === "id" ? rows(world.campaignAccess ?? [{ id: CAMPAIGN_ID }])(request) : rows([campaign])(request);
    }),
    rest("GET", "chat_conversations", (request) => {
      const select = new URL(request.url).searchParams.get("select");
      if (select === "context_config") {
        return rows([{ context_config: world.contextConfig === undefined ? null : world.contextConfig }])(request);
      }
      return rows(world.conversation ?? [{ id: CONVERSATION_ID, user_id: USER_ID, campaign_id: CAMPAIGN_ID }])(request);
    }),
    rest("POST", "chat_conversations", world.conversationInsert ?? rows([{ id: CONVERSATION_ID }])),
    rest("POST", "chat_messages", (request) =>
      new URL(request.url).searchParams.get("select") === "id" ? rows([{ id: MESSAGE_ID }])(request) : created()),
    rest("PATCH", "chat_messages", noContent),
    rest("GET", "chat_messages", rows(HISTORY)),
    rest("GET", "avatars", rows(world.avatars ?? [])),
    rest("GET", "products", rows(world.products ?? [])),
    rest("GET", "brand_kits", rows([{ id: BRAND_KIT_ID, name: "Example Brand", banned_words: ["cheap"] }])),
    rest("GET", "avatar_files", rows([])),
    rest("GET", "product_files", rows([])),
    rest("GET", "ai_prompts", rows(world.prompt ? [world.prompt] : [])),
    { method: "POST", url: AI_URL, respond: world.ai ?? completion(JSON.stringify(ASSET)) },
    rest("POST", "custom_assets", world.assetInsert ?? rows([{ id: ASSET_ID, custom_type_label: "Flyer" }])),
    rest("POST", "automation_jobs", rows([{ id: JOB_ID }])),
    rest("POST", "generation_logs", created),
    rest("PATCH", "campaigns", noContent),
    ...(profile
      ? [
        rest("GET", "people_profile_versions", rows([{ id: VERSION_ID, version: 4, people_profile_id: PROFILE_ID }])),
        rest("GET", "people_profiles", rows([{
          id: PROFILE_ID,
          team_id: TEAM_ID,
          display_name: "Example Baker",
          availability: "active",
          connection_id: CONNECTION_ID,
        }])),
        rest("GET", "teams", rows([{ id: TEAM_ID }])),
        rest("GET", "team_members", rows([])),
        rest("GET", "people_profile_connections", rows([{ id: CONNECTION_ID, status: profile.connectionStatus ?? "active" }])),
        rest("GET", "people_profile_files", rows([
          { filename: "00-start-here.md", content: "Speak plainly about food." },
          { filename: "02-writing-style.md", content: "Short sentences. Warm." },
        ])),
      ]
      : []),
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

/** The streamed events, each `data:` line read as JSON. */
async function events(response: Response): Promise<unknown[]> {
  const text = await response.text();
  return text.split("\n\n").filter((frame) => frame.startsWith("data: ")).map((frame): unknown => JSON.parse(frame.slice(6)));
}

/** The gateway call's messages. */
function aiMessages(requests: RecordedRequest[]): unknown[] {
  const body = bodyOf(find(requests, "POST", AI_URL)[0]);
  return isRecord(body) && Array.isArray(body["messages"]) ? body["messages"] : [];
}

function systemPrompt(requests: RecordedRequest[]): string {
  const [system] = aiMessages(requests);
  return isRecord(system) && typeof system["content"] === "string" ? system["content"] : "";
}

function contextFor(campaign: Row = campaignRow(), avatar: unknown = AVATAR, product: unknown = PRODUCT, brandKit: Row | null = null) {
  return buildContextFromVars(buildPromptVars(campaign, avatar, product, ["Facebook", "Email"], brandKit));
}

function builtInPrompt(context: string) {
  return `You are a structured-output engine that produces marketing deliverables for an existing campaign as JSON.

CAMPAIGN CONTEXT:
${context}

Your entire output is a single JSON object — no prose, no code fences.`;
}

const AUTH = `GET ${URL_BASE}/auth/v1/user`;
const ACCESS = `GET ${R}/campaigns?select=id&id=eq.${CAMPAIGN_ID}`;
const CONVERSATION_READ = `GET ${R}/chat_conversations?select=id,user_id,campaign_id&id=eq.${CONVERSATION_ID}`;
const CONVERSATION_INSERT = `POST ${R}/chat_conversations?select=id`;
const USER_MESSAGE = `POST ${R}/chat_messages`;
const HISTORY_READ = `GET ${R}/chat_messages?select=role,content&conversation_id=eq.${CONVERSATION_ID}&order=created_at.asc`;
const CAMPAIGN_READ = `GET ${R}/campaigns?select=*,avatars(*),products(*)&id=eq.${CAMPAIGN_ID}`;
const CONTEXT_READ = `GET ${R}/chat_conversations?select=context_config&id=eq.${CONVERSATION_ID}`;
const AVATAR_FILES =
  `GET ${R}/avatar_files?select=file_name,mime_type,size_bytes,extracted_text,extraction_status&avatar_id=eq.${AVATAR_ID}&extraction_status=in.(complete,unsupported)&order=created_at.desc&limit=10`;
const PRODUCT_FILES =
  `GET ${R}/product_files?select=file_name,mime_type,size_bytes,extracted_text,extraction_status&product_id=eq.${PRODUCT_ID}&extraction_status=in.(complete,unsupported)&order=created_at.desc&limit=10`;
const PROMPT_READ = `GET ${R}/ai_prompts?select=system_prompt,user_prompt&prompt_key=eq.chat_system&is_active=eq.true`;
const AI = `POST ${AI_URL}`;
const ASSISTANT_MESSAGE = `POST ${R}/chat_messages?select=id`;
const ASSET_INSERT = `POST ${R}/custom_assets?select=id,custom_type_label`;
const JOB_INSERT = `POST ${R}/automation_jobs?select=id`;
const LOG = `POST ${R}/generation_logs`;
const MARK = `PATCH ${R}/chat_messages?id=eq.${MESSAGE_ID}`;

/** The requests every call that reaches the gateway makes first, with a new conversation. */
const SETUP = [
  AUTH,
  ACCESS,
  CONVERSATION_INSERT,
  USER_MESSAGE,
  HISTORY_READ,
  CAMPAIGN_READ,
  CONTEXT_READ,
  AVATAR_FILES,
  PRODUCT_FILES,
  PROMPT_READ,
  AI,
];

const BODY = { message: "Make a spring flyer.", campaign_id: CAMPAIGN_ID };
const GENERATING = { status: "generating" };

Deno.test("custom-chat: a preflight gets the CORS headers and calls nothing", async () => {
  const { response, requests } = await fn.call(new Request(`${URL_BASE}/functions/v1/custom-chat`, { method: "OPTIONS" }));
  assertEquals(response.status, 200);
  assertEquals(await response.text(), "");
  assertEquals(response.headers.get("Access-Control-Allow-Origin"), "*");
  assertEquals(requests, []);
});

Deno.test("custom-chat: any Authorization, or none, goes to the auth server, and a rejected one is 401", async () => {
  const rejected: Route = {
    method: "GET",
    url: `${URL_BASE}/auth/v1/user`,
    respond: () => Response.json({ code: 403, error_code: "bad_jwt", msg: "invalid JWT" }, { status: 403 }),
  };
  for (const authorization of ["Bearer user-jwt", "Basic abc"]) {
    const { response, requests } = await fn.call(chatRequest(BODY, authorization), [rejected]);
    assertEquals(response.status, 401, authorization);
    assertEquals(await response.json(), { error: "Unauthorized" });
    assertEquals(summary(requests), [AUTH]);
    assertEquals(requests[0]?.headers["authorization"], authorization);
  }
  // Without a header the client sends an empty one, so the auth server still decides.
  const { response, requests } = await fn.call(chatRequest(BODY, null), [rejected]);
  assertEquals(response.status, 401);
  assertEquals(summary(requests), [AUTH]);
  assertEquals(requests[0]?.headers["authorization"], "");
});

Deno.test("custom-chat: a missing message or campaign_id is 400 after the auth check", async () => {
  for (const body of [{}, { message: "Hi" }, { campaign_id: CAMPAIGN_ID }, { message: "", campaign_id: CAMPAIGN_ID }]) {
    const { response, requests } = await fn.call(chatRequest(body), routes());
    assertEquals(response.status, 400, JSON.stringify(body));
    assertEquals(await response.json(), { error: "message and campaign_id are required" });
    assertEquals(summary(requests), [AUTH]);
  }
});

Deno.test("custom-chat: a body that isn't JSON or is null answers 500 with the thrown message", async () => {
  const cases: [string, string][] = [
    ["not json", `Unexpected token 'o', "not json" is not valid JSON`],
    ["null", "Cannot destructure property 'conversation_id' of '(intermediate value)' as it is null."],
  ];
  for (const [body, error] of cases) {
    const { response, requests, logs } = await fn.call(chatRequest(body), routes());
    assertEquals(response.status, 500, body);
    assertEquals(await response.json(), { error });
    assertEquals(summary(requests), [AUTH]);
    assertEquals(logs.map((line) => line.args[0]), ["custom-chat error:"]);
  }
});

Deno.test("custom-chat: a campaign the caller's client can't read, or whose read fails, is 403", async () => {
  for (const world of [{ campaignAccess: [] }, { campaignAccess: [{ id: CAMPAIGN_ID }, { id: CAMPAIGN_ID }] }]) {
    const { response, requests } = await fn.call(chatRequest(BODY), routes(world));
    assertEquals(response.status, 403);
    assertEquals(await response.json(), { error: "Forbidden: campaign not accessible" });
    assertEquals(summary(requests), [AUTH, ACCESS]);
    assertEquals(requests[1]?.headers["authorization"], "Bearer user-jwt");
  }
});

Deno.test("custom-chat: a conversation that is missing, another user's or another campaign's is 403", async () => {
  const conversations = [
    [],
    [{ id: CONVERSATION_ID, user_id: "someone-else", campaign_id: CAMPAIGN_ID }],
    [{ id: CONVERSATION_ID, user_id: USER_ID, campaign_id: "another-campaign" }],
  ];
  for (const conversation of conversations) {
    const { response, requests } = await fn.call(chatRequest({ ...BODY, conversation_id: CONVERSATION_ID }), routes({ conversation }));
    assertEquals(response.status, 403, JSON.stringify(conversation));
    assertEquals(await response.json(), { error: "Forbidden: conversation not accessible" });
    assertEquals(summary(requests), [AUTH, ACCESS, CONVERSATION_READ]);
    assertEquals(requests[2]?.headers["authorization"], "Bearer service-role-key");
  }
});

Deno.test("custom-chat: a failed new-conversation insert answers 500 with Unknown error", async () => {
  const { response, requests } = await fn.call(
    chatRequest(BODY),
    routes({ conversationInsert: pgError(400, "23502", 'null value in column "title"') }),
  );
  assertEquals(response.status, 500);
  // PostgREST's error is a plain object, not an Error.
  assertEquals(await response.json(), { error: "Unknown error" });
  assertEquals(summary(requests), [AUTH, ACCESS, CONVERSATION_INSERT]);
});

Deno.test("custom-chat: a valid asset is saved with its assistant message and an image job, and streamed as created", async () => {
  const { response, requests } = await fn.call(chatRequest(BODY), routes());
  assertEquals(response.status, 200);
  assertEquals(response.headers.get("Content-Type"), "text/event-stream");
  assertEquals(response.headers.get("X-Conversation-Id"), CONVERSATION_ID);
  assertEquals(response.headers.get("Access-Control-Allow-Origin"), "*");
  assertEquals(await events(response), [
    GENERATING,
    { custom_asset_created: { id: ASSET_ID, label: "Flyer", chat_message_id: MESSAGE_ID } },
  ]);
  assertEquals(summary(requests), [...SETUP, ASSISTANT_MESSAGE, ASSET_INSERT, JOB_INSERT]);
  for (const request of requests.slice(2)) {
    if (request.url !== AI_URL) assertEquals(request.headers["authorization"], "Bearer service-role-key", request.url);
  }

  assertEquals(bodyOf(requests[2]), { user_id: USER_ID, campaign_id: CAMPAIGN_ID, title: "Make a spring flyer." });
  assertEquals(bodyOf(requests[3]), { conversation_id: CONVERSATION_ID, role: "user", content: "Make a spring flyer." });

  const ai = find(requests, "POST", AI_URL)[0];
  assertEquals(ai?.headers["authorization"], "Bearer lovable-key");
  assertEquals(bodyOf(ai), {
    model: "google/gemini-2.5-flash",
    messages: [{ role: "system", content: builtInPrompt(contextFor()) }, ...HISTORY],
  });

  assertEquals(bodyOf(find(requests, "POST", ASSISTANT_MESSAGE.slice(5))[0]), {
    conversation_id: CONVERSATION_ID,
    role: "assistant",
    content: "[asset]",
  });
  assertEquals(bodyOf(find(requests, "POST", `${R}/custom_assets`)[0]), {
    user_id: USER_ID,
    campaign_id: CAMPAIGN_ID,
    conversation_id: CONVERSATION_ID,
    chat_message_id: MESSAGE_ID,
    title: "Spring flyer",
    custom_type_label: "Flyer",
    content: "",
    structured_content: ASSET,
    source: "chat_auto",
    images_status: "queued",
  });
  assertEquals(bodyOf(find(requests, "POST", `${R}/automation_jobs`)[0]), {
    user_id: USER_ID,
    campaign_id: CAMPAIGN_ID,
    job_type: "custom_asset_image",
    idempotency_key: `custom_asset_image:${ASSET_ID}`,
    status: "queued",
    payload: { custom_asset_id: ASSET_ID },
  });
});

Deno.test("custom-chat: the new conversation's title is the message's first 80 characters", async () => {
  const message = "x".repeat(100);
  const { requests } = await fn.call(chatRequest({ ...BODY, message }), routes());
  const insert = bodyOf(requests[2]);
  assertEquals(isRecord(insert) ? insert["title"] : insert, "x".repeat(80));
});

Deno.test("custom-chat: an asset with no image prompt is saved with no images and no job", async () => {
  const blankPrompt = { ...ASSET, items: [ASSET.items[0], { index: 2, kind: "image", text_content: null, image: { prompt: "   " } }] };
  for (const asset of [TEXT_ASSET, blankPrompt]) {
    const { response, requests } = await fn.call(chatRequest(BODY), routes({ ai: completion(JSON.stringify(asset)) }));
    assertEquals((await events(response)).at(-1), { custom_asset_created: { id: ASSET_ID, label: "Flyer", chat_message_id: MESSAGE_ID } });
    assertEquals(summary(requests), [...SETUP, ASSISTANT_MESSAGE, ASSET_INSERT]);
    const insert = bodyOf(find(requests, "POST", `${R}/custom_assets`)[0]);
    assertEquals(isRecord(insert) ? insert["images_status"] : insert, "none");
  }
});

Deno.test("custom-chat: an existing conversation of the caller's and campaign's is used, with no new one", async () => {
  const { response, requests } = await fn.call(chatRequest({ ...BODY, conversation_id: CONVERSATION_ID }), routes());
  assertEquals(response.headers.get("X-Conversation-Id"), CONVERSATION_ID);
  assertEquals(summary(requests).slice(0, 4), [AUTH, ACCESS, CONVERSATION_READ, USER_MESSAGE]);
});

Deno.test("custom-chat: an answer in a code fence, or wrapped in prose, is still read", async () => {
  const json = JSON.stringify(TEXT_ASSET);
  for (const content of ["```json\n" + json + "\n```", "```\n" + json + "\n```", `Here you go: ${json} Enjoy!`, `${String.fromCharCode(0xfeff)}  ${json}  `]) {
    const { response } = await fn.call(chatRequest(BODY), routes({ ai: completion(content) }));
    assertEquals((await events(response)).at(-1), { custom_asset_created: { id: ASSET_ID, label: "Flyer", chat_message_id: MESSAGE_ID } }, content);
  }
});

Deno.test("custom-chat: an empty answer is logged, streamed as failed and saved as a failed assistant message", async () => {
  for (const ai of [completion(""), completion(null), () => Response.json({ choices: [] })]) {
    const { response, requests } = await fn.call(chatRequest(BODY), routes({ ai }));
    assertEquals(await events(response), [
      GENERATING,
      { status: "failed", reason: "empty_response", message: "I couldn't generate that asset. Please try rephrasing." },
    ]);
    assertEquals(summary(requests), [...SETUP, LOG, USER_MESSAGE]);
    assertEquals(bodyOf(find(requests, "POST", LOG.slice(5))[0]), {
      user_id: USER_ID,
      campaign_id: CAMPAIGN_ID,
      level: "warn",
      event_type: "custom_asset_empty_response",
      message: "AI gateway returned empty content for custom-chat",
      metadata: { model: "google/gemini-2.5-flash", raw: "" },
    });
    assertEquals(bodyOf(requests.at(-1)), {
      conversation_id: CONVERSATION_ID,
      role: "assistant",
      content: "[failed: I couldn't generate that asset. Please try rephrasing.]",
    });
  }
});

Deno.test("custom-chat: an answer with no JSON is logged and marks the assistant message failed", async () => {
  const content = "Sorry, I can't make flyers.";
  const { response, requests } = await fn.call(chatRequest(BODY), routes({ ai: completion(content) }));
  assertEquals(await events(response), [
    GENERATING,
    { status: "failed", reason: "parse_error", message: "I couldn't produce that asset cleanly. Please rephrase." },
  ]);
  assertEquals(summary(requests), [...SETUP, ASSISTANT_MESSAGE, LOG, MARK]);
  assertEquals(bodyOf(find(requests, "POST", LOG.slice(5))[0]), {
    user_id: USER_ID,
    campaign_id: CAMPAIGN_ID,
    level: "warn",
    event_type: "custom_asset_parse_failed",
    message: "Failed to parse JSON from custom-chat response",
    metadata: { preview: content, full_length: content.length, model: "google/gemini-2.5-flash" },
  });
  assertEquals(bodyOf(requests.at(-1)), { content: "[failed: I couldn't generate that asset. Please try rephrasing.]" });
});

Deno.test("custom-chat: JSON that fails the custom_asset schema is logged with its errors and marks the assistant message failed", async () => {
  const invalid = { ...TEXT_ASSET, items: [{ index: 2, kind: "text", text_content: "Hi", image: null }], summary: undefined };
  const { response, requests } = await fn.call(chatRequest(BODY), routes({ ai: completion(JSON.stringify(invalid)) }));
  assertEquals(await events(response), [
    GENERATING,
    { status: "failed", reason: "validation_error", message: "I couldn't generate a valid asset. Please try rephrasing." },
  ]);
  assertEquals(summary(requests), [...SETUP, ASSISTANT_MESSAGE, LOG, MARK]);
  const log = bodyOf(find(requests, "POST", LOG.slice(5))[0]);
  assertEquals(isRecord(log) ? { ...log, metadata: undefined } : log, {
    user_id: USER_ID,
    campaign_id: CAMPAIGN_ID,
    level: "warn",
    event_type: "custom_asset_validation_failed",
    message: "Custom asset JSON failed schema validation",
    metadata: undefined,
  });
  const metadata = isRecord(log) && isRecord(log["metadata"]) ? log["metadata"] : {};
  assertEquals(metadata["errors"], ["Missing required key: summary", "items must be indexed contiguously from 1 (got 2)"]);
  assertEquals(metadata["preview"], JSON.stringify(JSON.parse(JSON.stringify(invalid))).slice(0, 500));
  assertEquals(bodyOf(requests.at(-1)), { content: "[failed: I couldn't generate that asset. Please try rephrasing.]" });
});

Deno.test("custom-chat: a failed custom asset insert is logged and marks the assistant message failed", async () => {
  const { response, requests } = await fn.call(
    chatRequest(BODY),
    routes({ assetInsert: pgError(400, "23514", "custom_assets_images_status_check") }),
  );
  assertEquals(await events(response), [
    GENERATING,
    { status: "failed", reason: "insert_error", message: "I couldn't save that asset. Please try again." },
  ]);
  assertEquals(summary(requests), [...SETUP, ASSISTANT_MESSAGE, ASSET_INSERT, LOG, MARK]);
  assertEquals(bodyOf(find(requests, "POST", LOG.slice(5))[0]), {
    user_id: USER_ID,
    campaign_id: CAMPAIGN_ID,
    level: "error",
    event_type: "custom_asset_insert_failed",
    message: "Failed to insert custom_assets row",
    metadata: { error: "custom_assets_images_status_check" },
  });
  assertEquals(bodyOf(requests.at(-1)), { content: "[failed: I couldn't save that asset. Please try again.]" });
});

Deno.test("custom-chat: a content that isn't a string throws inside the stream, which is streamed as an exception", async () => {
  const { response, requests, logs } = await fn.call(chatRequest(BODY), routes({ ai: completion(42) }));
  assertEquals(await events(response), [
    GENERATING,
    { status: "failed", reason: "exception", message: "I encountered an error. Please try again." },
  ]);
  assertEquals(summary(requests), [...SETUP, ASSISTANT_MESSAGE, MARK]);
  assertEquals(bodyOf(requests.at(-1)), { content: "[failed: I encountered an error. Please try again.]" });
  assertEquals(logs.map((line) => line.args[0]), ["Stream processing error:"]);
});

Deno.test("custom-chat: a stored chat_system prompt gets the context in place of each {{context}}", async () => {
  const { requests } = await fn.call(
    chatRequest(BODY),
    routes({ prompt: { system_prompt: "Stored. {{context}} again {{ context }}", user_prompt: "" } }),
  );
  assertEquals(systemPrompt(requests), `Stored. ${contextFor()} again ${contextFor()}`);

  const blank = await fn.call(chatRequest(BODY), routes({ prompt: { system_prompt: null, user_prompt: "" } }));
  assertEquals(systemPrompt(blank.requests), builtInPrompt(contextFor()));
});

Deno.test("custom-chat: the campaign's brand kit is read with the service role and joins the context", async () => {
  const campaign = campaignRow({ brand_kit_id: BRAND_KIT_ID });
  const { requests } = await fn.call(chatRequest(BODY), routes({ campaign }));
  assertEquals(summary(requests).slice(7, 8), [`GET ${R}/brand_kits?select=id,name,tagline,voice_tone,colors,fonts,banned_words&id=eq.${BRAND_KIT_ID}`]);
  assertEquals(requests[7]?.headers["authorization"], "Bearer service-role-key");
  const brandKit = { id: BRAND_KIT_ID, name: "Example Brand", banned_words: ["cheap"] };
  assertEquals(systemPrompt(requests), builtInPrompt(contextFor(campaign, AVATAR, PRODUCT, brandKit)));
});

Deno.test("custom-chat: the conversation's avatar and product overrides, read by the caller's client, replace the campaign's", async () => {
  const otherAvatar = { id: OTHER_AVATAR_ID, name: "Night-shift nurse", industry: "Health" };
  const otherProduct = { id: OTHER_PRODUCT_ID, name: "Night box", category: "snacks" };
  const { requests } = await fn.call(
    chatRequest(BODY),
    routes({
      contextConfig: { avatar_id: OTHER_AVATAR_ID, product_id: OTHER_PRODUCT_ID },
      avatars: [otherAvatar],
      products: [otherProduct],
    }),
  );
  assertEquals(summary(requests).slice(7, 11), [
    `GET ${R}/avatars?select=*&id=eq.${OTHER_AVATAR_ID}`,
    `GET ${R}/products?select=*&id=eq.${OTHER_PRODUCT_ID}`,
    AVATAR_FILES.replace(AVATAR_ID, OTHER_AVATAR_ID),
    PRODUCT_FILES.replace(PRODUCT_ID, OTHER_PRODUCT_ID),
  ]);
  assertEquals(requests[7]?.headers["authorization"], "Bearer user-jwt");
  assertEquals(requests[8]?.headers["authorization"], "Bearer user-jwt");
  assertEquals(systemPrompt(requests), builtInPrompt(contextFor(campaignRow(), otherAvatar, otherProduct)));

  // An override equal to the campaign's own is not read again.
  const same = await fn.call(chatRequest(BODY), routes({ contextConfig: { avatar_id: AVATAR_ID, product_id: PRODUCT_ID } }));
  assertEquals(summary(same.requests), [...SETUP, ASSISTANT_MESSAGE, ASSET_INSERT, JOB_INSERT]);
});

Deno.test("custom-chat: an avatar or product override the caller can't read is 403, after their message is saved", async () => {
  const cases: [Row, string, string][] = [
    [{ avatar_id: OTHER_AVATAR_ID }, "Forbidden: avatar override not accessible", `GET ${R}/avatars?select=*&id=eq.${OTHER_AVATAR_ID}`],
    [{ product_id: OTHER_PRODUCT_ID }, "Forbidden: product override not accessible", `GET ${R}/products?select=*&id=eq.${OTHER_PRODUCT_ID}`],
  ];
  for (const [contextConfig, error, read] of cases) {
    const { response, requests } = await fn.call(chatRequest(BODY), routes({ contextConfig }));
    assertEquals(response.status, 403, error);
    assertEquals(await response.json(), { error });
    assertEquals(summary(requests), [...SETUP.slice(0, 7), read]);
  }
});

Deno.test("custom-chat: a campaign whose People Profile was revoked is 409, after the user's message is saved", async () => {
  const campaign = campaignRow({ people_profile_version_id: VERSION_ID, people_profile_access_status: "revoked" });
  const { response, requests } = await fn.call(chatRequest(BODY), routes({ campaign }));
  assertEquals(response.status, 409);
  assertEquals(await response.json(), {
    error: "The People Profile selected for this campaign is no longer available. Reconnect or choose another before generating.",
  });
  assertEquals(summary(requests), SETUP.slice(0, 6));
});

Deno.test("custom-chat: a People Profile found unusable marks the campaign's voice revoked and is 409", async () => {
  const campaign = campaignRow({ people_profile_version_id: VERSION_ID });
  const { response, requests } = await fn.call(chatRequest(BODY), routes({ campaign, profile: { connectionStatus: "revoked" } }));
  assertEquals(response.status, 409);
  assertEquals(await response.json(), { error: PEOPLE_PROFILE_BLOCK_MESSAGE });
  assertEquals(find(requests, "PATCH", `${R}/campaigns`).map(bodyOf), [{ people_profile_access_status: "revoked" }]);
  assertEquals(find(requests, "POST", AI_URL), []);
});

Deno.test("custom-chat: a usable People Profile's Content Voice follows the context, and its stats are logged", async () => {
  const campaign = campaignRow({ people_profile_version_id: VERSION_ID });
  const { requests, logs } = await fn.call(chatRequest(BODY), routes({ campaign, profile: {} }));
  const system = systemPrompt(requests);
  const voiceAt = system.indexOf("\n\n===== PEOPLE PROFILE — CONTENT VOICE (BEGIN) =====");
  assertEquals(system.slice(0, voiceAt), builtInPrompt(contextFor(campaign)).split("\n\nYour entire output")[0]);
  assertEquals(system.includes("<<<PROFILE FILE: 02-writing-style.md — Primary: written communication style>>>\nShort sentences. Warm."), true, system);
  assertEquals(logs.map((line) => line.args), [[
    "custom-chat people profile context",
    JSON.stringify({
      campaign_id: CAMPAIGN_ID,
      people_profile_id: PROFILE_ID,
      people_profile_version_id: VERSION_ID,
      files_included: ["00-start-here.md", "02-writing-style.md"],
      total_chars: "Speak plainly about food.".length + "Short sentences. Warm.".length,
    }),
  ]]);
});

Deno.test("custom-chat: without LOVABLE_API_KEY it is 500 after the context is built, before the gateway", async () => {
  const noKey = await loadFunction("custom-chat", { ...ENV, LOVABLE_API_KEY: "" });
  const { response, requests } = await noKey.call(chatRequest(BODY), routes());
  assertEquals(response.status, 500);
  assertEquals(await response.json(), { error: "LOVABLE_API_KEY is not configured" });
  assertEquals(summary(requests), SETUP.slice(0, -1));
});

Deno.test("custom-chat: a gateway error answers 500 with its status and logs the text", async () => {
  const { response, requests, logs } = await fn.call(chatRequest(BODY), routes({ ai: () => new Response("upstream down", { status: 503 }) }));
  assertEquals(response.status, 500);
  assertEquals(await response.json(), { error: "AI gateway error: 503" });
  assertEquals(summary(requests), SETUP);
  assertEquals(logs.map((line) => line.args), [["AI gateway error:", 503, "upstream down"]]);
});
