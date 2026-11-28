// Pins what social-publish-target does today: only the service-role key or
// the internal secret may run it; it loads the claimed target, its post,
// account, connection and credential; it turns away targets that are done,
// cancelled, unclaimed or claimed by another worker; it prepares the image
// and signs its URL; it publishes to a Facebook Page or Instagram through the
// Graph API; and every outcome is written as one attempt row plus the
// target's new state and a notification. Storage, the database and the Graph
// API are faked at fetch, behind the real Supabase client and metaFetch.
//
// imagescript fetches its WebAssembly codecs when it is imported, so this file
// imports prepareMetaImage.ts with those fetches answered from testdata, as
// _shared/prepareMetaImage.test.ts does, before loading the function.

import { assert, assertEquals, assertMatch } from "https://deno.land/std@0.224.0/assert/mod.ts";
import { loadFunction, type RecordedRequest, type Route } from "../_shared/testing/functionHarness.ts";
import { encryptToken } from "../_shared/metaCrypto.ts";

const CODEC_URL = /^https:\/\/deno\.land\/x\/imagescript@1\.2\.17\/utils\/wasm\/(\w+)\.wasm$/;
const CODECS_RUN = ["jpeg", "png", "zlib"];
const EMPTY_WASM = new Uint8Array([0x00, 0x61, 0x73, 0x6d, 0x01, 0x00, 0x00, 0x00]);

const realFetch = globalThis.fetch;
globalThis.fetch = async (input: string | URL | Request) => {
  const url = input instanceof Request ? input.url : String(input);
  const name = CODEC_URL.exec(url)?.[1];
  if (!name) throw new Error(`unexpected fetch while importing: ${url}`);
  const bytes = CODECS_RUN.includes(name)
    ? await Deno.readFile(new URL(`../_shared/testdata/imagescript-1.2.17/${name}.wasm`, import.meta.url))
    : EMPTY_WASM;
  return new Response(bytes);
};
const { Image } = await import("https://deno.land/x/imagescript@1.2.17/mod.ts")
  .then(async (imagescript) => {
    await import("../_shared/prepareMetaImage.ts");
    return imagescript;
  })
  .finally(() => {
    globalThis.fetch = realFetch;
  });

const URL_BASE = "https://project.example";
const GRAPH = "https://graph.facebook.com/v21.0";
const ENCRYPTION_KEY = btoa("0123456789abcdef0123456789abcdef");
const ENV = {
  SUPABASE_URL: URL_BASE,
  SUPABASE_ANON_KEY: "anon-key",
  SUPABASE_SERVICE_ROLE_KEY: "service-role-key",
  INTERNAL_FUNCTION_SECRET: "internal-secret",
  META_APP_ID: "meta-app-id",
  META_APP_SECRET: "meta-app-secret",
  META_OAUTH_REDIRECT_URI: "https://app.example/meta/callback",
  APP_URL: "https://app.example",
  META_TOKEN_ENCRYPTION_KEY: ENCRYPTION_KEY,
};

const TARGET_ID = "5a1f0c2e-3b4d-4e6f-8a9b-0c1d2e3f4a5b";
const POST_ID = "6b2a1d3f-4c5e-4f70-9b8c-1d2e3f4a5b6c";
const ACCOUNT_ID = "7c3b2e40-5d6f-4081-8c9d-2e3f4a5b6c7d";
const PAGE_ACCOUNT_ID = "8d4c3f51-6e70-4192-9dae-3f4a5b6c7d8e";
const CONNECTION_ID = "9e5d4062-7f81-42a3-aebf-4a5b6c7d8e9f";
const USER_ID = "af6e5173-8092-43b4-bfc0-5b6c7d8e9fa0";
const IMAGE_ID = "b07f6284-91a3-44c5-80d1-6c7d8e9fa0b1";
const WORKER_ID = "spw:spw_test_worker";
const PAGE_ID = "102030405060708";
const IG_USER_ID = "17841400000000001";
const PAGE_TOKEN = "page-access-token";

const fn = await loadFunction("social-publish-target", ENV);
const pageCredential = await encryptToken(PAGE_TOKEN, ENCRYPTION_KEY);

const SOURCE_PATH = `${USER_ID}/campaign/hero.png`;
const SOURCE = await new Image(40, 20).fill(0xff0000ff).encode();
const SOURCE_HASH = Array.from(
  new Uint8Array(await crypto.subtle.digest("SHA-256", new Uint8Array(SOURCE))),
  (b) => b.toString(16).padStart(2, "0"),
).join("");
const PREPARED_PATH = `posts/${POST_ID}/${SOURCE_HASH}.jpg`;
const SIGNED_URL = `${URL_BASE}/storage/v1/object/sign/social-publishing-media/${PREPARED_PATH}?token=signed-token`;

type Row = Record<string, unknown>;

/** A claimed target, as claim_due_social_targets leaves it: publishing, locked by the worker, first attempt. */
function claimedTarget(overrides: Row = {}): Row {
  return {
    id: TARGET_ID,
    social_post_id: POST_ID,
    meta_account_id: ACCOUNT_ID,
    platform: "facebook_page",
    caption_override: null,
    status: "publishing",
    idempotency_key: "idem-key",
    attempt_count: 1,
    max_attempts: 5,
    next_attempt_at: "2026-11-28T10:00:00Z",
    locked_at: "2026-11-28T10:00:01Z",
    locked_by: WORKER_ID,
    instagram_container_id: null,
    external_post_id: null,
    external_permalink: null,
    meta_error_code: null,
    meta_error_subcode: null,
    last_error: null,
    published_at: null,
    created_at: "2026-11-27T10:00:00Z",
    updated_at: "2026-11-28T10:00:01Z",
    ...overrides,
  };
}

function scheduledPost(overrides: Row = {}): Row {
  return {
    id: POST_ID,
    user_id: USER_ID,
    team_id: null,
    campaign_id: "c18f7395-a2b4-45d6-91e2-7d8e9fa0b1c2",
    campaign_asset_id: "d2908406-b3c5-46e7-a2f3-8e9fa0b1c2d3",
    campaign_asset_image_id: IMAGE_ID,
    title: null,
    caption_snapshot: "Launch day #spring",
    media_bucket: "campaign-assets",
    media_path: SOURCE_PATH,
    media_mime_type: "image/png",
    ai_generated: true,
    scheduled_at: "2026-11-28T10:00:00Z",
    scheduled_timezone: "UTC",
    status: "publishing",
    created_by: USER_ID,
    updated_by: USER_ID,
    last_error: null,
    created_at: "2026-11-27T10:00:00Z",
    updated_at: "2026-11-28T10:00:00Z",
    cancelled_at: null,
    published_at: null,
    ...overrides,
  };
}

