// Pins what social-media-cleanup does today: only the service-role key or the
// internal secret may run it; it reads up to 100 prepared-media rows past
// their retention, skips those whose post still has a scheduled, retrying or
// publishing target, deletes the stored file (only in the prepared bucket,
// "not found" being fine) and then the row, and answers the counts. The
// database and storage are faked at fetch, behind the real Supabase client.

import { assert, assertEquals } from "https://deno.land/std@0.224.0/assert/mod.ts";
import { loadFunction, type RecordedRequest, type Route } from "../_shared/testing/functionHarness.ts";
import { withImagescriptCodecs } from "../_shared/testing/imagescriptCodecs.ts";

const URL_BASE = "https://project.example";
const ENV = {
  SUPABASE_URL: URL_BASE,
  SUPABASE_ANON_KEY: "anon-key",
  SUPABASE_SERVICE_ROLE_KEY: "service-role-key",
  INTERNAL_FUNCTION_SECRET: "internal-secret",
};
const POST_DONE = "6b2a1d3f-4c5e-4f70-9b8c-1d2e3f4a5b60";
const POST_ACTIVE = "6b2a1d3f-4c5e-4f70-9b8c-1d2e3f4a5b61";
const BUCKET = "social-publishing-media";

// The function takes PREPARED_BUCKET from prepareMetaImage.ts, which imports imagescript.
await withImagescriptCodecs(() => import("../_shared/prepareMetaImage.ts"));
const fn = await loadFunction("social-media-cleanup", ENV);

function cleanupRequest(authorization = "Bearer internal-secret", method = "POST") {
  return new Request(`${URL_BASE}/functions/v1/social-media-cleanup`, { method, headers: { Authorization: authorization } });
}

function rest(method: string, table: string, respond: Route["respond"]): Route {
  return { method, url: `${URL_BASE}/rest/v1/${table}`, respond };
}

function media(id: string, postId: string, bucket = BUCKET) {
  return { id, social_post_id: postId, bucket, path: `posts/${postId}/${id}.jpg` };
}

/** Storage's stored-object row, as `remove` returns them. */
function storedObject(name: string) {
  return {
    name,
    bucket_id: BUCKET,
    owner: "",
    id: "0b6f2f0e-5d1c-4f7a-9e3b-2a1c0d9e8f70",
    updated_at: "2026-01-01T00:00:00Z",
    created_at: "2026-01-01T00:00:00Z",
    last_accessed_at: "2026-01-01T00:00:00Z",
    metadata: { size: 10, mimetype: "image/jpeg" },
  };
}

/** Targets of POST_ACTIVE are still pending; other posts have none. */
const activeTargets = rest("GET", "social_post_targets", (request) =>
  Response.json(
    new URL(request.url).searchParams.get("social_post_id") === `eq.${POST_ACTIVE}`
      ? [{ id: "5a1f0c2e-3b4d-4e6f-8a9b-0c1d2e3f4a5b" }]
      : [],
  ));

const removeObjects: Route = {
  method: "DELETE",
  url: `${URL_BASE}/storage/v1/object/${BUCKET}`,
  respond: async (request) => {
    const { prefixes } = await request.json() as { prefixes: string[] };
    return Response.json(prefixes.map(storedObject));
  },
};

const deleteRow = rest("DELETE", "social_post_prepared_media", () => new Response(null, { status: 204 }));

function expired(rows: unknown[]): Route {
  return rest("GET", "social_post_prepared_media", () => Response.json(rows));
}

function summary(requests: RecordedRequest[]) {
  return requests.map((r) => `${r.method} ${decodeURIComponent(r.url)} ${r.body}`.trimEnd());
}

Deno.test("social-media-cleanup: a preflight request gets the CORS headers and nothing is called", async () => {
  const { response, requests } = await fn.call(new Request(`${URL_BASE}/functions/v1/social-media-cleanup`, { method: "OPTIONS" }));
  assertEquals(await response.text(), "ok");
  assertEquals(response.headers.get("Access-Control-Allow-Methods"), "POST, OPTIONS");
  assertEquals(requests, []);
});

Deno.test("social-media-cleanup: callers without the service-role key or internal secret get 401 and nothing runs", async () => {
  const cases: [string, string][] = [
    ["", "Missing Authorization"],
    ["Bearer anon-key", "Publishable/anon keys are not accepted for internal functions"],
    ["Bearer some-user-jwt", "Unauthorized"],
  ];
  for (const [authorization, error] of cases) {
    const { response, requests } = await fn.call(cleanupRequest(authorization));
    assertEquals(response.status, 401);
    assertEquals(await response.json(), { error });
    assertEquals(requests, []);
  }
});

