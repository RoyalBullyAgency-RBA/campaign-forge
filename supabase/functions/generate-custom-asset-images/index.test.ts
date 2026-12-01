// Pins what generate-custom-asset-images does today: it needs an
// Authorization header and a custom_asset_id; it reads the custom asset
// before checking who is calling; the service-role key or internal secret is
// an internal call, proven by a custom_asset_image job for the asset's
// owner, and anything else must be the asset's signed-in owner; it marks the
// asset's images generating (and a named job running, logging each step);
// for each item with an image prompt, unless it is already ready or
// only_index names another, it asks Leonardo for a generation, retrying once
// with a fallback prompt, polls it, downloads the image, stores it publicly
// in campaign-assets under the owner and saves the item's status after each
// one; then it sets the asset's aggregate status and the job's outcome. The
// auth server, the database, storage and Leonardo are faked at fetch, behind
// the real Supabase client. The function waits on timers between polls and
// images, so each call runs on a fake clock that jumps to the next timer.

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

const OWNER_ID = "4c5d6e7f-8091-4a2b-b3c4-d5e6f7a8b9c1";
const OTHER_USER_ID = "5d6e7f80-91a2-4b3c-84d5-e6f7a8b9c0d2";
const ASSET_ID = "6e7f8091-a2b3-4c4d-95e6-f7a8b9c0d1e3";
const CAMPAIGN_ID = "7f8091a2-b3c4-4d5e-a6f7-a8b9c0d1e2f4";
const JOB_ID = "8091a2b3-c4d5-4e6f-b7a8-b9c0d1e2f3a5";
const STYLE_ID = "7f3a9c2e-1d4b-4e8f-a6c5-3b2d1e0f9a8c";
const DEFAULT_STYLE_ID = "111dc692-d470-4eec-b791-3475abac4c46";
const START = Date.UTC(2026, 10, 29, 12, 0, 0);

const fn = await loadFunction("generate-custom-asset-images", ENV);

type Row = Record<string, unknown>;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

