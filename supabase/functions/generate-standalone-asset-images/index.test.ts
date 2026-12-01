// Pins what generate-standalone-asset-images does today: only POST with a
// Bearer token gets in; the service-role key or internal secret is an
// internal call, proven by a standalone_asset_image job for the asset's
// owner, and anything else must be the asset's signed-in owner; it needs a
// uuid standalone_asset_id; it fulfils the asset's queued image rows (all, or
// only_index's), skipping completed ones unless targeted; for each it asks
// Leonardo for a generation, polls it, downloads the image and stores it in
// ai-chat-files under the owner; a failed image is marked failed and logged;
// it answers 500 when every image failed, and records the error on the job
// when it throws. The auth server, the database, storage and Leonardo are
// faked at fetch, behind the real Supabase client. The function waits on
// timers between polls and images, so each call runs on a fake clock that
// jumps to the next timer.

import { assertEquals } from "https://deno.land/std@0.224.0/assert/mod.ts";
import { FakeTime } from "https://deno.land/std@0.224.0/testing/time.ts";
import { type LoadedFunction, loadFunction, type RecordedRequest, type Route } from "../_shared/testing/functionHarness.ts";

const URL_BASE = "https://project.example";
const LEONARDO = "https://cloud.leonardo.ai/api/rest";
const CDN = "https://cdn.leonardo.ai/users/leonardo-user/generations";
const ENV = {
  SUPABASE_URL: URL_BASE,
  SUPABASE_ANON_KEY: "anon-key",
  SUPABASE_SERVICE_ROLE_KEY: "service-role-key",
  INTERNAL_FUNCTION_SECRET: "internal-secret",
  LEONARDO_API_KEY: "leonardo-key",
};

const OWNER_ID = "6d7e8f90-a1b2-4c34-95e6-f7a8b9c0d1e2";
const OTHER_USER_ID = "7e8f90a1-b2c3-4d45-a6f7-a8b9c0d1e2f3";
const ASSET_ID = "8f90a1b2-c3d4-4e56-b7a8-b9c0d1e2f3a4";
const JOB_ID = "90a1b2c3-d4e5-4f67-88b9-c0d1e2f3a4b5";
const IMAGE_0 = "a1b2c3d4-e5f6-4078-99c0-d1e2f3a4b5c6";
const IMAGE_1 = "b2c3d4e5-f607-4189-a0d1-e2f3a4b5c6d7";
const STYLE_ID = "7f3a9c2e-1d4b-4e8f-a6c5-3b2d1e0f9a8c";
const DEFAULT_STYLE_ID = "111dc692-d470-4eec-b791-3475abac4c46";
const START = Date.UTC(2026, 10, 29, 10, 0, 0);

const fn = await loadFunction("generate-standalone-asset-images", ENV);

type Row = Record<string, unknown>;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

function imagesRequest(body: unknown, authorization: string | null = "Bearer service-role-key", method = "POST") {
  const headers = new Headers({ "Content-Type": "application/json" });
  if (authorization !== null) headers.set("Authorization", authorization);
  return new Request(`${URL_BASE}/functions/v1/generate-standalone-asset-images`, {
    method,
    headers,
    body: method === "GET" ? undefined : typeof body === "string" ? body : JSON.stringify(body),
  });
}