function facebookPage(overrides: Row = {}): Row {
  return {
    id: ACCOUNT_ID,
    connection_id: CONNECTION_ID,
    platform: "facebook_page",
    external_account_id: PAGE_ID,
    facebook_page_id: null,
    instagram_user_id: null,
    account_name: "Example Bakery",
    username: null,
    profile_picture_url: null,
    account_type: null,
    tasks: ["ANALYZE", "ADVERTISE", "CREATE_CONTENT", "MODERATE"],
    can_publish: true,
    is_selected: true,
    status: "active",
    last_validated_at: "2026-11-27T10:00:00Z",
    created_at: "2026-11-01T10:00:00Z",
    updated_at: "2026-11-27T10:00:00Z",
    ...overrides,
  };
}

function instagramAccount(overrides: Row = {}): Row {
  return facebookPage({
    platform: "instagram",
    external_account_id: IG_USER_ID,
    facebook_page_id: PAGE_ID,
    instagram_user_id: IG_USER_ID,
    account_name: "examplebakery",
    username: "examplebakery",
    tasks: [],
    ...overrides,
  });
}

function activeConnection(overrides: Row = {}): Row {
  return {
    id: CONNECTION_ID,
    user_id: USER_ID,
    team_id: null,
    meta_user_id: "1000000000001",
    meta_display_name: "Person Example",
    granted_scopes: ["pages_show_list", "pages_read_engagement", "pages_manage_posts", "instagram_basic", "instagram_content_publish"],
    declined_scopes: [],
    status: "active",
    allow_team_admin_publishing: false,
    token_expires_at: null,
    last_validated_at: "2026-11-27T10:00:00Z",
    disconnected_at: null,
    created_at: "2026-11-01T10:00:00Z",
    updated_at: "2026-11-27T10:00:00Z",
    ...overrides,
  };
}

interface World {
  target?: Row | null;
  post?: Row | null;
  account?: Row | null;
  connection?: Row | null;
  /** The linked Facebook Page row an Instagram account publishes with. */
  pageRow?: Row | null;
  credential?: Row | null;
  /** The source image's bytes, or null when storage can't find it. */
  source?: Uint8Array | null;
  /** The answer to the instagram_container_id update. */
  containerUpdate?: Response;
  graph?: Route[];
}

const noContent = () => new Response(null, { status: 204 });
const created = () => new Response(null, { status: 201 });
const rows = (row: Row | null | undefined) => Response.json(row ? [row] : []);
const storageMissing = () =>
  Response.json({ statusCode: "404", error: "not_found", message: "Object not found" }, { status: 400 });

function rest(method: string, table: string, respond: Route["respond"]): Route {
  return { method, url: `${URL_BASE}/rest/v1/${table}`, respond };
}

/**
 * The database and storage as PostgREST and Supabase Storage answer them:
 * reads give the world's rows, writes succeed, an update with a select gives
 * back the row's id, the source image downloads, no prepared derivative is
 * stored yet, the upload succeeds and the signed URL serves a JPEG.
 */
function routes(world: World): Route[] {
  const target = world.target === undefined ? claimedTarget() : world.target;
  const post = world.post === undefined ? scheduledPost() : world.post;
  const account = world.account === undefined ? facebookPage() : world.account;
  const connection = world.connection === undefined ? activeConnection() : world.connection;
  const pageRow = world.pageRow === undefined ? { id: PAGE_ACCOUNT_ID, external_account_id: PAGE_ID } : world.pageRow;
  const credential = world.credential === undefined
    ? {
      token_ciphertext: pageCredential.ciphertext,
      token_iv: pageCredential.iv,
      credential_kind: "facebook_page",
      encryption_version: 1,
    }
    : world.credential;
  const source = world.source === undefined ? SOURCE : world.source;
  return [
    rest("GET", "social_post_targets", () => rows(target)),
    rest("PATCH", "social_post_targets", async (request) => {
      const update: unknown = await request.json();
      if (world.containerUpdate && isRecord(update) && "instagram_container_id" in update) return world.containerUpdate;
      return (request.headers.get("Prefer") ?? "").includes("return=representation")
        ? Response.json([{ id: TARGET_ID }])
        : noContent();
    }),
    rest("GET", "social_posts", () => rows(post)),
    rest("GET", "meta_accounts", (request) =>
      rows(new URL(request.url).searchParams.has("platform") ? pageRow : account)),
    rest("PATCH", "meta_accounts", noContent),
    rest("GET", "meta_connections", () => rows(connection)),
    rest("PATCH", "meta_connections", noContent),
    rest("GET", "meta_credentials", () => rows(credential)),
    rest("POST", "social_post_prepared_media", created),
    rest("POST", "social_publish_attempts", created),
    rest("POST", "activity_logs", created),
    rest("POST", "notifications", created),
    {
      method: "GET",
      url: `${URL_BASE}/storage/v1/object/campaign-assets/${SOURCE_PATH}`,
      respond: () => source ? new Response(new Uint8Array(source)) : storageMissing(),
    },
    { method: "GET", url: `${URL_BASE}/storage/v1/object/social-publishing-media/${PREPARED_PATH}`, respond: storageMissing },
    {
      method: "POST",
      url: `${URL_BASE}/storage/v1/object/social-publishing-media/${PREPARED_PATH}`,
      respond: () => Response.json({ Key: `social-publishing-media/${PREPARED_PATH}`, Id: "e3a19517-c4d6-47f8-b304-9fa0b1c2d3e4" }),
    },
    {
      method: "POST",
      url: `${URL_BASE}/storage/v1/object/sign/social-publishing-media/${PREPARED_PATH}`,
      respond: () => Response.json({ signedURL: `/object/sign/social-publishing-media/${PREPARED_PATH}?token=signed-token` }),
    },
    {
      method: "HEAD",
      url: `${URL_BASE}/storage/v1/object/sign/social-publishing-media/${PREPARED_PATH}`,
      respond: () => new Response(null, { status: 200, headers: { "content-type": "image/jpeg", "content-length": "51234" } }),
    },
    ...(world.graph ?? []),
  ];
}

function graph(method: string, path: string, respond: Route["respond"]): Route {
  return { method, url: `${GRAPH}/${path}`, respond };
}