function imagesRequest(body: unknown, authorization: string | null = "Bearer service-role-key") {
  const headers = new Headers({ "Content-Type": "application/json" });
  if (authorization !== null) headers.set("Authorization", authorization);
  return new Request(`${URL_BASE}/functions/v1/generate-custom-asset-images`, {
    method: "POST",
    headers,
    body: typeof body === "string" ? body : JSON.stringify(body),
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
/** PostgREST's answer when `.single()` finds no row. */
const noSingleRow = () =>
  Response.json({
    code: "PGRST116",
    details: "The result contains 0 rows",
    hint: null,
    message: "JSON object requested, multiple (or no) rows returned",
  }, { status: 406 });

function rest(method: string, table: string, respond: Route["respond"]): Route {
  return { method, url: `${URL_BASE}/rest/v1/${table}`, respond };
}

function imageItem(index: number, image: Row | null, overrides: Row = {}): Row {
  return { index, kind: image ? "mixed" : "text", item_title: `Item ${String(index)}`, text_content: `Copy ${String(index)}`, image, ...overrides };
}

const PROMPT_1 = { prompt: "A tray of  warm croissants", style_notes: "soft morning light", aspect_ratio: "1:1", status: "pending" };
const PROMPT_2 = { prompt: "Bakery storefront at dawn", status: "pending" };

function assetRow(items: unknown[], overrides: Row = {}): Row {
  return {
    id: ASSET_ID,
    user_id: OWNER_ID,
    campaign_id: CAMPAIGN_ID,
    structured_content: { title: "Launch kit", items },
    ...overrides,
  };
}

const JOB = { id: JOB_ID, user_id: OWNER_ID, job_type: "custom_asset_image", payload: { custom_asset_id: ASSET_ID } };

/** Leonardo's v1 poll answer for a generation in the given state. */
function generation(id: string, status: string, urls: string[] = []) {
  return Response.json({
    generations_by_pk: {
      id,
      status,
      prompt: "faked",
      modelId: "gemini-2.5-flash-image",
      createdAt: "2026-11-29T12:00:00.000Z",
      generated_images: urls.map((url, i) => ({ id: `${id}-image-${String(i)}`, url, nsfw: false, likeCount: 0 })),
    },
  });
}

interface World {
  /** The custom asset, or null when there is none. */
  asset?: Row | null;
  /** The job row the internal call names, or null when there is none. */
  job?: Row | null;
  /** app_settings' leonardo_style_id row, or null when it is missing. */
  styleSetting?: Row | null;
  /** Leonardo's answer to each generation request, in order; the default is the v2 `generate` answer. */
  create?: ((n: number) => Response)[];
  /** Leonardo's answer to each poll, in order; the default answers COMPLETE with one image. */
  poll?: ((generationId: string) => Response)[];
  /** The downloaded image's content type; the default is image/png. */
  contentType?: string;
  /** Storage's answer to an upload; the default stores it. */
  upload?: () => Response;
}

const IMAGE_BYTES = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 1, 2, 3, 4]);

/**
 * The auth server, database, storage and Leonardo as they answer the
 * function: reads give the world's rows, writes succeed, each generation
 * completes on its first poll with one image on Leonardo's CDN, the download
 * serves its bytes and every upload is stored.
 */
function routes(world: World = {}, caller = OWNER_ID): Route[] {
  const asset = world.asset === undefined ? assetRow([imageItem(1, PROMPT_1)]) : world.asset;
  const job = world.job === undefined ? JOB : world.job;
  const styleSetting = world.styleSetting === undefined ? { value: STYLE_ID } : world.styleSetting;
  let creates = 0;
  let polls = 0;
  const leonardo: Route[] = [{
    method: "POST",
    url: `${LEONARDO}/v2/generations`,
    respond: () => {
      creates += 1;
      const answer = world.create?.[creates - 1];
      return answer ? answer(creates) : Response.json({ generate: { generationId: `gen-${String(creates)}`, cost: { amount: 8 } } });
    },
  }];
  for (let i = 1; i <= 8; i++) {
    leonardo.push({
      method: "GET",
      url: `${LEONARDO}/v1/generations/gen-${String(i)}`,
      respond: () => {
        polls += 1;
        const answer = world.poll?.[Math.min(polls, world.poll.length) - 1];
        return answer ? answer(`gen-${String(i)}`) : generation(`gen-${String(i)}`, "COMPLETE", [`${CDN}/gen-${String(i)}/image`]);
      },
    });
    leonardo.push({
      method: "GET",
      url: `${CDN}/gen-${String(i)}/image`,
      respond: () => new Response(IMAGE_BYTES, { headers: { "content-type": world.contentType ?? "image/png" } }),
    });
  }
  const uploads: Route[] = [];
  for (let index = 1; index <= 4; index++) {
    for (const extension of ["png", "jpg", "webp"]) {
      const path = storagePath(index, extension);
      uploads.push({
        method: "POST",
        url: `${URL_BASE}/storage/v1/object/campaign-assets/${path}`,
        respond: () => world.upload ? world.upload() : Response.json({ Key: `campaign-assets/${path}`, Id: "91a2b3c4-d5e6-4f70-88b9-c0d1e2f3a4b6" }),
      });
    }
  }
  return [
    signedIn(caller),
    rest("GET", "custom_assets", () => asset ? Response.json(asset) : noSingleRow()),
    rest("PATCH", "custom_assets", noContent),
    rest("GET", "automation_jobs", () => job ? Response.json(job) : noSingleRow()),
    rest("PATCH", "automation_jobs", noContent),
    rest("GET", "app_settings", () => styleSetting ? Response.json(styleSetting) : noSingleRow()),
    rest("POST", "generation_logs", created),
    ...leonardo,
    ...uploads,
  ];
}

function storagePath(index: number, extension = "png") {
  return `${OWNER_ID}/custom/${ASSET_ID}/item-${String(index)}.${extension}`;
}

function publicUrl(index: number, extension = "png") {
  return `${URL_BASE}/storage/v1/object/public/campaign-assets/${storagePath(index, extension)}`;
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

function assetUpdates(requests: RecordedRequest[]): unknown[] {
  return find(requests, "PATCH", `${URL_BASE}/rest/v1/custom_assets`).map(bodyOf);
}

function jobUpdates(requests: RecordedRequest[]): unknown[] {
  return find(requests, "PATCH", `${URL_BASE}/rest/v1/automation_jobs`).map(bodyOf);
}

function logEvents(requests: RecordedRequest[]): unknown[] {
  return find(requests, "POST", `${URL_BASE}/rest/v1/generation_logs`).map((r) => {
    const body = bodyOf(r);
    return isRecord(body) ? [body["event_type"], body["level"], body["message"]] : body;
  });
}

function generationPrompts(requests: RecordedRequest[]): unknown[] {
  return find(requests, "POST", `${LEONARDO}/v2/generations`).map((r) => {
    const body = bodyOf(r);
    return isRecord(body) && isRecord(body["parameters"]) ? body["parameters"]["prompt"] : body;
  });
}

/** The items of the last structured_content the function saved. */
function savedItems(requests: RecordedRequest[]): unknown {
  const saves = assetUpdates(requests).filter((body) => isRecord(body) && "structured_content" in body);
  const last = saves[saves.length - 1];
  return isRecord(last) && isRecord(last["structured_content"]) ? last["structured_content"]["items"] : last;
}

const ASSET_READ = `GET ${URL_BASE}/rest/v1/custom_assets?select=id,user_id,campaign_id,structured_content&id=eq.${ASSET_ID}`;
const JOB_READ = `GET ${URL_BASE}/rest/v1/automation_jobs?select=id,user_id,payload,job_type&id=eq.${JOB_ID}`;
const STYLE_READ = `GET ${URL_BASE}/rest/v1/app_settings?select=value&key=eq.leonardo_style_id`;
const ASSET_PATCH = `PATCH ${URL_BASE}/rest/v1/custom_assets?id=eq.${ASSET_ID}`;
const JOB_PATCH = `PATCH ${URL_BASE}/rest/v1/automation_jobs?id=eq.${JOB_ID}`;
const LOGS_URL = `${URL_BASE}/rest/v1/generation_logs`;
const LOG = `POST ${LOGS_URL}`;
const BODY = { custom_asset_id: ASSET_ID, job_id: JOB_ID };
const PRIMARY_1 = "Generate an image: A tray of warm croissants Style: soft morning light Aspect ratio: 1:1";
const FALLBACK_1 = "Generate an image: Premium campaign visual for Item 1. soft morning light No text, logos, weapons, or unsafe content.";

Deno.test("generate-custom-asset-images: a preflight gets the CORS headers and nothing is called", async () => {
  const { response, requests } = await run(new Request(`${URL_BASE}/functions/v1/generate-custom-asset-images`, { method: "OPTIONS" }));
  assertEquals(response.status, 200);
  assertEquals(await response.text(), "");
  assertEquals(response.headers.get("Access-Control-Allow-Origin"), "*");
  assertEquals(requests, []);
});

Deno.test("generate-custom-asset-images: without an Authorization header it is 401, and without custom_asset_id it is 400, before any request", async () => {
  const unauthorized = await run(imagesRequest(BODY, null));
  assertEquals(unauthorized.response.status, 401);
  assertEquals(await unauthorized.response.json(), { error: "Unauthorized" });
  for (const body of [{}, { custom_asset_id: "" }, { job_id: JOB_ID }]) {
    // The body is checked before the caller, so even an unknown token gets this far.
    const { response, requests } = await run(imagesRequest(body, "Bearer not-a-jwt"));
    assertEquals(response.status, 400, JSON.stringify(body));
    assertEquals(await response.json(), { error: "custom_asset_id required" });
    assertEquals(requests, []);
  }
  assertEquals(unauthorized.requests, []);
});

Deno.test("generate-custom-asset-images: a body that isn't JSON is 500 and calls nothing", async () => {
  const { response, requests } = await run(imagesRequest("not json"));
  assertEquals(response.status, 500);
  const answer: unknown = await response.json();
  assertEquals(isRecord(answer) && typeof answer["error"] === "string" && answer["error"].length > 0, true, JSON.stringify(answer));
  assertEquals(requests, []);
});

Deno.test("generate-custom-asset-images: a missing asset is 500 with PostgREST's error as \"Unknown error\", and the named job is not marked failed", async () => {
  const { response, requests } = await run(imagesRequest(BODY), routes({ asset: null }));
  assertEquals(response.status, 500);
  // PostgREST's error is a plain object, not an Error; and the catch can't re-read the used body, so it never reaches the job.
  assertEquals(await response.json(), { error: "Unknown error" });
  assertEquals(summary(requests), [ASSET_READ]);
});

Deno.test("generate-custom-asset-images: an internal call without job_id is 400, and one whose job isn't the owner's custom_asset_image job for this asset is 403", async () => {
  const noJob = await run(imagesRequest({ custom_asset_id: ASSET_ID }, "Bearer internal-secret"));
  assertEquals(noJob.response.status, 400);
  assertEquals(await noJob.response.json(), { error: "Internal call requires job_id" });
  assertEquals(summary(noJob.requests), [ASSET_READ]);

  const jobs: (Row | null)[] = [
    null,
    { ...JOB, job_type: "ai_chat_image" },
    { ...JOB, user_id: OTHER_USER_ID },
    { ...JOB, payload: { custom_asset_id: JOB_ID } },
    { ...JOB, payload: null },
  ];
  for (const job of jobs) {
    const { response, requests } = await run(imagesRequest(BODY), routes({ job }));
    assertEquals(response.status, 403, JSON.stringify(job));
    assertEquals(await response.json(), { error: "Forbidden" });
    assertEquals(summary(requests), [ASSET_READ, JOB_READ]);
  }
});

Deno.test("generate-custom-asset-images: a user call reads the asset first, then is 401 for a token auth rejects and 403 for someone else", async () => {
  const rejected: Route = {
    method: "GET",
    url: `${URL_BASE}/auth/v1/user`,
    respond: () => Response.json({ code: 403, error_code: "bad_jwt", msg: "invalid JWT" }, { status: 403 }),
  };
  const bad = await run(imagesRequest(BODY, "Bearer anon-key"), [rejected, ...routes().slice(1)]);
  assertEquals(bad.response.status, 401);
  assertEquals(await bad.response.json(), { error: "Unauthorized" });
  assertEquals(summary(bad.requests), [ASSET_READ, `GET ${URL_BASE}/auth/v1/user`]);

  const other = await run(imagesRequest(BODY, "Bearer user-jwt"), routes({}, OTHER_USER_ID));
  assertEquals(other.response.status, 403);
  assertEquals(await other.response.json(), { error: "Forbidden" });
  assertEquals(summary(other.requests), [ASSET_READ, `GET ${URL_BASE}/auth/v1/user`]);
});

Deno.test("generate-custom-asset-images: an internal call generates the item's image, stores it publicly under the owner, and marks the asset ready and the job succeeded", async () => {
  const { response, requests } = await run(imagesRequest(BODY));
  assertEquals(response.status, 200);
  assertEquals(await response.json(), { ok: true, status: "ready", success: 1, failure: 0 });
  assertEquals(summary(requests), [
    ASSET_READ,
    JOB_READ,
    ASSET_PATCH,
    JOB_PATCH,
    LOG,
    STYLE_READ,
    ASSET_PATCH,
    LOG,
    `POST ${LEONARDO}/v2/generations`,
    `GET ${LEONARDO}/v1/generations/gen-1`,
    `GET ${CDN}/gen-1/image`,
    `POST ${URL_BASE}/storage/v1/object/campaign-assets/${storagePath(1)}`,
    LOG,
    ASSET_PATCH,
    ASSET_PATCH,
    JOB_PATCH,
    LOG,
  ]);
  for (const request of requests.filter((r) => r.url.startsWith(URL_BASE))) {
    assertEquals(request.headers["authorization"], "Bearer service-role-key", request.url);
  }
  const [create] = find(requests, "POST", `${LEONARDO}/v2/generations`);
  assertEquals(create?.headers["authorization"], "Bearer leonardo-key");
  assertEquals(bodyOf(create), {
    model: "gemini-2.5-flash-image",
    parameters: { width: 1024, height: 1024, prompt: PRIMARY_1, quantity: 1, style_ids: [STYLE_ID], prompt_enhance: "OFF" },
    public: false,
  });
  assertEquals(find(requests, "POST", `${URL_BASE}/storage/`)[0]?.headers["x-upsert"], "true");

  const ready = { ...PROMPT_1, status: "ready", public_url: publicUrl(1), file_path: storagePath(1) };
  assertEquals(assetUpdates(requests), [
    { images_status: "generating" },
    { structured_content: { title: "Launch kit", items: [imageItem(1, { ...PROMPT_1, status: "generating" })] } },
    { structured_content: { title: "Launch kit", items: [imageItem(1, ready)] } },
    { images_status: "ready" },
  ]);
  assertEquals(jobUpdates(requests), [{ status: "running" }, { status: "succeeded" }]);
  assertEquals(logEvents(requests), [
    ["custom_image_start", "info", "Starting image generation for custom asset"],
    ["custom_image_generating", "info", "Generating image for item 1"],
    ["custom_image_complete", "info", "Image ready for item 1"],
    ["custom_image_done", "info", "Image generation complete — 1 succeeded, 0 failed"],
  ]);
  const done = bodyOf(find(requests, "POST", LOGS_URL).at(-1));
  assertEquals(done, {
    user_id: OWNER_ID,
    campaign_id: CAMPAIGN_ID,
    automation_job_id: JOB_ID,
    level: "info",
    event_type: "custom_image_done",
    message: "Image generation complete — 1 succeeded, 0 failed",
    metadata: { custom_asset_id: ASSET_ID, final_status: "ready" },
  });
});

Deno.test("generate-custom-asset-images: the owner's call without a job writes no job update or step log", async () => {
  const { response, requests } = await run(imagesRequest({ custom_asset_id: ASSET_ID }, "Bearer user-jwt"));
  assertEquals(response.status, 200);
  assertEquals(await response.json(), { ok: true, status: "ready", success: 1, failure: 0 });
  assertEquals(summary(requests), [
    ASSET_READ,
    `GET ${URL_BASE}/auth/v1/user`,
    ASSET_PATCH,
    STYLE_READ,
    ASSET_PATCH,
    `POST ${LEONARDO}/v2/generations`,
    `GET ${LEONARDO}/v1/generations/gen-1`,
    `GET ${CDN}/gen-1/image`,
    `POST ${URL_BASE}/storage/v1/object/campaign-assets/${storagePath(1)}`,
    ASSET_PATCH,
    ASSET_PATCH,
  ]);
});

Deno.test("generate-custom-asset-images: the owner's call with any job_id updates and logs that job, which is not checked", async () => {
  const { response, requests } = await run(imagesRequest(BODY, "Bearer user-jwt"), routes({ job: null }));
  assertEquals(response.status, 200);
  assertEquals(summary(requests).slice(0, 4), [ASSET_READ, `GET ${URL_BASE}/auth/v1/user`, ASSET_PATCH, JOB_PATCH]);
  assertEquals(jobUpdates(requests), [{ status: "running" }, { status: "succeeded" }]);
});

Deno.test("generate-custom-asset-images: items without an image prompt are left alone, ready ones are counted, and nothing to do is ready", async () => {
  const items = [
    imageItem(1, null),
    imageItem(2, { prompt: "   " }),
    imageItem(3, { ...PROMPT_2, status: "ready", public_url: publicUrl(3), file_path: storagePath(3) }),
    null,
  ];
  const { response, requests } = await run(imagesRequest(BODY), routes({ asset: assetRow(items) }));
  assertEquals(await response.json(), { ok: true, status: "ready", success: 1, failure: 0 });
  assertEquals(find(requests, "POST", `${LEONARDO}/`), []);
  assertEquals(assetUpdates(requests), [{ images_status: "generating" }, { images_status: "ready" }]);
  assertEquals(jobUpdates(requests), [{ status: "running" }, { status: "succeeded" }]);

  const empty = await run(imagesRequest(BODY), routes({ asset: assetRow([], { structured_content: null }) }));
  assertEquals(await empty.response.json(), { ok: true, status: "ready", success: 0, failure: 0 });
});

Deno.test("generate-custom-asset-images: only_index regenerates that item, even when ready, and the status is recomputed from every image item", async () => {
  const items = [
    imageItem(1, { ...PROMPT_1, status: "ready", public_url: publicUrl(1), file_path: storagePath(1) }),
    imageItem(2, { ...PROMPT_2, status: "failed" }),
  ];
  const regenerated = await run(imagesRequest({ ...BODY, only_index: 1 }), routes({ asset: assetRow(items) }));
  assertEquals(await regenerated.response.json(), { ok: true, status: "partial", success: 1, failure: 0 });
  assertEquals(generationPrompts(regenerated.requests), [PRIMARY_1]);

  const fixed = await run(imagesRequest({ ...BODY, only_index: 2 }), routes({ asset: assetRow(items) }));
  assertEquals(await fixed.response.json(), { ok: true, status: "ready", success: 1, failure: 0 });
  assertEquals(generationPrompts(fixed.requests), ["Generate an image: Bakery storefront at dawn"]);

  const pending = await run(
    imagesRequest({ ...BODY, only_index: 9 }),
    routes({ asset: assetRow([imageItem(1, PROMPT_1), imageItem(2, { ...PROMPT_2, status: "failed" })]) }),
  );
  assertEquals(await pending.response.json(), { ok: true, status: "generating", success: 0, failure: 0 });

  const allFailed = await run(imagesRequest({ ...BODY, only_index: 9 }), routes({ asset: assetRow([imageItem(2, { ...PROMPT_2, status: "failed" })]) }));
  assertEquals(await allFailed.response.json(), { ok: true, status: "failed", success: 0, failure: 0 });
});

Deno.test("generate-custom-asset-images: a failed generation is retried once with the fallback prompt", async () => {
  const { response, requests } = await run(
    imagesRequest(BODY),
    routes({ create: [() => new Response('{"error":"content moderated"}', { status: 400 })] }),
  );
  assertEquals(await response.json(), { ok: true, status: "ready", success: 1, failure: 0 });
  assertEquals(generationPrompts(requests), [PRIMARY_1, FALLBACK_1]);

  const untitled = await run(
    imagesRequest(BODY),
    routes({
      asset: assetRow([imageItem(1, PROMPT_2, { item_title: undefined })]),
      create: [() => new Response("{}", { status: 400 })],
    }),
  );
  assertEquals(generationPrompts(untitled.requests), [
    "Generate an image: Bakery storefront at dawn",
    "Generate an image: Premium campaign visual for this asset. Clean, professional, brand-safe composition. No text, logos, weapons, or unsafe content.",
  ]);
});

Deno.test("generate-custom-asset-images: when both prompts fail the item is failed with the fallback's error, and an all-failed run fails the job", async () => {
  const { response, requests } = await run(
    imagesRequest(BODY),
    routes({
      create: [
        () => new Response('{"error":"first"}', { status: 400 }),
        () => new Response('{"error":"second"}', { status: 400 }),
      ],
    }),
  );
  assertEquals(response.status, 200);
  assertEquals(await response.json(), { ok: true, status: "failed", success: 0, failure: 1 });
  assertEquals(savedItems(requests), [imageItem(1, { ...PROMPT_1, status: "failed" })]);
  assertEquals(jobUpdates(requests), [{ status: "running" }, { status: "failed" }]);
  const failed = find(requests, "POST", LOGS_URL).map(bodyOf).find((row) => isRecord(row) && row["event_type"] === "custom_asset_image_failed");
  assertEquals(failed, {
    user_id: OWNER_ID,
    campaign_id: CAMPAIGN_ID,
    automation_job_id: JOB_ID,
    level: "warn",
    event_type: "custom_asset_image_failed",
    message: "Image generation failed for item 1",
    metadata: { error: 'LeonardoAI request failed: 400 — {"error":"second"}', custom_asset_id: ASSET_ID, item_index: 1 },
  });
  assertEquals(logEvents(requests).at(-1), ["custom_image_done", "error", "Image generation complete — 0 succeeded, 1 failed"]);
});

Deno.test("generate-custom-asset-images: one success and one failure is partial, and the job still succeeds", async () => {
  const { response, requests } = await run(
    imagesRequest(BODY),
    routes({
      asset: assetRow([imageItem(1, PROMPT_1), imageItem(2, PROMPT_2)]),
      create: [
        (n) => Response.json({ sdGenerationJob: { generationId: `gen-${String(n)}` } }),
        () => new Response("{}", { status: 500 }),
        () => new Response("{}", { status: 500 }),
      ],
    }),
  );
  assertEquals(await response.json(), { ok: true, status: "partial", success: 1, failure: 1 });
  assertEquals(jobUpdates(requests), [{ status: "running" }, { status: "succeeded" }]);
  assertEquals(assetUpdates(requests).at(-1), { images_status: "partial" });
});

Deno.test("generate-custom-asset-images: no generation id, a FAILED generation, a timeout, a failed download and a failed upload each fail the item", async () => {
  const missingImage: Route = { method: "GET", url: `${CDN}/gen-1/missing`, respond: () => new Response("gone", { status: 404 }) };
  const cases: [World, string][] = [
    [{ create: [() => Response.json({}), () => Response.json({})] }, "LeonardoAI did not return a generationId"],
    [{ poll: [(id) => generation(id, "FAILED")] }, "LeonardoAI generation failed"],
    [{ poll: [(id) => generation(id, "PENDING")] }, "LeonardoAI generation timed out after 60 seconds"],
    [{ poll: [(id) => generation(id, "COMPLETE", [`${CDN}/gen-1/missing`])] }, "Failed to download generated image: 404"],
    // Storage's upload error is an Error since supabase-js 2.57, so its message is the log's error.
    [{ upload: () => Response.json({ statusCode: "403", error: "Unauthorized", message: "new row violates row-level security policy" }, { status: 400 }) }, "new row violates row-level security policy"],
  ];
  for (const [world, error] of cases) {
    const { response, requests } = await run(imagesRequest(BODY), [missingImage, ...routes(world)]);
    assertEquals(await response.json(), { ok: true, status: "failed", success: 0, failure: 1 }, error);
    const failed = find(requests, "POST", LOGS_URL).map(bodyOf).find((row) => isRecord(row) && row["event_type"] === "custom_asset_image_failed");
    assertEquals(isRecord(failed) && isRecord(failed["metadata"]) ? failed["metadata"]["error"] : failed, error);
  }
});

Deno.test("generate-custom-asset-images: polling gives up after 20 tries per prompt", async () => {
  const { requests } = await run(imagesRequest(BODY), routes({ poll: [(id) => generation(id, "PENDING")] }));
  assertEquals(find(requests, "GET", `${LEONARDO}/v1/generations/gen-1`).length, 20);
  assertEquals(find(requests, "GET", `${LEONARDO}/v1/generations/gen-2`).length, 20);
});

Deno.test("generate-custom-asset-images: the file is named by the download's content type", async () => {
  const cases: [string, string][] = [["image/jpeg", "jpg"], ["image/webp", "webp"], ["application/octet-stream", "png"]];
  for (const [contentType, extension] of cases) {
    const { requests } = await run(imagesRequest(BODY), routes({ contentType }));
    assertEquals(savedItems(requests), [imageItem(1, {
      ...PROMPT_1,
      status: "ready",
      public_url: publicUrl(1, extension),
      file_path: storagePath(1, extension),
    })], contentType);
  }
});

Deno.test("generate-custom-asset-images: the style comes from app_settings as a string or { value }, else the default", async () => {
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

Deno.test("generate-custom-asset-images: without a Leonardo key it answers 500 after marking the asset generating and the job running", async () => {
  const noKey = await loadFunction("generate-custom-asset-images", { ...ENV, LEONARDO_API_KEY: "" });
  const { response, requests } = await run(imagesRequest(BODY), routes(), noKey);
  assertEquals(response.status, 500);
  assertEquals(await response.json(), { error: "LEONARDO_API_KEY not configured" });
  // The catch can't re-read the used body, so the job is left running.
  assertEquals(summary(requests), [ASSET_READ, JOB_READ, ASSET_PATCH, JOB_PATCH, LOG]);
  assertEquals(jobUpdates(requests), [{ status: "running" }]);
});
