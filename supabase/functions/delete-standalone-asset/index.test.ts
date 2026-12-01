// Pins what delete-standalone-asset does today: only POST from a signed-in
// user with a uuid asset_id gets in; the asset must be the caller's own,
// read through their RLS-scoped client; the image files under the owner's
// own prefix are removed from storage (a storage failure is logged and
// skipped); the image and version rows, the asset and any queued or failed
// image job for it are deleted with the service client; the deletion is
// logged; and an asset delete that fails answers 500. The auth server, the
// database and storage are faked at fetch, behind the real Supabase client.

import { assertEquals } from "https://deno.land/std@0.224.0/assert/mod.ts";
import { loadFunction, type RecordedRequest, type Route } from "../_shared/testing/functionHarness.ts";

const URL_BASE = "https://project.example";
const ENV = {
  SUPABASE_URL: URL_BASE,
  SUPABASE_ANON_KEY: "anon-key",
  SUPABASE_SERVICE_ROLE_KEY: "service-role-key",
};
const USER_ID = "3a4b5c6d-7e8f-4901-a2b3-c4d5e6f7a8b9";
const OTHER_USER_ID = "4b5c6d7e-8f90-4a12-b3c4-d5e6f7a8b9c0";
const ASSET_ID = "5c6d7e8f-90a1-4b23-84d5-e6f7a8b9c0d1";

const fn = await loadFunction("delete-standalone-asset", ENV);

type Row = Record<string, unknown>;

