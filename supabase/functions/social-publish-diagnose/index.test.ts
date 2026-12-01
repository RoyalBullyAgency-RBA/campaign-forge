// Pins what social-publish-diagnose does today: it needs a signed-in user
// whose profile role is admin; for a target it answers the target's state,
// post, account, newest prepared media and last three attempts; for a
// connection it answers the connection and its accounts; and it never answers
// a token or credential. Auth and the database are faked at fetch, behind the
// real Supabase client.

import { assert, assertEquals } from "https://deno.land/std@0.224.0/assert/mod.ts";
import { loadFunction, type RecordedRequest, type Route } from "../_shared/testing/functionHarness.ts";

const URL_BASE = "https://project.example";
const ENV = {
  SUPABASE_URL: URL_BASE,
  SUPABASE_ANON_KEY: "anon-key",
  SUPABASE_SERVICE_ROLE_KEY: "service-role-key",
};
const USER_ID = "af6e5173-8092-43b4-bfc0-5b6c7d8e9fa0";
const TARGET_ID = "5a1f0c2e-3b4d-4e6f-8a9b-0c1d2e3f4a5b";
const POST_ID = "6b2a1d3f-4c5e-4f70-9b8c-1d2e3f4a5b6c";
const ACCOUNT_ID = "7c3b2e40-5d6f-4081-8c9d-2e3f4a5b6c7d";
const CONNECTION_ID = "9e5d4062-7f81-42a3-aebf-4a5b6c7d8e9f";

const fn = await loadFunction("social-publish-diagnose", ENV);

type Row = Record<string, unknown>;

function diagnoseRequest(body?: unknown, authorization = "Bearer admin-jwt") {
  return new Request(`${URL_BASE}/functions/v1/social-publish-diagnose`, {
    method: "POST",
    headers: { Authorization: authorization, "Content-Type": "application/json" },
    body: body === undefined ? undefined : JSON.stringify(body),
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
      email: "admin@example.test",
      app_metadata: { provider: "email", providers: ["email"] },
      user_metadata: {},
      identities: [],
      created_at: "2026-01-01T00:00:00Z",
      updated_at: "2026-01-01T00:00:00Z",
      is_anonymous: false,
    }),
};

function rest(table: string, respond: Route["respond"]): Route {
  return { method: "GET", url: `${URL_BASE}/rest/v1/${table}`, respond };
}

const profile = (role: string | null): Route => rest("profiles", () => Response.json(role === null ? [] : [{ role }]));

const target: Row = {
  id: TARGET_ID,
  social_post_id: POST_ID,
  meta_account_id: ACCOUNT_ID,
  platform: "instagram",
  caption_override: "secret caption",
  status: "retry_wait",
  idempotency_key: "idem-key",
  attempt_count: 2,
  max_attempts: 5,
  next_attempt_at: "2026-11-28T10:05:00Z",
  locked_at: null,
  locked_by: null,
  instagram_container_id: "17900000000000001",
  external_post_id: null,
  external_permalink: null,
  meta_error_code: null,
  meta_error_subcode: null,
  last_error: "Meta server error. Will retry.",
  published_at: null,
  created_at: "2026-11-27T10:00:00Z",
  updated_at: "2026-11-28T10:00:01Z",
};
const post = { id: POST_ID, campaign_id: "c18f7395-a2b4-45d6-91e2-7d8e9fa0b1c2", status: "publishing", ai_generated: true };
const account = {
  id: ACCOUNT_ID,
  platform: "instagram",
  account_name: "examplebakery",
  can_publish: true,
  is_selected: true,
  status: "active",
  tasks: [],
};
const prepared = {
  bucket: "social-publishing-media",
  path: `posts/${POST_ID}/abc.jpg`,
  mime_type: "image/jpeg",
  width: 1024,
  height: 1024,
  byte_size: 51234,
  prepared_at: "2026-11-28T10:00:02Z",
  retention_until: "2026-12-28T10:00:02Z",
};
const attempts = [
  {
    attempt_number: 2,
    http_status: 500,
    meta_error_code: 2,
    meta_error_subcode: null,
    outcome: "retry",
    message: "Meta server error. Will retry.",
    metadata: { category: "server_error", transient: true },
    completed_at: "2026-11-28T10:00:05Z",
  },
];

const targetRoutes: Route[] = [
  rest("social_post_targets", () => Response.json([target])),
  rest("social_posts", () => Response.json([post])),
  rest("meta_accounts", () => Response.json([account])),
  rest("social_post_prepared_media", () => Response.json([prepared])),
  rest("social_publish_attempts", () => Response.json(attempts)),
];