Deno.test("social-media-cleanup: with nothing past retention it answers zero counts, with no examined count", async () => {
  const { response, requests } = await fn.call(cleanupRequest(), [expired([])]);
  assertEquals(response.status, 200);
  assertEquals(await response.json(), { deleted: 0, skipped_in_use: 0 });
  assertEquals(requests.length, 1);
  const read = new URL(requests[0]?.url ?? "");
  assertEquals(read.searchParams.get("select"), "id,social_post_id,bucket,path");
  assertEquals(read.searchParams.get("limit"), "100");
  const retention = read.searchParams.get("retention_until") ?? "";
  const before = Date.parse(retention.replace(/^lt\./, ""));
  assert(Math.abs(before - Date.now()) < 5_000, `retention_until ${retention}`);
  assertEquals(requests[0]?.headers["authorization"], "Bearer service-role-key");
});

Deno.test("social-media-cleanup: any method runs it, not only POST", async () => {
  const { response } = await fn.call(cleanupRequest("Bearer service-role-key", "GET"), [expired([])]);
  assertEquals(response.status, 200);
  assertEquals(await response.json(), { deleted: 0, skipped_in_use: 0 });
});

Deno.test("social-media-cleanup: a read the database refuses answers 500 with its message", async () => {
  const { response } = await fn.call(cleanupRequest(), [
    rest("GET", "social_post_prepared_media", () =>
      Response.json({ code: "42501", details: null, hint: null, message: "permission denied" }, { status: 403 })),
  ]);
  assertEquals(response.status, 500);
  assertEquals(await response.json(), { error: "query_failed", details: "permission denied" });
});

Deno.test("social-media-cleanup: expired media is deleted file first, then row; media still in use is skipped", async () => {
  const { response, requests } = await fn.call(cleanupRequest(), [
    expired([media("m1", POST_DONE), media("m2", POST_ACTIVE)]),
    activeTargets,
    removeObjects,
    deleteRow,
  ]);
  assertEquals(response.status, 200);
  assertEquals(await response.json(), { deleted: 1, skipped_in_use: 1, examined: 2 });
  assertEquals(summary(requests.slice(1)), [
    `GET ${URL_BASE}/rest/v1/social_post_targets?select=id&social_post_id=eq.${POST_DONE}&status=in.(scheduled,retry_wait,publishing)&limit=1`,
    `DELETE ${URL_BASE}/storage/v1/object/${BUCKET} {"prefixes":["posts/${POST_DONE}/m1.jpg"]}`,
    `DELETE ${URL_BASE}/rest/v1/social_post_prepared_media?id=eq.m1`,
    `GET ${URL_BASE}/rest/v1/social_post_targets?select=id&social_post_id=eq.${POST_ACTIVE}&status=in.(scheduled,retry_wait,publishing)&limit=1`,
  ]);
  assertEquals(requests.map((r) => r.headers["authorization"]), requests.map(() => "Bearer service-role-key"));
});

Deno.test("social-media-cleanup: a row outside the prepared bucket loses only its row; storage isn't touched", async () => {
  const { response, requests } = await fn.call(cleanupRequest(), [
    expired([media("m1", POST_DONE, "campaign-assets")]),
    activeTargets,
    deleteRow,
  ]);
  assertEquals(await response.json(), { deleted: 1, skipped_in_use: 0, examined: 1 });
  assertEquals(requests.filter((r) => r.url.includes("/storage/")), []);
});

Deno.test("social-media-cleanup: a file storage can't find still loses its row; another storage error keeps it", async () => {
  const storageFails = (message: string, statusCode: string): Route => ({
    ...removeObjects,
    respond: () => Response.json({ statusCode, error: "error", message }, { status: 400 }),
  });
  const notFound = await fn.call(cleanupRequest(), [
    expired([media("m1", POST_DONE)]),
    activeTargets,
    storageFails("Object not found", "404"),
    deleteRow,
  ]);
  assertEquals(await notFound.response.json(), { deleted: 1, skipped_in_use: 0, examined: 1 });

  const denied = await fn.call(cleanupRequest(), [
    expired([media("m1", POST_DONE)]),
    activeTargets,
    storageFails("new row violates row-level security policy", "403"),
  ]);
  assertEquals(await denied.response.json(), { deleted: 0, skipped_in_use: 0, examined: 1 });
  assertEquals(denied.requests.some((r) => r.url.includes("/rest/v1/social_post_prepared_media?id=")), false);
});

Deno.test("social-media-cleanup: a target read or row delete that fails is passed over without counting", async () => {
  const targetsFail = rest("GET", "social_post_targets", () =>
    Response.json({ code: "57014", details: null, hint: null, message: "statement timeout" }, { status: 500 }));
  const unread = await fn.call(cleanupRequest(), [expired([media("m1", POST_DONE)]), targetsFail]);
  assertEquals(await unread.response.json(), { deleted: 0, skipped_in_use: 0, examined: 1 });
  assertEquals(unread.requests.length, 2);

  const rowFails = rest("DELETE", "social_post_prepared_media", () =>
    Response.json({ code: "42501", details: null, hint: null, message: "permission denied" }, { status: 403 }));
  const undeleted = await fn.call(cleanupRequest(), [expired([media("m1", POST_DONE)]), activeTargets, removeObjects, rowFails]);
  assertEquals(await undeleted.response.json(), { deleted: 0, skipped_in_use: 0, examined: 1 });
});
