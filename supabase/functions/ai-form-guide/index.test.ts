// Pins what ai-form-guide does today: any Authorization header is checked with
// the auth server and a missing or rejected one is 401; the formType must name
// one of its built-in system prompts; the form's non-empty current values are
// appended to that prompt, and the prompt and the caller's messages go to the
// AI gateway; the answer is read as JSON, with or without a code fence, into a
// message and suggestions next to the form's welcome message, and an answer
// that isn't JSON becomes the message itself; a gateway 429 or 402 is passed
// on and any other gateway error is 500. The auth server and the AI gateway
// are faked at fetch, behind the real Supabase client.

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
const USER_ID = "a2b3c4d5-e6f7-4809-91a2-b3c4d5e6f7a8";

const fn = await loadFunction("ai-form-guide", ENV);

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

function guideRequest(body: unknown, authorization: string | null = "Bearer user-jwt") {
  const headers = new Headers({ "Content-Type": "application/json" });
  if (authorization !== null) headers.set("Authorization", authorization);
  return new Request(`${URL_BASE}/functions/v1/ai-form-guide`, {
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
      usage: { prompt_tokens: 900, completion_tokens: 300, total_tokens: 1200 },
    });
}

const SUGGESTIONS = [
  { field: "name", label: "Avatar Name", value: "Pat the Parent" },
  { field: "pain_points", label: "Pain Points", value: ["No time to bake", "Store bread goes stale"] },
];
const ANSWER = { message: "Here's a full avatar based on your description.", suggestions: SUGGESTIONS };

function routes(ai: () => Response = completion(JSON.stringify(ANSWER))): Route[] {
  return [signedIn, { method: "POST", url: AI_URL, respond: ai }];
}

function summary(requests: RecordedRequest[]) {
  return requests.map((r) => `${r.method} ${decodeURIComponent(r.url)}`);
}

function bodyOf(request: RecordedRequest | undefined): unknown {
  return request?.body ? JSON.parse(request.body) : undefined;
}

/** The gateway call's messages. */
function aiMessages(requests: RecordedRequest[]): unknown[] {
  const body = bodyOf(requests.find((r) => r.url === AI_URL));
  return isRecord(body) && Array.isArray(body["messages"]) ? body["messages"] : [];
}

function systemPrompt(requests: RecordedRequest[]): string {
  const [system] = aiMessages(requests);
  return isRecord(system) && typeof system["content"] === "string" ? system["content"] : "";
}

const AUTH = `GET ${URL_BASE}/auth/v1/user`;
const AI = `POST ${AI_URL}`;
const MESSAGES = [{ role: "user", content: "We sell sourdough to busy parents." }];

const WELCOME = {
  avatar:
    "Hi! Tell me about your target customer. What kind of business do you have, and who are you trying to reach? I'll help fill in the avatar fields as we talk.",
  product:
    "Hi! Tell me about your product or offer. What does it do, who is it for, and what makes it special? I'll help fill in the product fields.",
  campaign:
    "Hi! Tell me about your campaign goals. What do you want to achieve, who are you targeting, and what's the context? I'll help fill in the campaign name, objective, and notes.",
};

/** Each built-in prompt's first and last lines, as the function has them. */
const PROMPT_ENDS: Record<"avatar" | "product" | "campaign", [first: string, last: string]> = {
  avatar: [
    "You are an expert marketing strategist helping a user build a detailed target audience avatar inside a web app.",
    "For array fields (pain_points, desires, objections, buying_triggers), value must be a string[]. For object fields (demographics, psychographics, tone_preferences), value must be a Record<string, string>. For string fields, value must be a string. Always include as many fields as you can confidently infer.",
  ],
  product: [
    "You are an expert marketing strategist helping a user document their product or offer inside a web app.",
    "For array fields (key_features, benefits), value must be a string[]. For all other fields, value must be a string. Always include as many fields as you can confidently infer.",
  ],
  campaign: [
    "You are an expert marketing strategist helping a user plan a marketing campaign inside a web app.",
    "All field values must be strings. Always suggest all three fields.",
  ],
};

Deno.test("ai-form-guide: a preflight gets the CORS headers and calls nothing", async () => {
  const { response, requests } = await fn.call(new Request(`${URL_BASE}/functions/v1/ai-form-guide`, { method: "OPTIONS" }));
  assertEquals(response.status, 200);
  assertEquals(await response.text(), "");
  assertEquals(response.headers.get("Access-Control-Allow-Origin"), "*");
  assertEquals(requests, []);
});