function deleteRequest(body: unknown, authorization: string | null = "Bearer user-jwt", method = "POST") {
  const headers = new Headers({ "Content-Type": "application/json" });
  if (authorization !== null) headers.set("Authorization", authorization);
  return new Request(`${URL_BASE}/functions/v1/delete-standalone-asset`, {
    method,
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

const noContent = () => new Response(null, { status: 204 });
const created = () => new Response(null, { status: 201 });

function rest(method: string, table: string, respond: Route["respond"]): Route {
  return { method, url: `${URL_BASE}/rest/v1/${table}`, respond };
}

interface World {
  /** The asset the caller's client can read, or null when it finds none. */
  asset?: Row | null;
  /** The asset read's answer, replacing the asset. */
  assetRead?: () => Response;
  /** The asset's image rows. */
  images?: Row[];
  /** Storage's answer to the remove. */
  remove?: () => Response;
  /** The asset delete's answer. */
  assetDelete?: () => Response;
}

const ASSET = { id: ASSET_ID, user_id: USER_ID, asset_type: "image_prompts", title: "Spring visuals" };

function routes(world: World = {}): Route[] {
  const asset = world.asset === undefined ? ASSET : world.asset;
  const images = world.images ?? [];
  return [
    signedIn,
    // maybeSingle() reads a GET as a list and takes its only row.
    rest("GET", "standalone_assets", () => world.assetRead ? world.assetRead() : Response.json(asset ? [asset] : [])),
    rest("GET", "standalone_asset_images", () => Response.json(images)),
    {
      method: "DELETE",
      url: `${URL_BASE}/storage/v1/object/ai-chat-files`,
      respond: (request) =>
        world.remove ? world.remove() : request.json().then((body: { prefixes: string[] }) =>
          Response.json(body.prefixes.map((name) => ({ name, bucket_id: "ai-chat-files", id: `object-${name}` })))
        ),
    },
    rest("DELETE", "standalone_asset_images", noContent),
    rest("DELETE", "standalone_asset_versions", noContent),
    rest("DELETE", "standalone_assets", () => world.assetDelete ? world.assetDelete() : noContent()),
    rest("DELETE", "automation_jobs", noContent),
    rest("POST", "generation_logs", created),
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

const ASSET_READ = `GET ${URL_BASE}/rest/v1/standalone_assets?select=id,user_id,asset_type,title&id=eq.${ASSET_ID}&user_id=eq.${USER_ID}`;
const IMAGES_READ = `GET ${URL_BASE}/rest/v1/standalone_asset_images?select=file_path&standalone_asset_id=eq.${ASSET_ID}`;
const DELETES = [
  `DELETE ${URL_BASE}/rest/v1/standalone_asset_images?standalone_asset_id=eq.${ASSET_ID}`,
  `DELETE ${URL_BASE}/rest/v1/standalone_asset_versions?standalone_asset_id=eq.${ASSET_ID}`,
  `DELETE ${URL_BASE}/rest/v1/standalone_assets?id=eq.${ASSET_ID}&user_id=eq.${USER_ID}`,
  `DELETE ${URL_BASE}/rest/v1/automation_jobs?job_type=eq.standalone_asset_image&user_id=eq.${USER_ID}&status=in.(queued,failed)&payload=cs.{"standalone_asset_id":"${ASSET_ID}"}`,
];
const LOG = `POST ${URL_BASE}/rest/v1/generation_logs?columns="user_id","campaign_id","level","event_type","message","metadata"`;

Deno.test("delete-standalone-asset: a preflight gets the CORS headers, any other method but POST is 405, and nothing is called", async () => {
  const preflight = await fn.call(new Request(`${URL_BASE}/functions/v1/delete-standalone-asset`, { method: "OPTIONS" }));
  assertEquals(preflight.response.status, 200);
  assertEquals(await preflight.response.text(), "");
  assertEquals(preflight.response.headers.get("Access-Control-Allow-Origin"), "*");
  const get = await fn.call(new Request(`${URL_BASE}/functions/v1/delete-standalone-asset`, { method: "GET" }));
  assertEquals(get.response.status, 405);
  assertEquals(await get.response.json(), { error: "Method not allowed" });
  assertEquals([...preflight.requests, ...get.requests], []);
});

Deno.test("delete-standalone-asset: without a Bearer token it answers 401 and calls nothing", async () => {
  for (const authorization of [null, "Basic abc"]) {
    const { response, requests } = await fn.call(deleteRequest({ asset_id: ASSET_ID }, authorization));
    assertEquals(response.status, 401);
    assertEquals(await response.json(), { error: "Unauthorized" });
    assertEquals(requests, []);
  }
});

Deno.test("delete-standalone-asset: a token auth rejects gets 401 after only the auth check", async () => {
  const rejected: Route = {
    method: "GET",
    url: `${URL_BASE}/auth/v1/user`,
    respond: () =>
      Response.json(
        { code: 403, error_code: "bad_jwt", msg: "invalid JWT: unable to parse or verify signature, token is malformed" },
        { status: 403 },
      ),
  };
  const { response, requests } = await fn.call(deleteRequest({ asset_id: ASSET_ID }, "Bearer not-a-jwt"), [rejected]);
  assertEquals(response.status, 401);
  assertEquals(await response.json(), { error: "Unauthorized" });
  assertEquals(summary(requests), [`GET ${URL_BASE}/auth/v1/user`]);
  assertEquals(requests[0]?.headers["authorization"], "Bearer not-a-jwt");
});

Deno.test("delete-standalone-asset: a missing, non-uuid or unreadable asset_id is 400 after only the auth check", async () => {
  for (const body of [{}, { asset_id: "not-a-uuid" }, { asset_id: 42 }, "not json"]) {
    const { response, requests } = await fn.call(deleteRequest(body), routes());
    assertEquals(response.status, 400, JSON.stringify(body));
    assertEquals(await response.json(), { error: "asset_id is required" });
    assertEquals(summary(requests), [`GET ${URL_BASE}/auth/v1/user`]);
  }
});

Deno.test("delete-standalone-asset: an asset the caller can't read is 404 and a failed read is 500, and nothing is deleted", async () => {
  const missing = await fn.call(deleteRequest({ asset_id: ASSET_ID }), routes({ asset: null }));
  assertEquals(missing.response.status, 404);
  assertEquals(await missing.response.json(), { error: "Asset not found" });
  assertEquals(summary(missing.requests), [`GET ${URL_BASE}/auth/v1/user`, ASSET_READ]);
  assertEquals(missing.requests[1]?.headers["authorization"], "Bearer user-jwt");

  const failed = await fn.call(
    deleteRequest({ asset_id: ASSET_ID }),
    routes({ assetRead: () => Response.json({ code: "42501", details: null, hint: null, message: "permission denied" }, { status: 403 }) }),
  );
  assertEquals(failed.response.status, 500);
  assertEquals(await failed.response.json(), { error: "Could not load the asset" });
  assertEquals(summary(failed.requests), [`GET ${URL_BASE}/auth/v1/user`, ASSET_READ]);
});

Deno.test("delete-standalone-asset: it removes only the owner's image files, deletes the rows and queued jobs with the service key, logs it and answers the count", async () => {
  const images = [
    { file_path: `${USER_ID}/standalone-assets/${ASSET_ID}/v0-1.png` },
    { file_path: `${OTHER_USER_ID}/standalone-assets/${ASSET_ID}/v1-1.png` },
    { file_path: null },
    { file_path: "" },
    { file_path: `${USER_ID}/standalone-assets/${ASSET_ID}/v2-1.jpg` },
  ];
  const { response, requests } = await fn.call(deleteRequest({ asset_id: ASSET_ID }), routes({ images }));
  assertEquals(response.status, 200);
  assertEquals(await response.json(), { ok: true, asset_id: ASSET_ID, images_removed: 2 });
  assertEquals(summary(requests), [
    `GET ${URL_BASE}/auth/v1/user`,
    ASSET_READ,
    IMAGES_READ,
    `DELETE ${URL_BASE}/storage/v1/object/ai-chat-files`,
    ...DELETES,
    LOG,
  ]);
  assertEquals(bodyOf(find(requests, "DELETE", `${URL_BASE}/storage/`)[0]), {
    prefixes: [`${USER_ID}/standalone-assets/${ASSET_ID}/v0-1.png`, `${USER_ID}/standalone-assets/${ASSET_ID}/v2-1.jpg`],
  });
  for (const request of requests.slice(2)) {
    assertEquals(request.headers["authorization"], "Bearer service-role-key", request.url);
  }
  assertEquals(bodyOf(find(requests, "POST", `${URL_BASE}/rest/v1/generation_logs`)[0]), [{
    user_id: USER_ID,
    campaign_id: null,
    level: "info",
    event_type: "standalone_asset_deleted",
    message: "Standalone asset deleted: Spring visuals",
    metadata: { asset_id: ASSET_ID, asset_type: "image_prompts", images_removed: 2 },
  }]);
});

Deno.test("delete-standalone-asset: with no image files it calls no storage and answers 0 removed", async () => {
  const { response, requests } = await fn.call(deleteRequest({ asset_id: ASSET_ID }), routes({ images: [] }));
  assertEquals(response.status, 200);
  assertEquals(await response.json(), { ok: true, asset_id: ASSET_ID, images_removed: 0 });
  assertEquals(summary(requests), [`GET ${URL_BASE}/auth/v1/user`, ASSET_READ, IMAGES_READ, ...DELETES, LOG]);
});

Deno.test("delete-standalone-asset: a failed storage remove is logged and the deletion goes on, still counting the paths", async () => {
  const { response, requests, logs } = await fn.call(
    deleteRequest({ asset_id: ASSET_ID }),
    routes({
      images: [{ file_path: `${USER_ID}/standalone-assets/${ASSET_ID}/v0-1.png` }],
      remove: () => Response.json({ statusCode: "500", error: "internal", message: "storage is down" }, { status: 500 }),
    }),
  );
  assertEquals(response.status, 200);
  assertEquals(await response.json(), { ok: true, asset_id: ASSET_ID, images_removed: 1 });
  assertEquals(summary(requests).slice(4), [...DELETES, LOG]);
  assertEquals(logs.map((line) => [line.level, line.args[0]]), [["error", "storage cleanup failed (continuing):"]]);
});

Deno.test(`delete-standalone-asset: a failed asset delete answers 500 with "[object Object]" as its error, and no job is deleted or logged`, async () => {
  const { response, requests } = await fn.call(
    deleteRequest({ asset_id: ASSET_ID }),
    routes({
      assetDelete: () =>
        Response.json({ code: "23503", details: "Key is still referenced", hint: null, message: "foreign key violation" }, { status: 409 }),
    }),
  );
  assertEquals(response.status, 500);
  // PostgREST's error reaches the catch as a plain object, not an Error, so its message is "[object Object]".
  assertEquals(await response.json(), { error: "[object Object]" });
  assertEquals(summary(requests), [`GET ${URL_BASE}/auth/v1/user`, ASSET_READ, IMAGES_READ, ...DELETES.slice(0, 3)]);
});