/** The Graph API's error answer. */
function graphError(status: number, code: number, message: string, type = "OAuthException", subcode?: number) {
  return () =>
    Response.json(
      { error: { message, type, code, ...(subcode === undefined ? {} : { error_subcode: subcode }), fbtrace_id: "AbCdEfGh" } },
      { status },
    );
}

function publishRequest(body: unknown = { target_id: TARGET_ID, worker_id: WORKER_ID }, authorization = "Bearer service-role-key") {
  return new Request(`${URL_BASE}/functions/v1/social-publish-target`, {
    method: "POST",
    headers: { Authorization: authorization, "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

/** Each request as `METHOD url`, with storage and Graph query strings decoded. */
function summary(requests: RecordedRequest[]) {
  return requests.map((r) => `${r.method} ${decodeURIComponent(r.url)}`);
}

function bodyOf(requests: RecordedRequest[], method: string, path: string): unknown[] {
  return requests
    .filter((r) => r.method === method && new URL(r.url).pathname.endsWith(path))
    .map((r): unknown => r.body.startsWith("{") || r.body.startsWith("[") ? JSON.parse(r.body) : r.body);
}

/** A JSON body with its timestamps (which the function takes from the clock) replaced by "<time>". */
function withoutTimes(value: unknown): unknown {
  if (!isRecord(value)) return value;
  return Object.fromEntries(
    Object.entries(value).map(([key, field]) => [
      key,
      typeof field === "string" && /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{3}Z$/.test(field) ? "<time>" : field,
    ]),
  );
}

const READS = [
  `GET ${URL_BASE}/rest/v1/social_post_targets?select=*&id=eq.${TARGET_ID}`,
  `GET ${URL_BASE}/rest/v1/social_posts?select=*&id=eq.${POST_ID}`,
  `GET ${URL_BASE}/rest/v1/meta_accounts?select=*&id=eq.${ACCOUNT_ID}`,
  `GET ${URL_BASE}/rest/v1/meta_connections?select=*&id=eq.${CONNECTION_ID}`,
];

const PREPARE_AND_SIGN = [
  `GET ${URL_BASE}/storage/v1/object/campaign-assets/${SOURCE_PATH}`,
  `GET ${URL_BASE}/storage/v1/object/social-publishing-media/${PREPARED_PATH}`,
  `POST ${URL_BASE}/storage/v1/object/social-publishing-media/${PREPARED_PATH}`,
  `POST ${URL_BASE}/rest/v1/social_post_prepared_media?on_conflict=social_post_id,source_hash`,
  `POST ${URL_BASE}/storage/v1/object/sign/social-publishing-media/${PREPARED_PATH}`,
  `HEAD ${SIGNED_URL}`,
];

const PAGE_CREDENTIAL_READ =
  `GET ${URL_BASE}/rest/v1/meta_credentials?select=token_ciphertext,token_iv,credential_kind,encryption_version&connection_id=eq.${CONNECTION_ID}&meta_account_id=eq.${ACCOUNT_ID}`;

/** What failPermanent writes, in order: the attempt, the failed target, the post read and the notification. */
const FAIL_WRITES = [
  `POST ${URL_BASE}/rest/v1/social_publish_attempts`,
  `PATCH ${URL_BASE}/rest/v1/social_post_targets?id=eq.${TARGET_ID}`,
  `GET ${URL_BASE}/rest/v1/social_posts?select=id,user_id,created_by,team_id&id=eq.${POST_ID}`,
  `POST ${URL_BASE}/rest/v1/notifications`,
];

/** The attempt row, failed target and notification failPermanent writes for `reason`. */
function failedRows(requests: RecordedRequest[], category: string, reason: string, meta: Row = {}) {
  assertEquals(bodyOf(requests, "POST", "/social_publish_attempts").map(withoutTimes), [{
    target_id: TARGET_ID,
    attempt_number: 1,
    completed_at: "<time>",
    outcome: "failed",
    http_status: null,
    meta_error_code: null,
    meta_error_subcode: null,
    message: reason,
    metadata: { category, transient: false },
    ...meta,
  }]);
  assertEquals(bodyOf(requests, "PATCH", "/social_post_targets").at(-1), {
    status: "failed",
    locked_at: null,
    locked_by: null,
    last_error: reason,
  });
  assertEquals(bodyOf(requests, "POST", "/notifications"), [{
    user_id: USER_ID,
    type: "social_post_failed",
    title: "Post failed to publish",
    message: reason,
    data: { social_post_id: POST_ID, target_id: TARGET_ID },
  }]);
}

const facebookPublished: Route[] = [
  graph("POST", `${PAGE_ID}/photos`, () => Response.json({ id: "900000000000001", post_id: `${PAGE_ID}_900000000000002` })),
  graph("GET", `${PAGE_ID}_900000000000002`, () =>
    Response.json({
      permalink_url: `https://www.facebook.com/${PAGE_ID}/posts/900000000000002`,
      id: `${PAGE_ID}_900000000000002`,
    })),
];

Deno.test("social-publish-target: a preflight request gets the CORS headers and nothing is called", async () => {
  const { response, requests } = await fn.call(
    new Request(`${URL_BASE}/functions/v1/social-publish-target`, { method: "OPTIONS" }),
  );
  assertEquals(response.status, 200);
  assertEquals(await response.text(), "ok");
  assertEquals(response.headers.get("Access-Control-Allow-Methods"), "POST, OPTIONS");
  assertEquals(requests, []);
});

Deno.test("social-publish-target: a method other than POST gets 405", async () => {
  const { response, requests } = await fn.call(
    new Request(`${URL_BASE}/functions/v1/social-publish-target`, { method: "GET" }),
  );
  assertEquals(response.status, 405);
  assertEquals(await response.json(), { error: "Method not allowed" });
  assertEquals(requests, []);
});

Deno.test("social-publish-target: callers without the service-role key or internal secret get 401 and nothing runs", async () => {
  const cases: Array<[string, string]> = [
    ["", "Missing Authorization"],
    ["Bearer anon-key", "Publishable/anon keys are not accepted for internal functions"],
    ["Bearer some-user-jwt", "Unauthorized"],
  ];
  for (const [authorization, error] of cases) {
    const { response, requests } = await fn.call(publishRequest(undefined, authorization));
    assertEquals(response.status, 401);
    assertEquals(await response.json(), { error });
    assertEquals(requests, []);
  }
});

Deno.test("social-publish-target: without a target_id it answers 400, also for a body that isn't JSON", async () => {
  for (const body of [JSON.stringify({ worker_id: WORKER_ID }), "not json"]) {
    const { response, requests } = await fn.call(
      new Request(`${URL_BASE}/functions/v1/social-publish-target`, {
        method: "POST",
        headers: { Authorization: "Bearer internal-secret" },
        body,
      }),
    );
    assertEquals(response.status, 400);
    assertEquals(await response.json(), { error: "target_id is required" });
    assertEquals(requests, []);
  }
});

Deno.test("social-publish-target: a missing target or parent post answers 404 and writes nothing", async () => {
  const noTarget = await fn.call(publishRequest(), routes({ target: null }));
  assertEquals(noTarget.response.status, 404);
  assertEquals(await noTarget.response.json(), { error: "Target not found" });
  assertEquals(summary(noTarget.requests), READS.slice(0, 1));

  const noPost = await fn.call(publishRequest(), routes({ post: null }));
  assertEquals(noPost.response.status, 404);
  assertEquals(await noPost.response.json(), { error: "Parent post not found" });
  assertEquals(summary(noPost.requests), READS.slice(0, 2));
});

Deno.test("social-publish-target: a missing account or connection fails the target as not_found", async () => {
  const noAccount = await fn.call(publishRequest(), routes({ account: null }));
  assertEquals(await noAccount.response.json(), {
    failed: true,
    target_id: TARGET_ID,
    reason: "Destination account no longer exists.",
  });
  assertEquals(summary(noAccount.requests), [...READS.slice(0, 3), ...FAIL_WRITES]);
  failedRows(noAccount.requests, "not_found", "Destination account no longer exists.");

  const noConnection = await fn.call(publishRequest(), routes({ connection: null }));
  assertEquals(noConnection.response.status, 200);
  assertEquals(await noConnection.response.json(), {
    failed: true,
    target_id: TARGET_ID,
    reason: "Meta connection is missing.",
  });
  assertEquals(summary(noConnection.requests), [...READS, ...FAIL_WRITES]);
});

Deno.test("social-publish-target: a published or cancelled target is skipped, and one with a Meta id is reconciled", async () => {
  const published = await fn.call(publishRequest(), routes({ target: claimedTarget({ status: "published" }) }));
  assertEquals(await published.response.json(), { skipped: "already_published", target_id: TARGET_ID });
  assertEquals(summary(published.requests), READS);

  const cancelled = await fn.call(publishRequest(), routes({ target: claimedTarget({ status: "cancelled" }) }));
  assertEquals(await cancelled.response.json(), { skipped: "cancelled", target_id: TARGET_ID });
  assertEquals(summary(cancelled.requests), READS);

  const withId = await fn.call(
    publishRequest(),
    routes({ target: claimedTarget({ external_post_id: "post-1", published_at: "2026-11-28T09:00:00Z" }) }),
  );
  assertEquals(await withId.response.json(), { reconciled: "external_post_id_present", target_id: TARGET_ID });
  assertEquals(summary(withId.requests), [...READS, `PATCH ${URL_BASE}/rest/v1/social_post_targets?id=eq.${TARGET_ID}`]);
  assertEquals(bodyOf(withId.requests, "PATCH", "/social_post_targets"), [{
    status: "published",
    published_at: "2026-11-28T09:00:00Z",
    locked_at: null,
    locked_by: null,
    last_error: null,
  }]);
});

Deno.test("social-publish-target: a target not claimed, or claimed by another worker, answers 409 and writes nothing", async () => {
  const unclaimed = await fn.call(publishRequest(), routes({ target: claimedTarget({ status: "scheduled", locked_by: null }) }));
  assertEquals(unclaimed.response.status, 409);
  assertEquals(await unclaimed.response.json(), { error: "Target has not been claimed by a worker" });
  assertEquals(summary(unclaimed.requests), READS);

  const otherWorker = await fn.call(publishRequest(), routes({ target: claimedTarget({ locked_by: "spw:other" }) }));
  assertEquals(otherWorker.response.status, 409);
  assertEquals(await otherWorker.response.json(), { error: "Target is claimed by another worker", claimed_by: "spw:other" });

  // Without a worker_id the function compares the lock with "internal".
  const noWorker = await fn.call(publishRequest({ target_id: TARGET_ID }), routes({}));
  assertEquals(await noWorker.response.json(), { error: "Target is claimed by another worker", claimed_by: WORKER_ID });
});

Deno.test("social-publish-target: an inactive connection marks it for reconnect, fails the account's other pending targets and this one", async () => {
  const { response, requests } = await fn.call(
    publishRequest(),
    routes({ connection: activeConnection({ status: "reconnect_required" }) }),
  );
  assertEquals(await response.json(), { failed: true, target_id: TARGET_ID, reason: "Meta connection is not active." });
  assertEquals(summary(requests), [
    ...READS,
    `PATCH ${URL_BASE}/rest/v1/meta_connections?id=eq.${CONNECTION_ID}`,
    `PATCH ${URL_BASE}/rest/v1/meta_accounts?id=eq.${ACCOUNT_ID}`,
    `PATCH ${URL_BASE}/rest/v1/social_post_targets?meta_account_id=eq.${ACCOUNT_ID}&id=neq.${TARGET_ID}&status=in.(scheduled,retry_wait,publishing)`,
    ...FAIL_WRITES,
  ]);
  assertEquals(bodyOf(requests, "PATCH", "/meta_connections"), [{ status: "reconnect_required" }]);
  assertEquals(bodyOf(requests, "PATCH", "/meta_accounts"), [{ status: "permission_missing", can_publish: false }]);
  assertEquals(bodyOf(requests, "PATCH", "/social_post_targets")[0], {
    status: "failed",
    last_error: "Meta connection is not active.",
    locked_at: null,
    locked_by: null,
  });
  failedRows(requests, "reconnect_required", "Meta connection is not active.");
});

Deno.test("social-publish-target: an account that can't publish, or a post without media, fails before preparing the image", async () => {
  for (const account of [facebookPage({ can_publish: false }), facebookPage({ is_selected: false }), facebookPage({ status: "revoked" })]) {
    const { response, requests } = await fn.call(publishRequest(), routes({ account }));
    assertEquals(await response.json(), {
      failed: true,
      target_id: TARGET_ID,
      reason: 'Account "Example Bakery" cannot publish.',
    });
    assertEquals(summary(requests), [...READS, ...FAIL_WRITES]);
    failedRows(requests, "permission_missing", 'Account "Example Bakery" cannot publish.');
  }

  for (const post of [scheduledPost({ campaign_asset_image_id: null }), scheduledPost({ media_path: "" })]) {
    const { response, requests } = await fn.call(publishRequest(), routes({ post }));
    assertEquals(await response.json(), { failed: true, target_id: TARGET_ID, reason: "Post is missing its media reference." });
    assertEquals(summary(requests), [...READS, ...FAIL_WRITES]);
  }
});

Deno.test("social-publish-target: a Facebook Page post publishes the prepared image's signed URL and records the outcome", async () => {
  const { response, requests, logs } = await fn.call(publishRequest(), routes({ graph: facebookPublished }));
  assertEquals(response.status, 200);
  assertEquals(await response.json(), {
    published: true,
    target_id: TARGET_ID,
    external_id: `${PAGE_ID}_900000000000002`,
  });
  assertEquals(summary(requests), [
    ...READS,
    ...PREPARE_AND_SIGN,
    PAGE_CREDENTIAL_READ,
    `POST ${GRAPH}/${PAGE_ID}/photos`,
    `GET ${GRAPH}/${PAGE_ID}_900000000000002?fields=permalink_url`,
    `POST ${URL_BASE}/rest/v1/social_publish_attempts`,
    `PATCH ${URL_BASE}/rest/v1/social_post_targets?id=eq.${TARGET_ID}&status=eq.publishing&select=id`,
    `POST ${URL_BASE}/rest/v1/activity_logs`,
    `POST ${URL_BASE}/rest/v1/notifications`,
  ]);
  assertEquals(logs, []);

  const graphCalls = requests.filter((r) => r.url.startsWith(GRAPH));
  assertEquals(graphCalls.map((r) => r.headers.authorization), [`Bearer ${PAGE_TOKEN}`, `Bearer ${PAGE_TOKEN}`]);
  assertEquals(Object.fromEntries(new URLSearchParams(graphCalls[0]?.body)), {
    url: SIGNED_URL,
    caption: "Launch day #spring",
    published: "true",
  });

  const preparedRows = bodyOf(requests, "POST", "/social_post_prepared_media").map(withoutTimes);
  const byteSize = isRecord(preparedRows[0]) ? preparedRows[0].byte_size : undefined;
  assert(typeof byteSize === "number" && byteSize > 0, `byte_size ${String(byteSize)}`);
  assertEquals(preparedRows.map((row) => isRecord(row) ? { ...row, byte_size: "<size>" } : row), [{
    social_post_id: POST_ID,
    source_image_id: IMAGE_ID,
    source_hash: SOURCE_HASH,
    bucket: "social-publishing-media",
    path: PREPARED_PATH,
    mime_type: "image/jpeg",
    width: 1024,
    height: 1024,
    byte_size: "<size>",
    ai_generated: true,
    retention_until: "<time>",
  }]);
  assertEquals(bodyOf(requests, "POST", "/social_publish_attempts").map(withoutTimes), [{
    target_id: TARGET_ID,
    attempt_number: 1,
    completed_at: "<time>",
    outcome: "succeeded",
    http_status: 200,
    meta_error_code: null,
    meta_error_subcode: null,
    message: "Facebook publish succeeded",
    metadata: { category: "unknown", transient: false },
  }]);
  assertEquals(bodyOf(requests, "PATCH", "/social_post_targets").map(withoutTimes), [{
    status: "published",
    published_at: "<time>",
    external_post_id: `${PAGE_ID}_900000000000002`,
    external_permalink: `https://www.facebook.com/${PAGE_ID}/posts/900000000000002`,
    locked_at: null,
    locked_by: null,
    last_error: null,
  }]);
  assertEquals(bodyOf(requests, "POST", "/activity_logs"), [{
    actor_user_id: USER_ID,
    entity_type: "social_post_target",
    entity_id: TARGET_ID,
    action: "published",
    metadata: { platform: "facebook_page", account: "Example Bakery", has_permalink: true, social_post_id: POST_ID },
  }]);
  assertEquals(bodyOf(requests, "POST", "/notifications"), [{
    user_id: USER_ID,
    type: "social_post_published",
    title: "Published to Facebook",
    message: "Your post published to Example Bakery.",
    data: {
      social_post_id: POST_ID,
      target_id: TARGET_ID,
      permalink: `https://www.facebook.com/${PAGE_ID}/posts/900000000000002`,
    },
  }]);
});

Deno.test("social-publish-target: without the ANALYZE task the permalink isn't looked up, and a caption override is posted", async () => {
  const { response, requests } = await fn.call(
    publishRequest(),
    routes({
      account: facebookPage({ tasks: ["CREATE_CONTENT"] }),
      target: claimedTarget({ caption_override: "Page-only caption" }),
      graph: facebookPublished.slice(0, 1),
    }),
  );
  assertEquals(await response.json(), { published: true, target_id: TARGET_ID, external_id: `${PAGE_ID}_900000000000002` });
  const graphCalls = requests.filter((r) => r.url.startsWith(GRAPH));
  assertEquals(summary(graphCalls), [`POST ${GRAPH}/${PAGE_ID}/photos`]);
  assertEquals(new URLSearchParams(graphCalls[0]?.body).get("caption"), "Page-only caption");
  const published = bodyOf(requests, "PATCH", "/social_post_targets")[0];
  assertEquals(isRecord(published) ? published.external_permalink : published, null);
});

Deno.test("social-publish-target: a publish that finds the row no longer publishing warns and still logs and notifies", async () => {
  const notPublishing: Route = rest("PATCH", "social_post_targets", () => Response.json([]));
  const { response, requests, logs } = await fn.call(publishRequest(), [notPublishing, ...routes({ graph: facebookPublished })]);
  assertEquals(await response.json(), { published: true, target_id: TARGET_ID, external_id: `${PAGE_ID}_900000000000002` });
  assertEquals(logs, [{
    level: "warn",
    args: [`[social-publish-target] markPublished no-op for ${TARGET_ID} — row not in publishing state`],
  }]);
  assertEquals(summary(requests).slice(-2), [`POST ${URL_BASE}/rest/v1/activity_logs`, `POST ${URL_BASE}/rest/v1/notifications`]);
});

Deno.test("social-publish-target: an Instagram post creates a container with the Page's token, saves its id, polls, publishes and records it", async () => {
  const CONTAINER_ID = "17900000000000001";
  const MEDIA_ID = "17900000000000002";
  const { response, requests } = await fn.call(
    publishRequest(),
    routes({
      account: instagramAccount(),
      target: claimedTarget({ platform: "instagram" }),
      graph: [
        graph("POST", `${IG_USER_ID}/media`, () => Response.json({ id: CONTAINER_ID })),
        graph("GET", CONTAINER_ID, () => Response.json({ status_code: "FINISHED", status: "Finished: Media has been uploaded", id: CONTAINER_ID })),
        graph("POST", `${IG_USER_ID}/media_publish`, () => Response.json({ id: MEDIA_ID })),
        graph("GET", MEDIA_ID, () => Response.json({ permalink: "https://www.instagram.com/p/AbCdEf/", id: MEDIA_ID })),
      ],
    }),
  );
  assertEquals(await response.json(), { published: true, target_id: TARGET_ID, external_id: MEDIA_ID });
  assertEquals(summary(requests), [
    ...READS,
    ...PREPARE_AND_SIGN,
    `GET ${URL_BASE}/rest/v1/meta_accounts?select=id,external_account_id&connection_id=eq.${CONNECTION_ID}&platform=eq.facebook_page&external_account_id=eq.${PAGE_ID}`,
    `GET ${URL_BASE}/rest/v1/meta_credentials?select=token_ciphertext,token_iv,credential_kind,encryption_version&connection_id=eq.${CONNECTION_ID}&meta_account_id=eq.${PAGE_ACCOUNT_ID}`,
    `POST ${GRAPH}/${IG_USER_ID}/media`,
    `PATCH ${URL_BASE}/rest/v1/social_post_targets?id=eq.${TARGET_ID}`,
    `GET ${GRAPH}/${CONTAINER_ID}?fields=status_code,status`,
    `POST ${GRAPH}/${IG_USER_ID}/media_publish`,
    `GET ${GRAPH}/${MEDIA_ID}?fields=permalink`,
    `POST ${URL_BASE}/rest/v1/social_publish_attempts`,
    `PATCH ${URL_BASE}/rest/v1/social_post_targets?id=eq.${TARGET_ID}&status=eq.publishing&select=id`,
    `POST ${URL_BASE}/rest/v1/activity_logs`,
    `POST ${URL_BASE}/rest/v1/notifications`,
  ]);
  const graphCalls = requests.filter((r) => r.url.startsWith(GRAPH));
  assertEquals(graphCalls.map((r) => r.headers.authorization), graphCalls.map(() => `Bearer ${PAGE_TOKEN}`));
  assertEquals(Object.fromEntries(new URLSearchParams(graphCalls[0]?.body)), { image_url: SIGNED_URL, caption: "Launch day #spring" });
  assertEquals(Object.fromEntries(new URLSearchParams(graphCalls[2]?.body)), { creation_id: CONTAINER_ID });
  assertEquals(bodyOf(requests, "PATCH", "/social_post_targets")[0], { instagram_container_id: CONTAINER_ID });
  const attempt = bodyOf(requests, "POST", "/social_publish_attempts")[0];
  assertEquals(isRecord(attempt) ? [attempt.outcome, attempt.message] : attempt, ["succeeded", "Instagram publish succeeded"]);
  const notification = bodyOf(requests, "POST", "/notifications")[0];
  assertEquals(isRecord(notification) ? notification.title : notification, "Published to Instagram");
});

Deno.test("social-publish-target: an Instagram retry reuses the saved container instead of creating another", async () => {
  const { response, requests } = await fn.call(
    publishRequest(),
    routes({
      account: instagramAccount(),
      target: claimedTarget({ platform: "instagram", instagram_container_id: "17900000000000009" }),
      graph: [
        graph("GET", "17900000000000009", () => Response.json({ status_code: "FINISHED", id: "17900000000000009" })),
        graph("POST", `${IG_USER_ID}/media_publish`, () => Response.json({ id: "17900000000000010" })),
        graph("GET", "17900000000000010", () => Response.json({ id: "17900000000000010" })),
      ],
    }),
  );
  assertEquals(await response.json(), { published: true, target_id: TARGET_ID, external_id: "17900000000000010" });
  assertEquals(summary(requests.filter((r) => r.url.startsWith(GRAPH))), [
    `GET ${GRAPH}/17900000000000009?fields=status_code,status`,
    `POST ${GRAPH}/${IG_USER_ID}/media_publish`,
    `GET ${GRAPH}/17900000000000010?fields=permalink`,
  ]);
});

Deno.test("social-publish-target: Instagram's container ERROR or EXPIRED fails the target as invalid_media", async () => {
  for (const [status, reason] of [
    ["ERROR", "Instagram rejected the media container."],
    ["EXPIRED", "Instagram media container expired before publish."],
  ]) {
    const { response, requests } = await fn.call(
      publishRequest(),
      routes({
        account: instagramAccount(),
        target: claimedTarget({ platform: "instagram", instagram_container_id: "17900000000000009" }),
        graph: [graph("GET", "17900000000000009", () => Response.json({ status_code: status, id: "17900000000000009" }))],
      }),
    );
    assertEquals(await response.json(), { failed: true, target_id: TARGET_ID, reason });
    failedRows(requests, "invalid_media", reason);
  }
});

Deno.test("social-publish-target: Instagram without a container id schedules a retry; one whose id can't be saved never polls", async () => {
  const noId = await fn.call(
    publishRequest(),
    routes({
      account: instagramAccount(),
      target: claimedTarget({ platform: "instagram" }),
      graph: [graph("POST", `${IG_USER_ID}/media`, () => Response.json({}))],
    }),
  );
  const noIdAnswer: unknown = await noId.response.json();
  assertEquals(isRecord(noIdAnswer) ? [noIdAnswer.retry_scheduled, noIdAnswer.target_id] : noIdAnswer, [true, TARGET_ID]);
  assertEquals(
    bodyOf(noId.requests, "PATCH", "/social_post_targets").map(withoutTimes),
    [{ status: "retry_wait", next_attempt_at: "<time>", locked_at: null, locked_by: null, last_error: "Instagram did not return a container id." }],
  );

  const unsaved = await fn.call(
    publishRequest(),
    routes({
      account: instagramAccount(),
      target: claimedTarget({ platform: "instagram" }),
      containerUpdate: Response.json(
        { code: "42501", details: null, hint: null, message: "permission denied for table social_post_targets" },
        { status: 403 },
      ),
      graph: [graph("POST", `${IG_USER_ID}/media`, () => Response.json({ id: "17900000000000001" }))],
    }),
  );
  assertEquals(summary(unsaved.requests.filter((r) => r.url.startsWith(GRAPH))), [`POST ${GRAPH}/${IG_USER_ID}/media`]);
  const retry = bodyOf(unsaved.requests, "PATCH", "/social_post_targets").at(-1);
  assertEquals(
    isRecord(retry) ? retry.last_error : retry,
    "Could not persist Instagram container id: permission denied for table social_post_targets",
  );
});

Deno.test("social-publish-target: an Instagram account without a linked Page, or whose Page row is gone, fails as permission_missing", async () => {
  const unlinked = await fn.call(
    publishRequest(),
    routes({ account: instagramAccount({ facebook_page_id: null }), target: claimedTarget({ platform: "instagram" }) }),
  );
  assertEquals(await unlinked.response.json(), {
    failed: true,
    target_id: TARGET_ID,
    reason: "Instagram account has no linked Facebook Page.",
  });
  failedRows(unlinked.requests, "permission_missing", "Instagram account has no linked Facebook Page.");

  const noPage = await fn.call(
    publishRequest(),
    routes({ account: instagramAccount(), target: claimedTarget({ platform: "instagram" }), pageRow: null }),
  );
  assertEquals(await noPage.response.json(), {
    failed: true,
    target_id: TARGET_ID,
    reason: "Linked Facebook Page credential missing.",
  });
});

Deno.test("social-publish-target: an Instagram caption over 2200 characters or 30 hashtags fails before any Graph call", async () => {
  const tooLong = "a".repeat(2201);
  const tooManyTags = Array.from({ length: 31 }, (_, i) => `#tag${i}`).join(" ");
  for (const [caption, reason] of [
    [tooLong, "Instagram caption exceeds 2200 chars."],
    [tooManyTags, "Instagram allows at most 30 hashtags."],
  ]) {
    const { response, requests } = await fn.call(
      publishRequest(),
      routes({ account: instagramAccount(), target: claimedTarget({ platform: "instagram", caption_override: caption }) }),
    );
    assertEquals(await response.json(), { failed: true, target_id: TARGET_ID, reason });
    assertEquals(requests.filter((r) => r.url.startsWith(GRAPH)), []);
    failedRows(requests, "invalid_content", reason);
  }
});

Deno.test("social-publish-target: a missing or undecryptable credential marks the connection for reconnect", async () => {
  const missing = await fn.call(publishRequest(), routes({ credential: null }));
  assertEquals(await missing.response.json(), {
    failed: true,
    target_id: TARGET_ID,
    reason: "Meta credential missing — reconnect required.",
  });
  assertEquals(summary(missing.requests).slice(READS.length + PREPARE_AND_SIGN.length + 1, -4), [
    `PATCH ${URL_BASE}/rest/v1/meta_connections?id=eq.${CONNECTION_ID}`,
    `PATCH ${URL_BASE}/rest/v1/meta_accounts?id=eq.${ACCOUNT_ID}`,
    `PATCH ${URL_BASE}/rest/v1/social_post_targets?meta_account_id=eq.${ACCOUNT_ID}&id=neq.${TARGET_ID}&status=in.(scheduled,retry_wait,publishing)`,
  ]);

  const garbled = await fn.call(
    publishRequest(),
    routes({ credential: { token_ciphertext: btoa("not the ciphertext"), token_iv: pageCredential.iv } }),
  );
  assertEquals(await garbled.response.json(), {
    failed: true,
    target_id: TARGET_ID,
    reason: "Could not decrypt Meta credential.",
  });
  failedRows(garbled.requests, "reconnect_required", "Could not decrypt Meta credential.");
});

// storage-js reads no error body for a download, so the reason names the Response object: "({})".
Deno.test("social-publish-target: a source image storage can't read schedules a retry; an unsupported one fails", async () => {
  const unreadable = await fn.call(publishRequest(), routes({ source: null }));
  const answer: unknown = await unreadable.response.json();
  assertEquals(isRecord(answer) ? Object.keys(answer) : answer, ["retry_scheduled", "target_id", "next_attempt_at"]);
  assertEquals(summary(unreadable.requests), [
    ...READS,
    `GET ${URL_BASE}/storage/v1/object/campaign-assets/${SOURCE_PATH}`,
    `POST ${URL_BASE}/rest/v1/social_publish_attempts`,
    `PATCH ${URL_BASE}/rest/v1/social_post_targets?id=eq.${TARGET_ID}`,
  ]);
  assertEquals(bodyOf(unreadable.requests, "POST", "/social_publish_attempts").map(withoutTimes), [{
    target_id: TARGET_ID,
    attempt_number: 1,
    completed_at: "<time>",
    outcome: "retry",
    http_status: null,
    meta_error_code: null,
    meta_error_subcode: null,
    message: "Could not read source image ({})",
    metadata: { category: "server_error", transient: true },
  }]);
  const retry = bodyOf(unreadable.requests, "PATCH", "/social_post_targets")[0];
  assertEquals(withoutTimes(retry), {
    status: "retry_wait",
    next_attempt_at: "<time>",
    locked_at: null,
    locked_by: null,
    last_error: "Could not read source image ({})",
  });
  // The first retry waits computeBackoff(1): 60s plus up to 25% jitter.
  const wait = isRecord(retry) && typeof retry.next_attempt_at === "string"
    ? Date.parse(retry.next_attempt_at) - Date.now()
    : NaN;
  assert(wait > 55_000 && wait <= 75_000, `waits ${wait}ms`);

  const gif = new Uint8Array([...new TextEncoder().encode("GIF89a"), 1, 0, 1, 0, 0, 0]);
  const unsupported = await fn.call(publishRequest(), routes({ source: gif }));
  const reason = "Animated images are not supported for Instagram/Facebook single-image posts.";
  assertEquals(await unsupported.response.json(), { failed: true, target_id: TARGET_ID, reason });
  failedRows(unsupported.requests, "invalid_media", reason);
});

Deno.test("social-publish-target: a retry on the last allowed attempt fails the target instead", async () => {
  const { response, requests } = await fn.call(
    publishRequest(),
    routes({ source: null, target: claimedTarget({ attempt_count: 5, max_attempts: 5 }) }),
  );
  const reason = "Could not read source image ({}) (max attempts reached)";
  assertEquals(await response.json(), { failed: true, target_id: TARGET_ID, reason });
  failedRows(requests, "server_error", reason, { attempt_number: 5 });
});

Deno.test("social-publish-target: a prepared-media row or signed URL that fails schedules a retry before any Graph call", async () => {
  const rowFails = rest("POST", "social_post_prepared_media", () =>
    Response.json({ code: "23503", details: "Key is not present.", hint: null, message: "insert violates foreign key" }, {
      status: 409,
    }));
  const noRow = await fn.call(publishRequest(), [rowFails, ...routes({})]);
  const noRowRetry = bodyOf(noRow.requests, "PATCH", "/social_post_targets")[0];
  assertEquals(
    isRecord(noRowRetry) ? [noRowRetry.status, noRowRetry.last_error] : noRowRetry,
    ["retry_wait", "Could not persist prepared media record: insert violates foreign key"],
  );
  assertEquals(noRow.requests.filter((r) => r.url.includes("/object/sign/")), []);

  const headFails: Route = {
    method: "HEAD",
    url: `${URL_BASE}/storage/v1/object/sign/social-publishing-media/${PREPARED_PATH}`,
    respond: () => new Response(null, { status: 403 }),
  };
  const unsigned = await fn.call(publishRequest(), [headFails, ...routes({})]);
  const unsignedRetry = bodyOf(unsigned.requests, "PATCH", "/social_post_targets")[0];
  assertEquals(
    isRecord(unsignedRetry) ? [unsignedRetry.status, unsignedRetry.last_error] : unsignedRetry,
    ["retry_wait", "Signed URL verification failed: Signed URL HEAD returned 403"],
  );
  assertEquals(unsigned.requests.filter((r) => r.url.startsWith(GRAPH) || r.url.includes("/meta_credentials")), []);
});

Deno.test("social-publish-target: a Graph OAuth error marks the connection for reconnect with Meta's codes recorded", async () => {
  const { response, requests } = await fn.call(
    publishRequest(),
    routes({ graph: [graph("POST", `${PAGE_ID}/photos`, graphError(400, 190, "Error validating access token", "OAuthException", 463))] }),
  );
  assertEquals(await response.json(), { failed: true, target_id: TARGET_ID, reason: "Meta connection needs to be reconnected." });
  failedRows(requests, "reconnect_required", "Meta connection needs to be reconnected.", {
    http_status: 400,
    meta_error_code: 190,
    meta_error_subcode: 463,
  });
  assertEquals(bodyOf(requests, "PATCH", "/meta_connections"), [{ status: "reconnect_required" }]);
});

Deno.test("social-publish-target: a Graph permission error stops the account publishing and fails the target", async () => {
  const { response, requests } = await fn.call(
    publishRequest(),
    routes({ graph: [graph("POST", `${PAGE_ID}/photos`, graphError(403, 200, "Permissions error"))] }),
  );
  assertEquals(await response.json(), { failed: true, target_id: TARGET_ID, reason: "Meta permission missing for this destination." });
  assertEquals(bodyOf(requests, "PATCH", "/meta_accounts"), [{ can_publish: false }]);
  assertEquals(requests.filter((r) => r.url.includes("/meta_connections") && r.method === "PATCH"), []);
  failedRows(requests, "permission_missing", "Meta permission missing for this destination.", {
    http_status: 403,
    meta_error_code: 200,
  });
});

Deno.test("social-publish-target: a Graph server error or rate limit schedules a retry; a content error fails with Meta's message", async () => {
  for (const [respond, category, message, code] of [
    [graphError(500, 2, "An unexpected error has occurred.", "OAuthException"), "server_error", "Meta server error. Will retry.", 2],
    [graphError(400, 4, "Application request limit reached", "OAuthException"), "rate_limited", "Meta rate limit reached. Will retry.", 4],
  ] as const) {
    const { response, requests } = await fn.call(publishRequest(), routes({ graph: [graph("POST", `${PAGE_ID}/photos`, respond)] }));
    const answer: unknown = await response.json();
    assertEquals(isRecord(answer) ? answer.retry_scheduled : answer, true);
    const attempt = bodyOf(requests, "POST", "/social_publish_attempts")[0];
    assertEquals(
      isRecord(attempt) ? [attempt.outcome, attempt.message, attempt.meta_error_code, attempt.metadata] : attempt,
      ["retry", message, code, { category, transient: true }],
    );
  }

  const rejected = await fn.call(
    publishRequest(),
    routes({ graph: [graph("POST", `${PAGE_ID}/photos`, graphError(400, 1, "Invalid parameter", "GraphMethodException"))] }),
  );
  assertEquals(await rejected.response.json(), {
    failed: true,
    target_id: TARGET_ID,
    reason: "GraphMethodException: Invalid parameter",
  });
  failedRows(rejected.requests, "invalid_content", "GraphMethodException: Invalid parameter", {
    http_status: 400,
    meta_error_code: 1,
  });
});

Deno.test("social-publish-target: without the Meta settings it answers 500 with the missing names, after preparing the image", async () => {
  const unconfigured = await loadFunction("social-publish-target", {
    SUPABASE_URL: URL_BASE,
    SUPABASE_SERVICE_ROLE_KEY: "service-role-key",
  });
  const { response, requests, logs } = await unconfigured.call(publishRequest(), routes({}));
  const details = "Meta configuration missing: META_APP_ID, META_APP_SECRET, META_OAUTH_REDIRECT_URI, APP_URL, META_TOKEN_ENCRYPTION_KEY";
  assertEquals(response.status, 500);
  assertEquals(await response.json(), { error: "Unexpected server error", details });
  assertEquals(summary(requests), [...READS, ...PREPARE_AND_SIGN]);
  assertEquals(logs, [{ level: "error", args: ["social-publish-target unhandled:", details] }]);
});

Deno.test("social-publish-target: an attempt row that fails to insert is logged, unless it is the duplicate of one already recorded", async () => {
  for (const [code, logged] of [["23505", false], ["42501", true]] as const) {
    const attemptFails = rest("POST", "social_publish_attempts", () =>
      Response.json({ code, details: null, hint: null, message: "attempt insert failed" }, { status: 409 }));
    const { response, logs } = await fn.call(publishRequest(), [attemptFails, ...routes({ account: null })]);
    assertEquals(response.status, 200);
    assertEquals(logs, logged ? [{ level: "error", args: ["attempt log failed", "attempt insert failed"] }] : []);
  }
});

Deno.test("social-publish-target: the token never reaches a log line or the answer, but Meta's message is passed through as it is", async () => {
  const { response, logs } = await fn.call(
    publishRequest(),
    routes({ graph: [graph("POST", `${PAGE_ID}/photos`, graphError(400, 1, `bad url ${SIGNED_URL}`, "GraphMethodException"))] }),
  );
  const text = await response.text();
  assertMatch(text, /"failed":true/);
  assert(!text.includes(PAGE_TOKEN));
  assertEquals(logs, []);
  // sanitizeUpstreamMessage strips access tokens only, so a signed URL Meta quotes back reaches the answer and the target's last_error.
  assert(text.includes("signed-token"));
});