Deno.test("ai-form-guide: without an Authorization header it is 401 and calls nothing; any header goes to the auth server, and a rejected one is 401", async () => {
  const missing = await fn.call(guideRequest({ formType: "avatar", messages: MESSAGES }, null), routes());
  assertEquals(missing.response.status, 401);
  assertEquals(await missing.response.json(), { error: "Unauthorized" });
  assertEquals(missing.requests, []);

  const rejected: Route = {
    method: "GET",
    url: `${URL_BASE}/auth/v1/user`,
    respond: () => Response.json({ code: 403, error_code: "bad_jwt", msg: "invalid JWT" }, { status: 403 }),
  };
  for (const authorization of ["Bearer user-jwt", "Basic abc"]) {
    const { response, requests } = await fn.call(guideRequest({ formType: "avatar", messages: MESSAGES }, authorization), [rejected]);
    assertEquals(response.status, 401, authorization);
    assertEquals(await response.json(), { error: "Unauthorized" });
    assertEquals(summary(requests), [AUTH]);
    assertEquals(requests[0]?.headers["authorization"], authorization);
  }
});

Deno.test("ai-form-guide: a missing or unknown formType is 400 after the auth check", async () => {
  for (const formType of [undefined, "", "email", "Avatar"]) {
    const { response, requests } = await fn.call(guideRequest({ formType, messages: MESSAGES }), routes());
    assertEquals(response.status, 400, String(formType));
    assertEquals(await response.json(), { error: "Invalid formType" });
    assertEquals(summary(requests), [AUTH]);
  }
});

Deno.test("ai-form-guide: a formType naming an inherited property passes the check and sends a system message with no content", async () => {
  // SYSTEM_PROMPTS["constructor"] is Object's constructor, a function, so it is truthy; JSON drops it.
  const { response, requests } = await fn.call(guideRequest({ formType: "constructor", messages: MESSAGES }), routes());
  assertEquals(response.status, 200);
  assertEquals(await response.json(), { message: ANSWER.message, suggestions: SUGGESTIONS });
  assertEquals(aiMessages(requests), [{ role: "system" }, ...MESSAGES]);
});

Deno.test("ai-form-guide: a body that isn't JSON, is null, or has no messages answers 500 with the thrown message", async () => {
  const cases: [string, string][] = [
    ["not json", `Unexpected token 'o', "not json" is not valid JSON`],
    ["null", "Cannot destructure property 'formType' of '(intermediate value)' as it is null."],
    [JSON.stringify({ formType: "avatar" }), "messages is not iterable"],
  ];
  for (const [body, error] of cases) {
    const { response, requests, logs } = await fn.call(guideRequest(body), routes());
    assertEquals(response.status, 500, body);
    assertEquals(await response.json(), { error }, body);
    assertEquals(summary(requests), [AUTH], body);
    assertEquals(logs.map((line) => line.args), [["ai-form-guide error:", error]]);
  }
});

Deno.test("ai-form-guide: without LOVABLE_API_KEY it is 500 after the auth and formType checks", async () => {
  const noKey = await loadFunction("ai-form-guide", { ...ENV, LOVABLE_API_KEY: "" });
  const { response, requests } = await noKey.call(guideRequest({ formType: "avatar", messages: MESSAGES }), routes());
  assertEquals(response.status, 500);
  assertEquals(await response.json(), { error: "LOVABLE_API_KEY is not configured" });
  assertEquals(summary(requests), [AUTH]);
});

Deno.test("ai-form-guide: each form's built-in prompt and the caller's messages go to the gateway, and its answer comes back with the welcome message", async () => {
  const conversation = [
    { role: "user", content: "We sell sourdough to busy parents." },
    { role: "assistant", content: "Got it." },
    { role: "user", content: "Make them younger.", extra: "kept" },
  ];
  for (const formType of ["avatar", "product", "campaign"] as const) {
    const { response, requests } = await fn.call(guideRequest({ formType, messages: conversation }), routes());
    assertEquals(response.status, 200, formType);
    assertEquals(response.headers.get("Content-Type"), "application/json");
    assertEquals(response.headers.get("Access-Control-Allow-Origin"), "*");
    assertEquals(await response.json(), { ...ANSWER, welcomeMessage: WELCOME[formType] });
    assertEquals(summary(requests), [AUTH, AI]);
    assertEquals(requests[0]?.headers["authorization"], "Bearer user-jwt");
    const ai = requests[1];
    assertEquals(ai?.headers["authorization"], "Bearer lovable-key");
    const body = bodyOf(ai);
    assertEquals(isRecord(body) ? { ...body, messages: undefined } : body, {
      model: "google/gemini-3-flash-preview",
      messages: undefined,
      temperature: 0.7,
      max_tokens: 2000,
    });
    // The caller's messages are sent as given, extra keys and all.
    assertEquals(aiMessages(requests).slice(1), conversation);
    const system = systemPrompt(requests);
    const [first, last] = PROMPT_ENDS[formType];
    assertEquals(system.startsWith(`${first}\n\n`), true, system);
    assertEquals(system.endsWith(`\n\n${last}`), true, system);
  }
});

