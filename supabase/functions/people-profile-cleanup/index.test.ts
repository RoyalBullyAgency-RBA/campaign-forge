// Pins what people-profile-cleanup does today: only the service-role key or
// the internal secret may run it; a run purges each incomplete revocation
// event, deletes its stored objects, completes the event, and answers with the
// run's counts. The cleanup's own branches are pinned in
// _shared/peopleProfileRevocation.test.ts; these tests pin the handler.

import { assertEquals } from "https://deno.land/std@0.224.0/assert/mod.ts";
import { loadFunction, type RecordedRequest, type Route } from "../_shared/testing/functionHarness.ts";
import { corsHeaders } from "../_shared/utils.ts";

const URL_BASE = "https://project.example";
const ENV = {
  SUPABASE_URL: URL_BASE,
  SUPABASE_ANON_KEY: "anon-key",
  SUPABASE_SERVICE_ROLE_KEY: "service-role-key",
  INTERNAL_FUNCTION_SECRET: "internal-secret",
};
const EVENT_ID = "3c1e9a52-6b7d-4e8f-a1b2-c3d4e5f60718";

const fn = await loadFunction("people-profile-cleanup", ENV);

function cleanupRequest(authorization?: string) {
  const headers = new Headers();
  if (authorization !== undefined) headers.set("Authorization", authorization);
  return new Request(`${URL_BASE}/functions/v1/people-profile-cleanup`, { method: "POST", headers });
}

function rest(method: string, path: string, respond: Route["respond"]): Route {
  return { method, url: `${URL_BASE}${path}`, respond };
}

/** PostgREST's answer to a PATCH without a select. */
const noContent = () => new Response(null, { status: 204 });

/** Storage's stored-object row, as `remove` and `list` return them. */
function storedObject(name: string, bucket: string) {
  return {
    name,
    bucket_id: bucket,
    owner: "",
    id: "0b6f2f0e-5d1c-4f7a-9e3b-2a1c0d9e8f70",
    updated_at: "2026-01-01T00:00:00Z",
    created_at: "2026-01-01T00:00:00Z",
    last_accessed_at: "2026-01-01T00:00:00Z",
    metadata: { size: 10, mimetype: "image/png" },
  };
}

const CUSTOM_ASSET_PREFIX = "user-1/custom/7d2c4b1a-9e8f-4a3b-8c6d-5e4f3a2b1c0d";

/**
 * people_profile_purge_event's answer for the pending event below: one campaign whose asset file
 * and custom asset are gone and both queued for storage, as the migration's `v_counts` builds it.
 */
const purgeCounts = {
  campaigns: 1,
  assets_deleted: 1,
  asset_versions_deleted: 0,
  images_deleted: 0,
  custom_assets_deleted: 1,
  chat_conversations_deleted: 0,
  storage_objects_queued: 2,
  retention_allowed: false,
};

/** One pending event with an asset file and a custom asset's folder of one file, all deleted on the first try. */
const pendingEventRoutes: Route[] = [
  rest("GET", "/rest/v1/people_profile_revocation_events", () =>
    Response.json([{ id: EVENT_ID, state: "pending", retention_allowed: false, attempts: 0 }])),
  rest("POST", "/rest/v1/rpc/people_profile_purge_event", () => Response.json(purgeCounts)),
  rest("GET", "/rest/v1/people_profile_purge_objects", () =>
    Response.json([
      { id: "obj-1", bucket: "campaign-assets", path: "user-1/hero.png", is_prefix: false, attempts: 0 },
      { id: "obj-2", bucket: "campaign-assets", path: CUSTOM_ASSET_PREFIX, is_prefix: true, attempts: 0 },
    ])),
  rest("POST", "/storage/v1/object/list/campaign-assets", () => Response.json([storedObject("image.png", "campaign-assets")])),
  rest("DELETE", "/storage/v1/object/campaign-assets", async (request) => {
    const { prefixes } = await request.json() as { prefixes: string[] };
    return Response.json(prefixes.map((name) => storedObject(name, "campaign-assets")));
  }),
  rest("PATCH", "/rest/v1/people_profile_purge_objects", noContent),
  rest("POST", "/rest/v1/rpc/people_profile_complete_event", () => Response.json(true)),
];

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

function summary(requests: RecordedRequest[]) {
  return requests.map((r) => `${r.method} ${decodeURIComponent(r.url)} ${r.body}`);
}

Deno.test("people-profile-cleanup: a preflight request gets the CORS headers and nothing is called", async () => {
  const { response, requests } = await fn.call(
    new Request(`${URL_BASE}/functions/v1/people-profile-cleanup`, { method: "OPTIONS" }),
  );
  assertEquals(response.status, 200);
  assertEquals(response.headers.get("Access-Control-Allow-Origin"), corsHeaders["Access-Control-Allow-Origin"]);
  assertEquals(requests, []);
});