function summary(requests: RecordedRequest[]) {
  return requests.map((r) => `${r.method} ${decodeURIComponent(r.url)}`);
}

Deno.test("social-publish-diagnose: a preflight request gets the CORS headers, another method 405, and nothing is called", async () => {
  const preflight = await fn.call(new Request(`${URL_BASE}/functions/v1/social-publish-diagnose`, { method: "OPTIONS" }));
  assertEquals(await preflight.response.text(), "ok");
  assertEquals(preflight.response.headers.get("Access-Control-Allow-Methods"), "POST, OPTIONS");
  const get = await fn.call(new Request(`${URL_BASE}/functions/v1/social-publish-diagnose`, { method: "GET" }));
  assertEquals(get.response.status, 405);
  assertEquals(await get.response.json(), { error: "Method not allowed" });
  assertEquals([...preflight.requests, ...get.requests], []);
});

Deno.test("social-publish-diagnose: without a bearer token it answers 401 and calls nothing", async () => {
  for (const authorization of ["", "Token abc"]) {
    const { response, requests } = await fn.call(diagnoseRequest({ target_id: TARGET_ID }, authorization));
    assertEquals(response.status, 401);
    assertEquals(await response.json(), { error: "Missing session" });
    assertEquals(requests, []);
  }
});

Deno.test("social-publish-diagnose: a token auth rejects gets 401 before the profile is read", async () => {
  const rejected: Route = {
    method: "GET",
    url: `${URL_BASE}/auth/v1/user`,
    respond: () => Response.json({ code: 403, error_code: "bad_jwt", msg: "invalid JWT" }, { status: 403 }),
  };
  const { response, requests } = await fn.call(diagnoseRequest({ target_id: TARGET_ID }, "Bearer not-a-jwt"), [rejected]);
  assertEquals(response.status, 401);
  assertEquals(await response.json(), { error: "Invalid session" });
  assertEquals(requests.map((r) => [r.url, r.headers["authorization"], r.headers["apikey"]]), [
    [`${URL_BASE}/auth/v1/user`, "Bearer not-a-jwt", "anon-key"],
  ]);
});

Deno.test("social-publish-diagnose: a user whose profile isn't admin, or who has no profile, gets 403 and nothing else is read", async () => {
  for (const role of ["user", null]) {
    const { response, requests } = await fn.call(diagnoseRequest({ target_id: TARGET_ID }), [signedIn, profile(role), ...targetRoutes]);
    assertEquals(response.status, 403);
    assertEquals(await response.json(), { error: "Admin only" });
    assertEquals(summary(requests), [
      `GET ${URL_BASE}/auth/v1/user`,
      `GET ${URL_BASE}/rest/v1/profiles?select=role&id=eq.${USER_ID}`,
    ]);
    assertEquals(requests[1]?.headers["authorization"], "Bearer service-role-key");
  }
});

Deno.test("social-publish-diagnose: an admin without target_id or connection_id gets 400, also for a body that isn't JSON", async () => {
  for (const request of [
    diagnoseRequest({}),
    diagnoseRequest(),
    new Request(`${URL_BASE}/functions/v1/social-publish-diagnose`, {
      method: "POST",
      headers: { Authorization: "Bearer admin-jwt" },
      body: "not json",
    }),
  ]) {
    const { response, requests } = await fn.call(request, [signedIn, profile("admin")]);
    assertEquals(response.status, 400);
    assertEquals(await response.json(), { error: "Provide target_id or connection_id" });
    assertEquals(requests.length, 2);
  }
});

Deno.test("social-publish-diagnose: a target's diagnosis has its state, post, account, newest prepared media and last attempts", async () => {
  const { response, requests } = await fn.call(diagnoseRequest({ target_id: TARGET_ID }), [signedIn, profile("admin"), ...targetRoutes]);
  assertEquals(response.status, 200);
  assertEquals(response.headers.get("Content-Type"), "application/json");
  const text = await response.text();
  assertEquals(JSON.parse(text), {
    target: {
      id: TARGET_ID,
      status: "retry_wait",
      platform: "instagram",
      attempts: 2,
      next_attempt_at: "2026-11-28T10:05:00Z",
      external_permalink: null,
      last_error: "Meta server error. Will retry.",
    },
    post,
    account,
    prepared_media: prepared,
    recent_attempts: attempts,
  });
  for (const hidden of ["secret caption", "idem-key", "17900000000000001"]) assert(!text.includes(hidden), hidden);
  assertEquals(summary(requests).slice(2), [
    `GET ${URL_BASE}/rest/v1/social_post_targets?select=*&id=eq.${TARGET_ID}`,
    `GET ${URL_BASE}/rest/v1/social_posts?select=id, campaign_id, status, ai_generated&id=eq.${POST_ID}`,
    `GET ${URL_BASE}/rest/v1/meta_accounts?select=id, platform, account_name, can_publish, is_selected, status, tasks&id=eq.${ACCOUNT_ID}`,
    `GET ${URL_BASE}/rest/v1/social_post_prepared_media?select=bucket, path, mime_type, width, height, byte_size, prepared_at, retention_until&social_post_id=eq.${POST_ID}&order=prepared_at.desc&limit=1`,
    `GET ${URL_BASE}/rest/v1/social_publish_attempts?select=attempt_number, http_status, meta_error_code, meta_error_subcode, outcome, message, metadata, completed_at&target_id=eq.${TARGET_ID}&order=attempt_number.desc&limit=3`,
  ].map((line) => line.replaceAll(", ", ",")));
  assertEquals(requests.slice(1).map((r) => r.headers["authorization"]), requests.slice(1).map(() => "Bearer service-role-key"));
});