Deno.test("ai-form-guide: the form's non-empty current values are appended to the prompt, and none are when all are empty", async () => {
  const currentValues = {
    name: "Pat the Parent",
    industry: "",
    notes: null,
    pain_points: [],
    desires: ["More family time"],
    demographics: {},
    tone_preferences: { Formality: "Casual" },
    rank: 0,
    archived: false,
  };
  const { requests } = await fn.call(guideRequest({ formType: "avatar", messages: MESSAGES, currentValues }), routes());
  const filled = {
    name: "Pat the Parent",
    desires: ["More family time"],
    tone_preferences: { Formality: "Casual" },
    rank: 0,
    archived: false,
  };
  assertEquals(
    systemPrompt(requests).endsWith(
      `${PROMPT_ENDS.avatar[1]}\n\nCurrent form values already filled in (do not re-suggest these unless the user asks to change them):\n${JSON.stringify(filled, null, 2)}`,
    ),
    true,
    systemPrompt(requests),
  );

  for (const empty of [{}, { name: "", pain_points: [], demographics: {}, notes: null }]) {
    const { requests: plain } = await fn.call(guideRequest({ formType: "avatar", messages: MESSAGES, currentValues: empty }), routes());
    assertEquals(systemPrompt(plain).endsWith(`\n\n${PROMPT_ENDS.avatar[1]}`), true, JSON.stringify(empty));
  }
});

Deno.test("ai-form-guide: an answer in a json code fence is read the same", async () => {
  for (const content of ["```json\n" + JSON.stringify(ANSWER) + "\n```", "```JSON " + JSON.stringify(ANSWER) + "```  "]) {
    const { response } = await fn.call(guideRequest({ formType: "avatar", messages: MESSAGES }), routes(completion(content)));
    assertEquals(await response.json(), { ...ANSWER, welcomeMessage: WELCOME.avatar }, content);
  }
});

Deno.test("ai-form-guide: an answer that isn't JSON becomes the message with no suggestions, and an empty one gets the apology", async () => {
  const prose = "Sure! Your avatar is Pat, a busy parent.";
  const { response, logs } = await fn.call(guideRequest({ formType: "product", messages: MESSAGES }), routes(completion(prose)));
  assertEquals(response.status, 200);
  assertEquals(await response.json(), { message: prose, suggestions: [], welcomeMessage: WELCOME.product });
  assertEquals(logs.map((line) => line.args), [["ai-form-guide: AI did not return valid JSON:", prose]]);

  for (const ai of [completion(null), completion(""), () => Response.json({ choices: [] })]) {
    const empty = await fn.call(guideRequest({ formType: "product", messages: MESSAGES }), routes(ai));
    assertEquals(await empty.response.json(), {
      message: "I'm sorry, I had trouble formatting my response. Could you try again?",
      suggestions: [],
      welcomeMessage: WELCOME.product,
    });
  }
});

Deno.test("ai-form-guide: JSON without a message gives an empty one, and suggestions that aren't a list give none", async () => {
  const cases: [unknown, unknown][] = [
    [{ suggestions: SUGGESTIONS }, { message: "", suggestions: SUGGESTIONS }],
    [{ message: "Done.", suggestions: { field: "name" } }, { message: "Done.", suggestions: [] }],
    [[1, 2], { message: "", suggestions: [] }],
    [{ message: 42 }, { message: 42, suggestions: [] }],
  ];
  for (const [answer, expected] of cases) {
    const { response } = await fn.call(guideRequest({ formType: "campaign", messages: MESSAGES }), routes(completion(JSON.stringify(answer))));
    assertEquals(await response.json(), { ...(isRecord(expected) ? expected : {}), welcomeMessage: WELCOME.campaign }, JSON.stringify(answer));
  }
});

Deno.test("ai-form-guide: an answer of JSON null answers 500 with the thrown message", async () => {
  const { response } = await fn.call(guideRequest({ formType: "campaign", messages: MESSAGES }), routes(completion("null")));
  assertEquals(response.status, 500);
  assertEquals(await response.json(), { error: "Cannot read properties of null (reading 'message')" });
});

Deno.test("ai-form-guide: a gateway 429 or 402 is passed on with its own message, and any other error is 500", async () => {
  const cases: [number, number, string][] = [
    [429, 429, "Rate limits exceeded, please try again later."],
    [402, 402, "Payment required, please add credits to your Lovable AI workspace."],
    [500, 500, "AI service error — please try again"],
    [400, 500, "AI service error — please try again"],
  ];
  for (const [upstream, status, error] of cases) {
    const text = `{"error":"upstream ${String(upstream)}"}`;
    const { response, requests, logs } = await fn.call(
      guideRequest({ formType: "avatar", messages: MESSAGES }),
      routes(() => new Response(text, { status: upstream })),
    );
    assertEquals(response.status, status, String(upstream));
    assertEquals(await response.json(), { error });
    assertEquals(summary(requests), [AUTH, AI]);
    assertEquals(logs[0]?.args, ["ai-form-guide: AI API error:", text]);
  }
});