/** GoTrue's GET /auth/v1/user answer for a valid access token of `id`. */
function signedIn(id: string): Route {
  return {
    method: "GET",
    url: `${URL_BASE}/auth/v1/user`,
    respond: () =>
      Response.json({
        id,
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
}

const noContent = () => new Response(null, { status: 204 });
const created = () => new Response(null, { status: 201 });

function rest(method: string, table: string, respond: Route["respond"]): Route {
  return { method, url: `${URL_BASE}/rest/v1/${table}`, respond };
}

function imageRow(id: string, variation: number, overrides: Row = {}): Row {
  return { id, variation_index: variation, prompt: `Croissant flat lay, variation ${String(variation)}`, status: "queued", file_path: null, ...overrides };
}

const JOB = { id: JOB_ID, user_id: OWNER_ID, job_type: "standalone_asset_image", payload: { standalone_asset_id: ASSET_ID } };

/** Leonardo's documented answer to POST /v2/generations. The function reads no id from it. */
function v2Create(n: number) {
  return Response.json({ generate: { generationId: `gen-${String(n)}`, cost: { amount: 8 } } });
}

/**
 * Synthetic: the legacy `sdGenerationJob` envelope, which Leonardo's v2 create
 * doesn't answer with. Only the cases past the create use it, so they reach
 * the poll, download and upload code the real answer never gets to.
 */
const SYNTHETIC_CREATE: World = { create: Array.from({ length: 6 }, () => (n: number) => Response.json({ sdGenerationJob: { generationId: `gen-${String(n)}`, apiCreditCost: 8 } })) };

/**
 * Synthetic: Leonardo's poll answer for a generation in the given state, in
 * the shape its v1 lookup documents (`generations_by_pk`). No answer for the
 * GET /v2/generations/:id the function polls is verified.
 */
function generation(id: string, status: string, urls: string[] = []) {
  return Response.json({
    generations_by_pk: {
      id,
      status,
      prompt: "faked",
      modelId: "gemini-2.5-flash-image",
      createdAt: "2026-11-29T10:00:00.000Z",
      generated_images: urls.map((url, i) => ({ id: `${id}-image-${String(i)}`, url, nsfw: false, likeCount: 0 })),
    },
  });
}

interface World {
  /** The asset, or null when there is none. */
  asset?: Row | null;
  /** The job row the internal call names, or null when there is none. */
  job?: Row | null;
  /** The asset's image rows; the list read filters them by only_index. */
  images?: Row[];
  /** app_settings' leonardo_style_id row, or null when it is missing. */
  styleSetting?: Row | null;
  /** Leonardo's answer to each generation request, in order; the default is its real v2 answer, `{ generate: { generationId } }`. */
  create?: ((n: number) => Response)[];
  /** Leonardo's answer to each poll, in order; the default answers COMPLETE with one PNG. */
  poll?: ((generationId: string) => Response)[];
  /** Storage's answer to an upload; the default stores it. */
  upload?: (path: string) => Response;
}

const IMAGE_BYTES = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 1, 2, 3, 4]);

/**
 * The auth server, database, storage and Leonardo as they answer the
 * function: reads give the world's rows (a maybeSingle() GET reads a list),
 * writes succeed, each generation completes on its first poll with one PNG
 * on Leonardo's CDN, the download serves PNG bytes and every upload is stored.
 */
function routes(world: World = {}, caller = OWNER_ID): Route[] {
  const asset = world.asset === undefined ? { id: ASSET_ID, user_id: OWNER_ID, asset_type: "image_prompts", status: "ready" } : world.asset;
  const job = world.job === undefined ? JOB : world.job;
  const images = world.images ?? [imageRow(IMAGE_0, 0)];
  const styleSetting = world.styleSetting === undefined ? { value: STYLE_ID } : world.styleSetting;
  let creates = 0;
  let polls = 0;
  const leonardo: Route[] = [{
    method: "POST",
    url: `${LEONARDO}/v2/generations`,
    respond: () => {
      creates += 1;
      const answer = world.create?.[creates - 1];
      return answer ? answer(creates) : v2Create(creates);
    },
  }];
  for (let i = 1; i <= 6; i++) {
    leonardo.push({
      method: "GET",
      url: `${LEONARDO}/v2/generations/gen-${String(i)}`,
      respond: () => {
        polls += 1;
        const answer = world.poll?.[Math.min(polls, world.poll.length) - 1];
        return answer ? answer(`gen-${String(i)}`) : generation(`gen-${String(i)}`, "COMPLETE", [`${CDN}/gen-${String(i)}/image.png`]);
      },
    });
    leonardo.push({
      method: "GET",
      url: `${CDN}/gen-${String(i)}/image.png`,
      respond: () => new Response(IMAGE_BYTES, { headers: { "content-type": "image/png" } }),
    });
    leonardo.push({
      method: "GET",
      url: `${CDN}/gen-${String(i)}/image.jpg`,
      respond: () => new Response(IMAGE_BYTES, { headers: { "content-type": "image/jpeg" } }),
    });
  }
  return [
    signedIn(caller),
    rest("GET", "standalone_assets", () => Response.json(asset ? [asset] : [])),
    rest("GET", "automation_jobs", () => Response.json(job ? [job] : [])),
    rest("PATCH", "automation_jobs", noContent),
    rest("GET", "standalone_asset_images", (request) => {
      const only = new URL(request.url).searchParams.get("variation_index");
      return Response.json(images.filter((image) => only === null || `eq.${String(image["variation_index"])}` === only));
    }),
    rest("PATCH", "standalone_asset_images", noContent),
    rest("GET", "app_settings", () => Response.json(styleSetting ? [styleSetting] : [])),
    rest("POST", "generation_logs", created),
    ...leonardo,
    ...uploadRoutes(world),
  ];
}

/** Storage upload routes for each variation and time the tests reach. */
function uploadRoutes(world: World): Route[] {
  const out: Route[] = [];
  for (let variation = 0; variation < 4; variation++) {
    for (let step = 0; step < 12; step++) {
      for (const extension of ["png", "jpg"]) {
        const path = storagePath(variation, START + step * 1500, extension);
        out.push({
          method: "POST",
          url: `${URL_BASE}/storage/v1/object/ai-chat-files/${path}`,
          respond: () =>
            world.upload ? world.upload(path) : Response.json({ Key: `ai-chat-files/${path}`, Id: "c3d4e5f6-0718-429a-b1e2-f3a4b5c6d7e8" }),
        });
      }
    }
  }
  return out;
}

function storagePath(variation: number, at: number, extension = "png") {
  return `${OWNER_ID}/standalone-assets/${ASSET_ID}/v${String(variation)}-${String(at)}.${extension}`;
}

const realSetTimeout = globalThis.setTimeout;

/** Runs one call with the clock at START, jumping to each timer the function waits on once the work before it has run. */
async function run(request: Request, world: Route[] = routes(), loaded: LoadedFunction = fn) {
  const time = new FakeTime(START);
  try {
    const result = loaded.call(request, world);
    const finished = result.then(() => "finished" as const);
    for (let steps = 0; steps <= 10_000; steps++) {
      const waited = new Promise<"waiting">((resolve) => realSetTimeout(() => { resolve("waiting"); }, 0));
      if (await Promise.race([finished, waited]) === "finished") return await result;
      await time.nextAsync();
    }
    throw new Error("the call did not settle");
  } finally {
    time.restore();
  }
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

function imageUpdates(requests: RecordedRequest[]) {
  return find(requests, "PATCH", `${URL_BASE}/rest/v1/standalone_asset_images`).map((r) => [
    decodeURIComponent(new URL(r.url).search),
    bodyOf(r),
  ]);
}

function logRows(requests: RecordedRequest[]): unknown[] {
  return find(requests, "POST", `${URL_BASE}/rest/v1/generation_logs`).map(bodyOf);
}

function generationPrompts(requests: RecordedRequest[]): unknown[] {
  return find(requests, "POST", `${LEONARDO}/v2/generations`).map((r) => {
    const body = bodyOf(r);
    return isRecord(body) && isRecord(body["parameters"]) ? body["parameters"]["prompt"] : body;
  });
}

const ASSET_READ = `GET ${URL_BASE}/rest/v1/standalone_assets?select=id,user_id,asset_type,status&id=eq.${ASSET_ID}`;
const JOB_READ = `GET ${URL_BASE}/rest/v1/automation_jobs?select=id,user_id,job_type,payload&id=eq.${JOB_ID}`;
const IMAGES_READ =
  `GET ${URL_BASE}/rest/v1/standalone_asset_images?select=id,variation_index,prompt,status,file_path&standalone_asset_id=eq.${ASSET_ID}&order=variation_index.asc&limit=4`;
const STYLE_READ = `GET ${URL_BASE}/rest/v1/app_settings?select=value&key=eq.leonardo_style_id`;
const LOG = `POST ${URL_BASE}/rest/v1/generation_logs`;
const BODY = { standalone_asset_id: ASSET_ID, job_id: JOB_ID };

Deno.test("generate-standalone-asset-images: a preflight gets the CORS headers, any other method but POST is 405, and nothing is called", async () => {
  const preflight = await run(new Request(`${URL_BASE}/functions/v1/generate-standalone-asset-images`, { method: "OPTIONS" }));
  assertEquals(preflight.response.status, 200);
  assertEquals(await preflight.response.text(), "");
  assertEquals(preflight.response.headers.get("Access-Control-Allow-Origin"), "*");
  const get = await run(imagesRequest(null, "Bearer service-role-key", "GET"));
  assertEquals(get.response.status, 405);
  assertEquals(await get.response.json(), { error: "Method not allowed" });
  assertEquals([...preflight.requests, ...get.requests], []);
});

Deno.test("generate-standalone-asset-images: without a Bearer token it is 401 and calls nothing; a user token auth rejects is 401 after the auth check", async () => {
  for (const authorization of [null, "Basic abc"]) {
    const { response, requests } = await run(imagesRequest(BODY, authorization));
    assertEquals(response.status, 401);
    assertEquals(await response.json(), { error: "Unauthorized" });
    assertEquals(requests, []);
  }
  const rejected: Route = {
    method: "GET",
    url: `${URL_BASE}/auth/v1/user`,
    respond: () => Response.json({ code: 403, error_code: "bad_jwt", msg: "invalid JWT" }, { status: 403 }),
  };
  // The anon key is not an internal token, so it is checked as a user's.
  const { response, requests } = await run(imagesRequest(BODY, "Bearer anon-key"), [rejected]);
  assertEquals(response.status, 401);
  assertEquals(await response.json(), { error: "Unauthorized" });
  assertEquals(summary(requests), [`GET ${URL_BASE}/auth/v1/user`]);
});

Deno.test("generate-standalone-asset-images: a missing, non-uuid or unreadable standalone_asset_id is 400 before any row is read", async () => {
  for (const body of [{}, { standalone_asset_id: "asset-1" }, { standalone_asset_id: 7 }, "not json"]) {
    const { response, requests } = await run(imagesRequest(body));
    assertEquals(response.status, 400, JSON.stringify(body));
    assertEquals(await response.json(), { error: "standalone_asset_id is required" });
    assertEquals(requests, []);
  }
});

Deno.test("generate-standalone-asset-images: a JSON null body throws reading standalone_asset_id and answers 500, with no job to record it on", async () => {
  const { response, requests, logs } = await run(imagesRequest(null));
  assertEquals(response.status, 500);
  const answer: unknown = await response.json();
  assertEquals(isRecord(answer) && typeof answer["error"] === "string" && answer["error"].includes("standalone_asset_id"), true, JSON.stringify(answer));
  assertEquals(requests, []);
  assertEquals(logs.map((line) => [line.level, line.args[0]]), [["error", "generate-standalone-asset-images error:"]]);
});

Deno.test("generate-standalone-asset-images: a missing asset is 404, and an internal call without job_id is 400", async () => {
  const missing = await run(imagesRequest(BODY), routes({ asset: null }));
  assertEquals(missing.response.status, 404);
  assertEquals(await missing.response.json(), { error: "Asset not found" });
  assertEquals(summary(missing.requests), [ASSET_READ]);

  const noJob = await run(imagesRequest({ standalone_asset_id: ASSET_ID }, "Bearer internal-secret"));
  assertEquals(noJob.response.status, 400);
  assertEquals(await noJob.response.json(), { error: "Internal call requires job_id" });
  assertEquals(summary(noJob.requests), [ASSET_READ]);
});

Deno.test("generate-standalone-asset-images: an internal call is 403 unless its job is the owner's standalone_asset_image job for this asset", async () => {
  const jobs: (Row | null)[] = [
    null,
    { ...JOB, job_type: "ai_chat_image" },
    { ...JOB, user_id: OTHER_USER_ID },
    { ...JOB, payload: { standalone_asset_id: IMAGE_0 } },
    { ...JOB, payload: null },
  ];
  for (const job of jobs) {
    const { response, requests } = await run(imagesRequest(BODY), routes({ job }));
    assertEquals(response.status, 403, JSON.stringify(job));
    assertEquals(await response.json(), { error: "Forbidden" });
    assertEquals(summary(requests), [ASSET_READ, JOB_READ]);
  }
});

Deno.test("generate-standalone-asset-images: a signed-in user who doesn't own the asset is 403; the owner gets in without a job", async () => {
  const other = await run(imagesRequest({ standalone_asset_id: ASSET_ID }, "Bearer user-jwt"), routes({}, OTHER_USER_ID));
  assertEquals(other.response.status, 403);
  assertEquals(await other.response.json(), { error: "Forbidden" });
  assertEquals(summary(other.requests), [`GET ${URL_BASE}/auth/v1/user`, ASSET_READ]);

  const owner = await run(imagesRequest({ standalone_asset_id: ASSET_ID }, "Bearer user-jwt"), routes({ images: [] }));
  assertEquals(owner.response.status, 200);
  assertEquals(await owner.response.json(), { ok: true, processed: 0, success: 0, failure: 0 });
  assertEquals(summary(owner.requests), [`GET ${URL_BASE}/auth/v1/user`, ASSET_READ, IMAGES_READ]);
  assertEquals(owner.requests[1]?.headers["authorization"], "Bearer service-role-key");
});

Deno.test("generate-standalone-asset-images: without a Leonardo key it answers 500 and records the error on the job", async () => {
  const noKey = await loadFunction("generate-standalone-asset-images", { ...ENV, LEONARDO_API_KEY: "" });
  const { response, requests } = await run(imagesRequest(BODY), routes(), noKey);
  assertEquals(response.status, 500);
  assertEquals(await response.json(), { error: "Image generation is not configured" });
  assertEquals(summary(requests), [ASSET_READ, JOB_READ, IMAGES_READ, `PATCH ${URL_BASE}/rest/v1/automation_jobs?id=eq.${JOB_ID}`]);
  assertEquals(bodyOf(requests[3]), { last_error: "Image generation is not configured" });
});

Deno.test("generate-standalone-asset-images: past a synthetic create answer, it generates each queued image, stores it under the owner and marks it completed", async () => {
  const images = [imageRow(IMAGE_0, 0), imageRow(IMAGE_1, 1, { status: "failed", prompt: "  " })];
  const first = storagePath(0, START + 3000);
  const second = storagePath(1, START + 7500);
  const { response, requests } = await run(imagesRequest(BODY), routes({ ...SYNTHETIC_CREATE, images }));
  assertEquals(response.status, 200);
  assertEquals(await response.json(), { ok: true, processed: 2, success: 2, failure: 0 });
  assertEquals(summary(requests), [
    ASSET_READ,
    JOB_READ,
    IMAGES_READ,
    STYLE_READ,
    `PATCH ${URL_BASE}/rest/v1/standalone_asset_images?id=eq.${IMAGE_0}`,
    `POST ${LEONARDO}/v2/generations`,
    `GET ${LEONARDO}/v2/generations/gen-1`,
    `GET ${CDN}/gen-1/image.png`,
    `POST ${URL_BASE}/storage/v1/object/ai-chat-files/${first}`,
    `PATCH ${URL_BASE}/rest/v1/standalone_asset_images?id=eq.${IMAGE_0}`,
    `PATCH ${URL_BASE}/rest/v1/standalone_asset_images?id=eq.${IMAGE_1}`,
    `POST ${LEONARDO}/v2/generations`,
    `GET ${LEONARDO}/v2/generations/gen-2`,
    `GET ${CDN}/gen-2/image.png`,
    `POST ${URL_BASE}/storage/v1/object/ai-chat-files/${second}`,
    `PATCH ${URL_BASE}/rest/v1/standalone_asset_images?id=eq.${IMAGE_1}`,
    LOG,
  ]);

  const [create] = find(requests, "POST", `${LEONARDO}/v2/generations`);
  assertEquals(create?.headers["authorization"], "Bearer leonardo-key");
  assertEquals(bodyOf(create), {
    model: "gemini-2.5-flash-image",
    parameters: {
      width: 1024,
      height: 1024,
      prompt: "Generate an image: Croissant flat lay, variation 0",
      quantity: 1,
      style_ids: [STYLE_ID],
      prompt_enhance: "OFF",
    },
    public: false,
  });
  assertEquals(generationPrompts(requests), ["Generate an image: Croissant flat lay, variation 0", "Generate an image:   "]);
  assertEquals(find(requests, "GET", `${LEONARDO}/v2/generations/`)[0]?.headers["authorization"], "Bearer leonardo-key");

  const [upload] = find(requests, "POST", `${URL_BASE}/storage/`);
  assertEquals(upload?.headers["authorization"], "Bearer service-role-key");
  assertEquals(upload?.headers["x-upsert"], "true");

  assertEquals(imageUpdates(requests), [
    [`?id=eq.${IMAGE_0}`, { status: "generating", error_message: null }],
    [`?id=eq.${IMAGE_0}`, { status: "completed", file_path: first, mime_type: "image/png", width: 1024, height: 1024, error_message: null }],
    [`?id=eq.${IMAGE_1}`, { status: "generating", error_message: null }],
    [`?id=eq.${IMAGE_1}`, { status: "completed", file_path: second, mime_type: "image/png", width: 1024, height: 1024, error_message: null }],
  ]);
  assertEquals(logRows(requests), [{
    user_id: OWNER_ID,
    campaign_id: null,
    automation_job_id: JOB_ID,
    level: "info",
    event_type: "standalone_asset_images_done",
    message: "Standalone asset images finished — 2 succeeded, 0 failed",
    metadata: { standalone_asset_id: ASSET_ID, processed: 2, asset_type: "image_prompts" },
  }]);
});

Deno.test("generate-standalone-asset-images: a completed image is skipped unless only_index targets it, past a synthetic create answer", async () => {
  const done = imageRow(IMAGE_0, 0, { status: "completed", file_path: storagePath(0, START - 1) });
  const skipped = await run(imagesRequest(BODY), routes({ images: [done] }));
  assertEquals(await skipped.response.json(), { ok: true, processed: 0, success: 1, failure: 0 });
  assertEquals(summary(skipped.requests), [ASSET_READ, JOB_READ, IMAGES_READ, STYLE_READ, LOG]);

  const targeted = await run(imagesRequest({ ...BODY, only_index: 0 }), routes({ ...SYNTHETIC_CREATE, images: [done, imageRow(IMAGE_1, 1)] }));
  assertEquals(await targeted.response.json(), { ok: true, processed: 1, success: 1, failure: 0 });
  assertEquals(summary(targeted.requests)[2], `${IMAGES_READ}&variation_index=eq.0`);
  assertEquals(imageUpdates(targeted.requests).map(([query]) => query), [`?id=eq.${IMAGE_0}`, `?id=eq.${IMAGE_0}`]);
});

Deno.test("generate-standalone-asset-images: the style comes from app_settings as a string or { value }, else the default", async () => {
  const cases: [Row | null, string][] = [
    [{ value: { value: "style-from-object" } }, "style-from-object"],
    [{ value: { other: true } }, DEFAULT_STYLE_ID],
    [null, DEFAULT_STYLE_ID],
  ];
  for (const [styleSetting, styleId] of cases) {
    const { requests } = await run(imagesRequest(BODY), routes({ styleSetting }));
    const body = bodyOf(find(requests, "POST", `${LEONARDO}/v2/generations`)[0]);
    assertEquals(isRecord(body) && isRecord(body["parameters"]) ? body["parameters"]["style_ids"] : body, [styleId], JSON.stringify(styleSetting));
  }
});

Deno.test("generate-standalone-asset-images: it reads a synthetic top-level id or generation_id, polls past a non-OK and a pending answer, and takes a .jpg URL as jpg", async () => {
  const path = storagePath(0, START + 9000, "jpg");
  const { response, requests } = await run(
    imagesRequest(BODY),
    routes({
      create: [() => Response.json({ generation_id: "gen-3" })],
      poll: [
        () => new Response("busy", { status: 503 }),
        (id) => Response.json({ id, status: "PENDING", images: [] }),
        () => Response.json({ status: "COMPLETE", images: [{ image_url: `${CDN}/gen-3/image.jpg` }] }),
      ],
    }),
  );
  assertEquals(await response.json(), { ok: true, processed: 1, success: 1, failure: 0 });
  assertEquals(find(requests, "GET", `${LEONARDO}/v2/generations/gen-3`).length, 3);
  assertEquals(imageUpdates(requests)[1], [
    `?id=eq.${IMAGE_0}`,
    { status: "completed", file_path: path, mime_type: "image/jpg", width: 1024, height: 1024, error_message: null },
  ]);
  const byId = await run(imagesRequest(BODY), routes({ create: [() => Response.json({ id: "gen-4" })] }));
  assertEquals(await byId.response.json(), { ok: true, processed: 1, success: 1, failure: 0 });
});

Deno.test("generate-standalone-asset-images: Leonardo's real v2 answer, { generate: { generationId } }, is not read, so every image fails and the call is 500", async () => {
  const { response, requests } = await run(imagesRequest(BODY), routes());
  assertEquals(response.status, 500);
  assertEquals(await response.json(), { error: "All image generations failed", success: 0, failure: 1 });
  assertEquals(find(requests, "GET", `${LEONARDO}/v2/generations/`), []);
  assertEquals(imageUpdates(requests)[1], [
    `?id=eq.${IMAGE_0}`,
    { status: "failed", error_message: "Image provider did not return a generation id" },
  ]);
});

Deno.test("generate-standalone-asset-images: each image failure is marked and logged; one success past a synthetic create answer keeps the call 200", async () => {
  const images = [imageRow(IMAGE_0, 0), imageRow(IMAGE_1, 1)];
  const { response, requests } = await run(
    imagesRequest(BODY),
    routes({
      images,
      create: [
        () => new Response(`{"error":"${"x".repeat(400)}"}`, { status: 400 }),
        (n) => Response.json({ sdGenerationJob: { generationId: `gen-${String(n)}` } }),
      ],
    }),
  );
  assertEquals(response.status, 200);
  assertEquals(await response.json(), { ok: true, processed: 2, success: 1, failure: 1 });
  const failure = `Image provider request failed: 400 — {"error":"${"x".repeat(290)}`;
  assertEquals(imageUpdates(requests)[1], [`?id=eq.${IMAGE_0}`, { status: "failed", error_message: failure }]);
  assertEquals(logRows(requests), [
    {
      user_id: OWNER_ID,
      campaign_id: null,
      automation_job_id: JOB_ID,
      level: "warn",
      event_type: "standalone_asset_image_failed",
      message: "Standalone asset image generation failed for variation 0",
      // The log keeps the error's first 300 characters, the image row its first 500.
      metadata: { standalone_asset_id: ASSET_ID, variation_index: 0, error: failure.slice(0, 300) },
    },
    {
      user_id: OWNER_ID,
      campaign_id: null,
      automation_job_id: JOB_ID,
      level: "info",
      event_type: "standalone_asset_images_done",
      message: "Standalone asset images finished — 1 succeeded, 1 failed",
      metadata: { standalone_asset_id: ASSET_ID, processed: 2, asset_type: "image_prompts" },
    },
  ]);
});

Deno.test("generate-standalone-asset-images: past a synthetic create answer, a FAILED generation, a timeout, a failed download and a failed upload each fail the image", async () => {
  const cases: [World, string][] = [
    [{ poll: [(id) => generation(id, "FAILED")] }, "Image provider reported a failed generation"],
    [{ poll: [(id) => generation(id, "PENDING")] }, "Timed out waiting for the generated image"],
    [{ poll: [() => Response.json({ status: "COMPLETE", images: [{ url: `${CDN}/gen-1/missing.png` }] })] }, "Could not download the generated image (404)"],
    [{ upload: () => Response.json({ statusCode: "403", error: "Unauthorized", message: "new row violates row-level security policy" }, { status: 400 }) }, "new row violates row-level security policy"],
  ];
  // Storage's upload error is an Error since supabase-js 2.57, so its message is the image's error_message.
  const missingImage: Route = { method: "GET", url: `${CDN}/gen-1/missing.png`, respond: () => new Response("gone", { status: 404 }) };
  for (const [world, error] of cases) {
    const { response, requests } = await run(imagesRequest(BODY), [missingImage, ...routes({ ...SYNTHETIC_CREATE, ...world })]);
    assertEquals(response.status, 500, error);
    assertEquals(await response.json(), { error: "All image generations failed", success: 0, failure: 1 });
    assertEquals(imageUpdates(requests)[1], [`?id=eq.${IMAGE_0}`, { status: "failed", error_message: error }]);
    const [failed, done] = logRows(requests);
    assertEquals(isRecord(failed) && isRecord(failed["metadata"]) ? failed["metadata"]["error"] : failed, error);
    assertEquals(isRecord(done) ? [done["level"], done["message"]] : done, ["error", "Standalone asset images finished — 0 succeeded, 1 failed"]);
  }
});

Deno.test("generate-standalone-asset-images: past a synthetic create answer, polling gives up after 40 tries, three seconds apart", async () => {
  const { requests } = await run(imagesRequest(BODY), routes({ ...SYNTHETIC_CREATE, poll: [(id) => generation(id, "PENDING")] }));
  assertEquals(find(requests, "GET", `${LEONARDO}/v2/generations/gen-1`).length, 40);
});