Deno.test("people-profile-cleanup: callers without the service-role key or internal secret get 401 and nothing runs", async () => {
  const cases: [string | undefined, string][] = [
    [undefined, "Missing Authorization"],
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

Deno.test("people-profile-cleanup: a run purges a pending event, deletes its objects, completes it and answers the counts", async () => {
  const { response, requests, logs } = await fn.call(cleanupRequest("Bearer service-role-key"), pendingEventRoutes);
  const result = { eventsProcessed: 1, eventsCompleted: 1, objectsDeleted: 2, objectsPending: 0, errors: 0 };
  assertEquals(response.status, 200);
  assertEquals(response.headers.get("Content-Type"), "application/json");
  assertEquals(await response.json(), result);
  const patched = requests.filter((r) => r.method === "PATCH").map((r): unknown => JSON.parse(r.body));
  assertEquals(
    patched.map((p) => isRecord(p) ? [p["last_error"], typeof p["deleted_at"]] : p),
    [[null, "string"], [null, "string"]],
  );
  assertEquals(summary(requests.filter((r) => r.method !== "PATCH")), [
    `GET ${URL_BASE}/rest/v1/people_profile_revocation_events?select=id,state,retention_allowed,attempts&state=neq.completed&order=detected_at.asc&limit=25 `,
    `POST ${URL_BASE}/rest/v1/rpc/people_profile_purge_event {"p_event_id":"${EVENT_ID}"}`,
    `GET ${URL_BASE}/rest/v1/people_profile_purge_objects?select=id,bucket,path,is_prefix,attempts&event_id=eq.${EVENT_ID}&deleted_at=is.null&limit=500 `,
    `DELETE ${URL_BASE}/storage/v1/object/campaign-assets {"prefixes":["user-1/hero.png"]}`,
    `POST ${URL_BASE}/storage/v1/object/list/campaign-assets {"limit":1000,"offset":0,"sortBy":{"column":"name","order":"asc"},"prefix":"${CUSTOM_ASSET_PREFIX}"}`,
    `DELETE ${URL_BASE}/storage/v1/object/campaign-assets {"prefixes":["${CUSTOM_ASSET_PREFIX}/image.png"]}`,
    `POST ${URL_BASE}/rest/v1/rpc/people_profile_complete_event {"p_event_id":"${EVENT_ID}"}`,
  ]);
  assertEquals(
    requests.map((r) => r.headers["authorization"]),
    requests.map(() => "Bearer service-role-key"),
  );
  assertEquals(logs, [{ level: "log", args: ["[people-profile-cleanup]", JSON.stringify(result)] }]);
});

Deno.test("people-profile-cleanup: the faked purge answers every count the migration's people_profile_purge_event returns", async () => {
  const migration = await Deno.readTextFile(
    new URL("../../migrations/20260907170238_98d5725f-2cda-4064-9ce2-4bac782029b7.sql", import.meta.url),
  );
  const build = /v_counts := jsonb_build_object\(([\s\S]*?)\);/.exec(migration)?.[1] ?? "";
  const keys = [...build.matchAll(/'(\w+)',/g)].map((m) => m[1]);
  assertEquals(Object.keys(purgeCounts), keys);
});

Deno.test("people-profile-cleanup: the internal secret may run it, and with nothing to clean the counts are zero", async () => {
  const { response, requests } = await fn.call(cleanupRequest("Bearer internal-secret"), [
    rest("GET", "/rest/v1/people_profile_revocation_events", () => Response.json([])),
  ]);
  assertEquals(response.status, 200);
  assertEquals(await response.json(), { eventsProcessed: 0, eventsCompleted: 0, objectsDeleted: 0, objectsPending: 0, errors: 0 });
  assertEquals(requests.length, 1);
});

Deno.test("people-profile-cleanup: without SUPABASE_URL the client can't be made and Deno answers 500", async () => {
  const unconfigured = await loadFunction("people-profile-cleanup", { SUPABASE_SERVICE_ROLE_KEY: "service-role-key" });
  const { response, requests, logs } = await unconfigured.call(cleanupRequest("Bearer service-role-key"));
  assertEquals(response.status, 500);
  assertEquals(await response.text(), "Internal Server Error");
  assertEquals(requests, []);
  assertEquals(logs.map((l) => [l.level, l.args[0] instanceof Error ? l.args[0].message : l.args[0]]), [
    ["error", "supabaseUrl is required."],
  ]);
});