Deno.test("social-publish-diagnose: a target with nothing around it answers nulls and no attempts; a missing target 404", async () => {
  const { response } = await fn.call(diagnoseRequest({ target_id: TARGET_ID }), [
    signedIn,
    profile("admin"),
    rest("social_post_targets", () => Response.json([target])),
    rest("social_posts", () => Response.json([])),
    rest("meta_accounts", () => Response.json([])),
    rest("social_post_prepared_media", () => Response.json([])),
    rest("social_publish_attempts", () => Response.json({ code: "42P01", details: null, hint: null, message: "relation does not exist" }, { status: 404 })),
  ]);
  const answer: unknown = await response.json();
  assertEquals(
    typeof answer === "object" && answer !== null && "post" in answer && "account" in answer && "prepared_media" in answer &&
      "recent_attempts" in answer
      ? [answer.post, answer.account, answer.prepared_media, answer.recent_attempts]
      : answer,
    [null, null, null, []],
  );

  const missing = await fn.call(diagnoseRequest({ target_id: TARGET_ID }), [
    signedIn,
    profile("admin"),
    rest("social_post_targets", () => Response.json([])),
  ]);
  assertEquals(missing.response.status, 404);
  assertEquals(await missing.response.json(), { error: "target not found" });
  assertEquals(missing.requests.length, 3);
});

Deno.test("social-publish-diagnose: a connection's diagnosis has the connection and its accounts; target_id wins when both are given", async () => {
  const connection = {
    id: CONNECTION_ID,
    status: "active",
    meta_display_name: "Person Example",
    granted_scopes: ["pages_show_list"],
    declined_scopes: [],
    last_validated_at: "2026-11-27T10:00:00Z",
    token_expires_at: null,
    allow_team_admin_publishing: false,
  };
  const accounts = [{ ...account, last_validated_at: "2026-11-27T10:00:00Z" }];
  const connectionRoutes = [
    rest("meta_connections", () => Response.json([connection])),
    rest("meta_accounts", () => Response.json(accounts)),
  ];
  const { response, requests } = await fn.call(diagnoseRequest({ connection_id: CONNECTION_ID }), [
    signedIn,
    profile("admin"),
    ...connectionRoutes,
  ]);
  assertEquals(response.status, 200);
  assertEquals(await response.json(), { connection, accounts });
  assertEquals(summary(requests).slice(2), [
    `GET ${URL_BASE}/rest/v1/meta_connections?select=id,status,meta_display_name,granted_scopes,declined_scopes,last_validated_at,token_expires_at,allow_team_admin_publishing&id=eq.${CONNECTION_ID}`,
    `GET ${URL_BASE}/rest/v1/meta_accounts?select=id,platform,account_name,status,can_publish,is_selected,tasks,last_validated_at&connection_id=eq.${CONNECTION_ID}`,
  ]);

  const unknown = await fn.call(diagnoseRequest({ connection_id: CONNECTION_ID }), [
    signedIn,
    profile("admin"),
    rest("meta_connections", () => Response.json([])),
    rest("meta_accounts", () => Response.json([])),
  ]);
  assertEquals(unknown.response.status, 200);
  assertEquals(await unknown.response.json(), { connection: null, accounts: [] });

  const both = await fn.call(diagnoseRequest({ target_id: TARGET_ID, connection_id: CONNECTION_ID }), [
    signedIn,
    profile("admin"),
    ...targetRoutes,
  ]);
  const answer: unknown = await both.response.json();
  assert(typeof answer === "object" && answer !== null && "target" in answer);
  assertEquals(both.requests.some((r) => r.url.includes("/meta_connections")), false);
});
