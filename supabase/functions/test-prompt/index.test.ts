// Pins what test-prompt does today: only a Bearer token whose claims the auth
// server accepts gets in, and only an admin's profile, read with the service
// role, gets past 403; the body's user_prompt is required; both prompts have
// their {{variables}} filled in and go to the AI gateway as one system and one
// user message, with the body's model or the default; the gateway's first
// choice comes back as `output`, and a gateway error comes back as 500 with its
// status and text. The auth server, the database and the AI gateway are faked
// at fetch, behind the real Supabase client.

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

const fn = await loadFunction("test-prompt", ENV);

function base64url(value: unknown): string {
  return btoa(JSON.stringify(value)).replace(/=+$/, "").replace(/\+/g, "-").replace(/\//g, "_");
}

/** An HS256 access token, so getClaims asks the auth server instead of checking a signature. */
function accessToken(claims: Record<string, unknown>): string {
  return `${base64url({ alg: "HS256", typ: "JWT" })}.${base64url(claims)}.ZmFrZS1zaWduYXR1cmU`;
}

const TOKEN = accessToken({ sub: USER_ID, role: "authenticated", aud: "authenticated", exp: 4102444800 });

function promptRequest(body: unknown, authorization: string | null = `Bearer ${TOKEN}`) {
  const headers = new Headers({ "Content-Type": "application/json" });
  if (authorization !== null) headers.set("Authorization", authorization);
  return new Request(`${URL_BASE}/functions/v1/test-prompt`, {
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
      usage: { prompt_tokens: 120, completion_tokens: 60, total_tokens: 180 },
    });
}

interface World {
  /** The caller's profiles row, or null when there is none. */
  profile?: Record<string, unknown> | null;
  /** The gateway's answer. */
  ai?: () => Response;
}

function routes(world: World = {}): Route[] {
  const profile = world.profile === undefined ? { role: "admin" } : world.profile;
  return [
    signedIn,
    { method: "GET", url: `${URL_BASE}/rest/v1/profiles`, respond: () => Response.json(profile ? [profile] : []) },
    { method: "POST", url: AI_URL, respond: world.ai ?? completion("Here is a sharper headline.") },
  ];
}

function summary(requests: RecordedRequest[]) {
  return requests.map((r) => `${r.method} ${decodeURIComponent(r.url)}`);
}

function bodyOf(request: RecordedRequest | undefined): unknown {
  return request?.body ? JSON.parse(request.body) : undefined;
}

const AUTH = `GET ${URL_BASE}/auth/v1/user`;
const PROFILE = `GET ${URL_BASE}/rest/v1/profiles?select=role&id=eq.${USER_ID}`;
const AI = `POST ${AI_URL}`;

Deno.test("test-prompt: a preflight gets the CORS headers and calls nothing", async () => {
  const { response, requests } = await fn.call(new Request(`${URL_BASE}/functions/v1/test-prompt`, { method: "OPTIONS" }));
  assertEquals(response.status, 200);
  assertEquals(await response.text(), "");
  assertEquals(response.headers.get("Access-Control-Allow-Origin"), "*");
  assertEquals(requests, []);
});

Deno.test("test-prompt: without a Bearer token it is 401 and calls nothing", async () => {
  for (const authorization of [null, "Basic abc", TOKEN]) {
    const { response, requests } = await fn.call(promptRequest({ user_prompt: "Hi" }, authorization), routes());
    assertEquals(response.status, 401, String(authorization));
    assertEquals(await response.json(), { error: "Unauthorized" });
    assertEquals(requests, []);
  }
});

Deno.test("test-prompt: without LOVABLE_API_KEY a Bearer call is 500 before any request", async () => {
  const noKey = await loadFunction("test-prompt", { ...ENV, LOVABLE_API_KEY: "" });
  const { response, requests, logs } = await noKey.call(promptRequest({ user_prompt: "Hi" }), routes());
  assertEquals(response.status, 500);
  assertEquals(await response.json(), { error: "LOVABLE_API_KEY is not configured" });
  assertEquals(requests, []);
  assertEquals(logs.map((line) => [line.level, line.args[0]]), [["error", "test-prompt exception:"]]);
});

Deno.test("test-prompt: a token that isn't a JWT is 401 and one without a sub is 401 after the auth check", async () => {
  const notJwt = await fn.call(promptRequest({ user_prompt: "Hi" }, "Bearer user-jwt"), routes());
  assertEquals(notJwt.response.status, 401);
  assertEquals(await notJwt.response.json(), { error: "Unauthorized" });
  assertEquals(notJwt.requests, []);
  // A token the auth server accepts but whose claims carry no sub still gets 401, after the auth check.
  const noSub = accessToken({ role: "authenticated", exp: 4102444800 });
  const { response, requests } = await fn.call(promptRequest({ user_prompt: "Hi" }, `Bearer ${noSub}`), routes());
  assertEquals(response.status, 401);
  assertEquals(summary(requests), [AUTH]);
  assertEquals(requests[0]?.headers["authorization"], `Bearer ${noSub}`);
});

Deno.test("test-prompt: an expired token is 500 with the client's thrown message, without asking the auth server", async () => {
  // getClaims throws a plain Error for an expired token, not an AuthError, so the function's catch answers it.
  const { response, requests } = await fn.call(promptRequest({ user_prompt: "Hi" }, `Bearer ${accessToken({ sub: USER_ID, exp: 1000 })}`), routes());
  assertEquals(response.status, 500);
  assertEquals(await response.json(), { error: "JWT has expired" });
  assertEquals(requests, []);
});

Deno.test("test-prompt: a token the auth server rejects is 401 after the auth check", async () => {
  const rejected: Route = {
    method: "GET",
    url: `${URL_BASE}/auth/v1/user`,
    respond: () => Response.json({ code: 403, error_code: "bad_jwt", msg: "invalid JWT" }, { status: 403 }),
  };
  const { response, requests } = await fn.call(promptRequest({ user_prompt: "Hi" }), [rejected]);
  assertEquals(response.status, 401);
  assertEquals(await response.json(), { error: "Unauthorized" });
  assertEquals(summary(requests), [AUTH]);
  assertEquals(requests[0]?.headers["authorization"], `Bearer ${TOKEN}`);
});

Deno.test("test-prompt: a caller whose profile isn't admin, or who has none, is 403 after the service-role profile read", async () => {
  for (const profile of [{ role: "user" }, { role: null }, null]) {
    const { response, requests } = await fn.call(promptRequest({ user_prompt: "Hi" }), routes({ profile }));
    assertEquals(response.status, 403, JSON.stringify(profile));
    assertEquals(await response.json(), { error: "Forbidden — admin only" });
    assertEquals(summary(requests), [AUTH, PROFILE]);
    assertEquals(requests[1]?.headers["authorization"], "Bearer service-role-key");
  }
});

Deno.test("test-prompt: a missing or blank user_prompt is 400 after the admin check", async () => {
  for (const body of [{}, { user_prompt: "   " }, { system_prompt: "You are helpful." }]) {
    const { response, requests } = await fn.call(promptRequest(body), routes());
    assertEquals(response.status, 400, JSON.stringify(body));
    assertEquals(await response.json(), { error: "user_prompt is required" });
    assertEquals(summary(requests), [AUTH, PROFILE]);
  }
});

Deno.test("test-prompt: a body that isn't JSON, is null, or has a user_prompt that isn't a string answers 500 with the thrown message", async () => {
  const cases: [string, string][] = [
    ["not json", `Unexpected token 'o', "not json" is not valid JSON`],
    ["null", "Cannot read properties of null (reading 'system_prompt')"],
    [JSON.stringify({ user_prompt: 5 }), "userPromptTemplate.trim is not a function"],
    [JSON.stringify({ user_prompt: "Hi", system_prompt: 5 }), "systemPrompt.trim is not a function"],
  ];
  for (const [body, error] of cases) {
    const { response, requests } = await fn.call(promptRequest(body), routes());
    assertEquals(response.status, 500, body);
    assertEquals(await response.json(), { error }, body);
    assertEquals(summary(requests), [AUTH, PROFILE], body);
  }
});

Deno.test("test-prompt: both prompts have their variables filled in and go to the gateway with the default model, and the first choice is the output", async () => {
  const { response, requests } = await fn.call(
    promptRequest({
      system_prompt: "You write for {{ brand }}. Audience: {{audience}}.",
      user_prompt: "Rewrite {{headline}} for {{ channels }} in {{missing}} and {{ blank }}, count {{count}}, flag {{flag}}.",
      variables: {
        brand: "Example Bakery",
        audience: { age: "25-40", city: "Springfield" },
        headline: "Fresh bread daily",
        channels: ["Facebook", "Email"],
        blank: null,
        count: 3,
        flag: false,
      },
    }),
    routes(),
  );
  assertEquals(response.status, 200);
  assertEquals(response.headers.get("Content-Type"), "application/json");
  assertEquals(await response.json(), { output: "Here is a sharper headline.", model: "google/gemini-3-flash-preview" });
  assertEquals(summary(requests), [AUTH, PROFILE, AI]);
  assertEquals(requests[2]?.headers["authorization"], "Bearer lovable-key");
  assertEquals(bodyOf(requests[2]), {
    model: "google/gemini-3-flash-preview",
    messages: [
      { role: "system", content: 'You write for Example Bakery. Audience: {"age":"25-40","city":"Springfield"}.' },
      { role: "user", content: 'Rewrite Fresh bread daily for ["Facebook","Email"] in {{missing}} and {{blank}}, count 3, flag false.' },
    ],
    temperature: 0.7,
    max_tokens: 4096,
  });
});

Deno.test("test-prompt: a blank system prompt sends only the user message, and a string model replaces the default", async () => {
  for (const [model, sent] of [["openai/gpt-5-mini", "openai/gpt-5-mini"], [7, "google/gemini-3-flash-preview"], ["", "google/gemini-3-flash-preview"]] as const) {
    const { response, requests } = await fn.call(promptRequest({ system_prompt: "  ", user_prompt: "Hi {{name}}", model }), routes());
    assertEquals(await response.json(), { output: "Here is a sharper headline.", model: sent });
    assertEquals(bodyOf(requests[2]), {
      model: sent,
      messages: [{ role: "user", content: "Hi {{name}}" }],
      temperature: 0.7,
      max_tokens: 4096,
    });
  }
});

Deno.test("test-prompt: an answer with no content gives an empty output", async () => {
  for (const ai of [completion(null), () => Response.json({ choices: [] }), () => Response.json({})]) {
    const { response } = await fn.call(promptRequest({ user_prompt: "Hi" }), routes({ ai }));
    assertEquals(response.status, 200);
    assertEquals(await response.json(), { output: "", model: "google/gemini-3-flash-preview" });
  }
});

Deno.test("test-prompt: a gateway error answers 500 with its status and raw text, and logs them", async () => {
  for (const [status, text] of [[429, '{"error":"Too many requests"}'], [402, "payment required"], [503, "<html>bad gateway</html>"]] as const) {
    const { response, requests, logs } = await fn.call(
      promptRequest({ user_prompt: "Hi" }),
      routes({ ai: () => new Response(text, { status }) }),
    );
    assertEquals(response.status, 500, text);
    assertEquals(await response.json(), { error: `AI gateway error: ${String(status)}`, detail: text });
    assertEquals(summary(requests), [AUTH, PROFILE, AI]);
    assertEquals(logs.map((line) => line.args), [["AI gateway error:", status, text]]);
  }
});
