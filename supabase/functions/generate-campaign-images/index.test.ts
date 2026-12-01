// Pins what generate-campaign-images does today: only the service-role key or
// the internal secret may run it; it reads the Leonardo style, the campaign,
// prompts and brand kit; it picks the job's asset or the campaign's completed
// image-bearing assets; it turns each asset into one or more image prompts;
// for each image it reuses or creates the image row, asks Leonardo for a
// generation, polls it, downloads the image and stores it privately; a failed
// image is marked failed without failing the job; past its 50 s deadline it
// answers 202 so the worker retries; and it reconciles the campaign's status.
// The database, storage and Leonardo are faked at fetch, behind the real
// Supabase client. The function waits on timers between polls and images, so
// each call runs on a fake clock that jumps to the next timer.

import { assert, assertEquals } from "https://deno.land/std@0.224.0/assert/mod.ts";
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

const USER_ID = "af6e5173-8092-43b4-bfc0-5b6c7d8e9fa0";
const OWNER_ID = "b07f6284-91a3-44c5-80d1-6c7d8e9fa0b1";
const CAMPAIGN_ID = "c18f7395-a2b4-45d6-91e2-7d8e9fa0b1c2";
const JOB_ID = "d2908406-b3c5-46e7-a2f3-8e9fa0b1c2d3";
const AD_ID = "e3a19517-c4d6-47f8-b304-9fa0b1c2d3e4";
const PROMPTS_ID = "f4b2a628-d5e7-4809-8415-a0b1c2d3e4f5";
const IMAGE_ID = "0a1b2c3d-4e5f-4607-8819-b1c2d3e4f5a6";
const BRAND_KIT_ID = "1b2c3d4e-5f60-4718-892a-c2d3e4f5a6b7";
const STYLE_ID = "7f3a9c2e-1d4b-4e8f-a6c5-3b2d1e0f9a8c";
const DEFAULT_STYLE_ID = "111dc692-d470-4eec-b791-3475abac4c46";
const START = Date.UTC(2026, 10, 28, 10, 0, 0);

const fn = await loadFunction("generate-campaign-images", ENV);

type Row = Record<string, unknown>;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

function campaignRow(overrides: Row = {}): Row {
  return {
    id: CAMPAIGN_ID,
    user_id: OWNER_ID,
    name: "Spring launch",
    objective: "Sell the spring box",
    channel_mix: ["facebook", "email"],
    notes: null,
    status: "completed",
    brand_kit_id: null,
    avatars: { id: "avatar-1", name: "Busy parent", industry: "Food" },
    products: { id: "product-1", name: "Example Bakery", category: "pastries" },
    ...overrides,
  };
}

function assetRow(id: string, assetType: string, overrides: Row = {}): Row {
  return {
    id,
    campaign_id: CAMPAIGN_ID,
    asset_type: assetType,
    status: "completed",
    title: assetType,
    text_content: "Fresh croissants every morning.\nOrder by 9am.",
    content: {},
    preview_url: null,
    ...overrides,
  };
}

function jobRow(payload: Row, overrides: Row = {}): Row {
  return {
    id: JOB_ID,
    user_id: USER_ID,
    campaign_id: CAMPAIGN_ID,
    job_type: "campaign_generate_images",
    status: "running",
    attempts: 0,
    payload,
    ...overrides,
  };
}

function jobRequest(body: unknown, authorization = "Bearer service-role-key") {
  return new Request(`${URL_BASE}/functions/v1/generate-campaign-images`, {
    method: "POST",
    headers: { Authorization: authorization, "Content-Type": "application/json" },
    body: typeof body === "string" ? body : JSON.stringify(body),
  });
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

function storagePath(assetId: string, variation: number, at: number, extension = "png") {
  return `${OWNER_ID}/campaigns/${CAMPAIGN_ID}/assets/${assetId}/img_v${String(variation)}_${String(at)}.${extension}`;
}

/** Leonardo's poll answer for a generation in the given state. */
function generation(id: string, status: string, urls: string[] = []) {
  return Response.json({
    generations_by_pk: {
      id,
      status,
      prompt: "faked",
      modelId: "gemini-2.5-flash-image",
      createdAt: "2026-11-28T10:00:00.000Z",
      generated_images: urls.map((url, i) => ({ id: `${id}-image-${String(i)}`, url, nsfw: false, likeCount: 0 })),
    },
  });
}

interface World {
  campaign?: Row | null;
  /** app_settings' leonardo_style_id row, or null when it is missing. */
  styleSetting?: Row | null;
  brandKit?: Row | null;
  /** Every asset by id; the list query returns those that match its filters. */
  assets?: Row[];
  /** Existing campaign_asset_images rows, looked up by asset and variation. */
  images?: Row[];
  /** The id the upsert of a new image row gives back, or null for none. */
  insertedImageId?: string | null;
  /** Leonardo's answer to each generation request, in order; the default answers a new generation id. */
  create?: (() => Response)[];
  /** Leonardo's answer to each poll, in order; the default answers COMPLETE with one image. */
  poll?: ((generationId: string) => Response)[];
  /** The generated image download; the default serves PNG bytes. */
  download?: () => Response;
  /** Storage's answer to each upload path. */
  uploads?: Record<string, () => Response>;
}

const IMAGE_BYTES = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 1, 2, 3, 4]);

/**
 * The database, storage and Leonardo as they answer the function: reads give
 * the world's rows, writes succeed, each generation completes on its first
 * poll with one image on Leonardo's CDN, the download serves PNG bytes, and
 * each upload in `uploads` is stored.
 */
function routes(world: World): Route[] {
  const campaign = world.campaign === undefined ? campaignRow() : world.campaign;
  const styleSetting = world.styleSetting === undefined ? { value: STYLE_ID } : world.styleSetting;
  const assets = world.assets ?? [assetRow(AD_ID, "ad_copy")];
  const images = world.images ?? [];
  const insertedImageId = world.insertedImageId === undefined ? IMAGE_ID : world.insertedImageId;
  let creates = 0;
  let polls = 0;
  const leonardoRoutes: Route[] = [{
    method: "POST",
    url: `${LEONARDO}/v2/generations`,
    respond: () => {
      creates += 1;
      const answer = world.create?.[creates - 1];
      return answer ? answer() : Response.json({ generate: { generationId: `gen-${String(creates)}`, cost: { amount: 8 } } });
    },
  }];
  for (let i = 1; i <= 10; i++) {
    leonardoRoutes.push({
      method: "GET",
      url: `${LEONARDO}/v1/generations/gen-${String(i)}`,
      respond: () => {
        polls += 1;
        const answer = world.poll?.[Math.min(polls, world.poll.length) - 1];
        return answer ? answer(`gen-${String(i)}`) : generation(`gen-${String(i)}`, "COMPLETE", [`${CDN}/gen-${String(i)}/image.png`]);
      },
    });
    leonardoRoutes.push({
      method: "GET",
      url: `${CDN}/gen-${String(i)}/image.png`,
      respond: () =>
        world.download ? world.download() : new Response(IMAGE_BYTES, { headers: { "content-type": "image/png" } }),
    });
  }
  return [
    rest("GET", "app_settings", () => styleSetting ? Response.json(styleSetting) : noSingleRow()),
    rest("GET", "campaigns", () => campaign ? Response.json(campaign) : noSingleRow()),
    rest("PATCH", "campaigns", noContent),
    rest("GET", "ai_prompts", () => Response.json([{ prompt_key: "ad_copy", system_prompt: null, user_prompt: "Write an ad", is_active: true }])),
    rest("GET", "brand_kits", () => Response.json(world.brandKit ? [world.brandKit] : [])),
    rest("GET", "campaign_assets", (request) => {
      const params = new URL(request.url).searchParams;
      const id = params.get("id");
      if (id) {
        const asset = assets.find((a) => `eq.${String(a["id"])}` === id);
        return asset ? Response.json(asset) : noSingleRow();
      }
      return Response.json(assets.filter((a) => a["status"] === "completed").map((a) => ({ id: a["id"], asset_type: a["asset_type"] })));
    }),
    rest("PATCH", "campaign_assets", noContent),
    rest("GET", "campaign_asset_images", (request) => {
      const params = new URL(request.url).searchParams;
      const assetId = params.get("campaign_asset_id");
      if (!assetId) return Response.json([]);
      return Response.json(
        images.filter((image) =>
          `eq.${String(image["campaign_asset_id"])}` === assetId &&
          `eq.${String(image["variation_index"])}` === params.get("variation_index")
        ),
      );
    }),
    rest("POST", "campaign_asset_images", () => insertedImageId ? Response.json({ id: insertedImageId }, { status: 201 }) : noSingleRow()),
    rest("PATCH", "campaign_asset_images", noContent),
    rest("POST", "generation_logs", created),
    rest("GET", "automation_jobs", () => Response.json([])),
    ...leonardoRoutes,
    ...Object.entries(world.uploads ?? {}).map(([path, respond]): Route => ({
      method: "POST",
      url: `${URL_BASE}/storage/v1/object/campaign-assets/${path}`,
      respond,
    })),
  ];
}

const stored = (path: string) => () =>
  Response.json({ Key: `campaign-assets/${path}`, Id: "2c3d4e5f-6071-4829-9a3b-d3e4f5a6b7c8" });

const realSetTimeout = globalThis.setTimeout;

/** Runs one call with the clock at START, jumping to each timer the function waits on once the work before it has run. */
async function run(request: Request, world: World | Route[] = {}, loaded: LoadedFunction = fn) {
  const time = new FakeTime(START);
  try {
    const result = loaded.call(request, Array.isArray(world) ? world : routes(world));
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

/**
 * Each request as method and decoded URL. reconcileCampaignStatus reads the
 * active jobs and images in parallel, so those two reads are put in a fixed
 * order: which goes out first is not the function's choice.
 */
function summary(requests: RecordedRequest[]) {
  const lines = requests.map((r) => `${r.method} ${decodeURIComponent(r.url)}`);
  const [jobs, images] = RECONCILE;
  for (let i = 0; i + 1 < lines.length; i++) {
    if (lines[i] === images && lines[i + 1] === jobs) lines.splice(i, 2, jobs, images);
  }
  return lines;
}

/** reconcileCampaignStatus' requests: the campaign's active jobs and images, then its new status. */
const RECONCILE = [
  `GET ${URL_BASE}/rest/v1/automation_jobs?select=job_type,status,locked_at&campaign_id=eq.${CAMPAIGN_ID}&status=in.(queued,running)`,
  `GET ${URL_BASE}/rest/v1/campaign_asset_images?select=id&campaign_id=eq.${CAMPAIGN_ID}&status=in.(queued,generating)`,
  `PATCH ${URL_BASE}/rest/v1/campaigns?id=eq.${CAMPAIGN_ID}`,
];

function bodyOf(request: RecordedRequest | undefined): unknown {
  return request ? JSON.parse(request.body) : undefined;
}

function find(requests: RecordedRequest[], method: string, prefix: string) {
  return requests.filter((r) => r.method === method && r.url.startsWith(prefix));
}

function generationPrompts(requests: RecordedRequest[]): unknown[] {
  return find(requests, "POST", `${LEONARDO}/v2/generations`).map((r) => {
    const body = bodyOf(r);
    return isRecord(body) && isRecord(body["parameters"]) ? body["parameters"]["prompt"] : body;
  });
}

function logEvents(requests: RecordedRequest[]): unknown[] {
  return find(requests, "POST", `${URL_BASE}/rest/v1/generation_logs`).map((r) => {
    const body = bodyOf(r);
    return Array.isArray(body) && isRecord(body[0]) ? [body[0]["event_type"], body[0]["level"], body[0]["message"]] : body;
  });
}

function imageUpdates(requests: RecordedRequest[]): unknown[] {
  return find(requests, "PATCH", `${URL_BASE}/rest/v1/campaign_asset_images`).map(bodyOf);
}

const AD_PROMPT =
  "Professional modern and minimalist digital advertisement photo for Example Bakery pastries. High-quality product showcase, clean typography, modern and minimalist style, suitable for social media advertising. Studio quality.";

Deno.test("generate-campaign-images: a preflight request gets the CORS headers and nothing is called", async () => {
  const { response, requests } = await run(new Request(`${URL_BASE}/functions/v1/generate-campaign-images`, { method: "OPTIONS" }));
  assertEquals(response.status, 200);
  assertEquals(await response.text(), "");
  assertEquals(response.headers.get("Access-Control-Allow-Origin"), "*");
  assertEquals(requests, []);
});

Deno.test("generate-campaign-images: callers without the service-role key or internal secret get 401 and nothing runs; the internal secret gets in", async () => {
  const cases: [string, string][] = [
    ["", "Missing Authorization"],
    ["Bearer anon-key", "Publishable/anon keys are not accepted for internal functions"],
    ["Bearer some-user-jwt", "Unauthorized"],
  ];
  for (const [authorization, error] of cases) {
    const { response, requests } = await run(jobRequest({ job_id: JOB_ID, job: jobRow({}) }, authorization));
    assertEquals(response.status, 401);
    assertEquals(await response.json(), { error });
    assertEquals(requests, []);
  }
  const { response } = await run(jobRequest({ job_id: JOB_ID }, "Bearer internal-secret"));
  assertEquals(response.status, 400);
});

Deno.test("generate-campaign-images: a body without a job is 400, one that isn't JSON is 500, and nothing is called", async () => {
  const missing = await run(jobRequest({ job_id: JOB_ID }));
  assertEquals(missing.response.status, 400);
  assertEquals(await missing.response.json(), { error: "job required" });
  const broken = await run(jobRequest("not json"));
  assertEquals(broken.response.status, 500);
  const answer: unknown = await broken.response.json();
  assert(isRecord(answer) && typeof answer["error"] === "string" && answer["error"].length > 0, JSON.stringify(answer));
  assertEquals([...missing.requests, ...broken.requests], []);
});

Deno.test("generate-campaign-images: without a Leonardo key it answers 500 before any request", async () => {
  const noKey = await loadFunction("generate-campaign-images", { ...ENV, LEONARDO_API_KEY: "" });
  const { response, requests } = await run(jobRequest({ job_id: JOB_ID, job: jobRow({ asset_id: AD_ID }) }), {}, noKey);
  assertEquals(response.status, 500);
  assertEquals(await response.json(), { error: "LEONARDO_API_KEY not configured" });
  assertEquals(requests, []);
});

Deno.test("generate-campaign-images: a missing campaign answers 500 after reading the style and the campaign", async () => {
  const { response, requests } = await run(jobRequest({ job_id: JOB_ID, job: jobRow({ asset_id: AD_ID }) }), { campaign: null });
  assertEquals(response.status, 500);
  assertEquals(await response.json(), { error: "Campaign not found" });
  assertEquals(summary(requests), [
    `GET ${URL_BASE}/rest/v1/app_settings?select=value&key=eq.leonardo_style_id`,
    `GET ${URL_BASE}/rest/v1/campaigns?select=*,avatars(*),products(*)&id=eq.${CAMPAIGN_ID}`,
  ]);
});

Deno.test("generate-campaign-images: one asset makes one image, stored privately under the campaign owner, and the campaign is reconciled", async () => {
  const path = storagePath(AD_ID, 0, START + 3000);
  const { response, requests } = await run(
    jobRequest({ job_id: JOB_ID, job: jobRow({ asset_id: AD_ID }) }),
    { uploads: { [path]: stored(path) } },
  );
  assertEquals(response.status, 200);
  assertEquals(await response.json(), { success: true, images_generated: 1 });
  assertEquals(summary(requests), [
    `GET ${URL_BASE}/rest/v1/app_settings?select=value&key=eq.leonardo_style_id`,
    `GET ${URL_BASE}/rest/v1/campaigns?select=*,avatars(*),products(*)&id=eq.${CAMPAIGN_ID}`,
    `PATCH ${URL_BASE}/rest/v1/campaigns?id=eq.${CAMPAIGN_ID}`,
    `GET ${URL_BASE}/rest/v1/ai_prompts?select=prompt_key,system_prompt,user_prompt,is_active&is_active=eq.true`,
    `GET ${URL_BASE}/rest/v1/campaign_assets?select=*&id=eq.${AD_ID}`,
    `GET ${URL_BASE}/rest/v1/campaign_asset_images?select=id,status,file_path,public_url&campaign_asset_id=eq.${AD_ID}&variation_index=eq.0`,
    `POST ${URL_BASE}/rest/v1/campaign_asset_images?on_conflict=campaign_asset_id,variation_index&columns="campaign_asset_id","campaign_id","variation_index","prompt","status"&select=id`,
    `POST ${URL_BASE}/rest/v1/generation_logs?columns="user_id","campaign_id","automation_job_id","event_type","message","level","metadata"`,
    `POST ${LEONARDO}/v2/generations`,
    `GET ${LEONARDO}/v1/generations/gen-1`,
    `GET ${CDN}/gen-1/image.png`,
    `POST ${URL_BASE}/storage/v1/object/campaign-assets/${path}`,
    `PATCH ${URL_BASE}/rest/v1/campaign_asset_images?id=eq.${IMAGE_ID}`,
    `PATCH ${URL_BASE}/rest/v1/campaign_assets?id=eq.${AD_ID}`,
    `POST ${URL_BASE}/rest/v1/generation_logs?columns="user_id","campaign_id","automation_job_id","event_type","message","level","metadata"`,
    ...RECONCILE,
  ]);
  const campaignUpdates = find(requests, "PATCH", `${URL_BASE}/rest/v1/campaigns`).map(bodyOf);
  assertEquals(campaignUpdates, [{ status: "generating" }, { status: "completed" }]);
  assertEquals(bodyOf(find(requests, "POST", `${URL_BASE}/rest/v1/campaign_asset_images`)[0]), [{
    campaign_asset_id: AD_ID,
    campaign_id: CAMPAIGN_ID,
    variation_index: 0,
    prompt: AD_PROMPT,
    status: "generating",
  }]);

  const [create] = find(requests, "POST", `${LEONARDO}/v2/generations`);
  assertEquals(create?.headers["authorization"], "Bearer leonardo-key");
  assertEquals(bodyOf(create), {
    model: "gemini-2.5-flash-image",
    parameters: {
      width: 1024,
      height: 1024,
      prompt: `Generate a NEW image for variation 1: ${AD_PROMPT.slice(0, 380)}`,
      quantity: 1,
      style_ids: [STYLE_ID],
      prompt_enhance: "OFF",
    },
    public: false,
  });
  const [poll] = find(requests, "GET", `${LEONARDO}/v1/generations`);
  assertEquals(poll?.headers["authorization"], "Bearer leonardo-key");
  assertEquals(find(requests, "GET", CDN)[0]?.headers["authorization"], undefined);

  const [upload] = find(requests, "POST", `${URL_BASE}/storage/v1/object/campaign-assets`);
  assertEquals(upload?.headers["x-upsert"], "true");
  assertEquals(upload?.headers["authorization"], "Bearer service-role-key");
  assertEquals(imageUpdates(requests), [{ status: "completed", file_path: path, public_url: null, error_message: null }]);
  assertEquals(bodyOf(find(requests, "PATCH", `${URL_BASE}/rest/v1/campaign_assets`)[0]), { preview_url: null });
  assertEquals(logEvents(requests), [
    ["image_generating", "info", "Generating image for ad_copy variation 0"],
    ["image_completed", "info", "Image generated for ad_copy variation 0"],
  ]);
  const [firstLog] = find(requests, "POST", `${URL_BASE}/rest/v1/generation_logs`);
  assertEquals(bodyOf(firstLog), [{
    user_id: USER_ID,
    campaign_id: CAMPAIGN_ID,
    automation_job_id: JOB_ID,
    event_type: "image_generating",
    message: "Generating image for ad_copy variation 0",
    level: "info",
    metadata: {},
  }]);
});

Deno.test("generate-campaign-images: the style comes from a string or a {value} setting, else the default", async () => {
  const cases: [Row | null, string][] = [
    [{ value: { value: "nested-style" } }, "nested-style"],
    [{ value: { other: 1 } }, DEFAULT_STYLE_ID],
    [null, DEFAULT_STYLE_ID],
  ];
  for (const [styleSetting, styleId] of cases) {
    const path = storagePath(AD_ID, 0, START + 3000);
    const { requests } = await run(
      jobRequest({ job_id: JOB_ID, job: jobRow({ asset_id: AD_ID }) }),
      { styleSetting, uploads: { [path]: stored(path) } },
    );
    const body = bodyOf(find(requests, "POST", `${LEONARDO}/v2/generations`)[0]);
    assertEquals(isRecord(body) && isRecord(body["parameters"]) ? body["parameters"]["style_ids"] : body, [styleId]);
  }
});

Deno.test("generate-campaign-images: without an asset id it lists the campaign's completed image assets and skips those without text", async () => {
  const path = storagePath(AD_ID, 0, START + 3000);
  const { response, requests } = await run(
    jobRequest({ job_id: JOB_ID, job: jobRow({ campaign_id: CAMPAIGN_ID }) }),
    {
      assets: [assetRow(AD_ID, "ad_copy"), assetRow(PROMPTS_ID, "email_copy", { text_content: "" })],
      uploads: { [path]: stored(path) },
    },
  );
  assertEquals(await response.json(), { success: true, images_generated: 1 });
  const assetReads = summary(find(requests, "GET", `${URL_BASE}/rest/v1/campaign_assets`));
  assertEquals(assetReads, [
    `GET ${URL_BASE}/rest/v1/campaign_assets?select=id,asset_type&campaign_id=eq.${CAMPAIGN_ID}&status=eq.completed&asset_type=in.(ad_copy,social_captions,email_copy,banner_graphics,image_prompts,landing_page_copy,blog_post)`,
    `GET ${URL_BASE}/rest/v1/campaign_assets?select=*&id=eq.${AD_ID}`,
    `GET ${URL_BASE}/rest/v1/campaign_assets?select=*&id=eq.${PROMPTS_ID}`,
  ]);
  assertEquals(find(requests, "POST", `${LEONARDO}/v2/generations`).length, 1);
});

Deno.test("generate-campaign-images: a completed image is kept and counted, and nothing is generated", async () => {
  const { response, requests } = await run(
    jobRequest({ job_id: JOB_ID, job: jobRow({ asset_id: AD_ID }) }),
    { images: [{ id: IMAGE_ID, campaign_asset_id: AD_ID, variation_index: 0, status: "completed", file_path: "old.png", public_url: null }] },
  );
  assertEquals(await response.json(), { success: true, images_generated: 1 });
  assertEquals(find(requests, "POST", LEONARDO), []);
  assertEquals(imageUpdates(requests), []);
});

Deno.test("generate-campaign-images: force_regenerate redoes a completed image in place", async () => {
  const path = storagePath(AD_ID, 0, START + 3000);
  const { response, requests } = await run(
    jobRequest({ job_id: JOB_ID, job: jobRow({ asset_id: AD_ID, force_regenerate: true }) }),
    {
      images: [{ id: "existing-image", campaign_asset_id: AD_ID, variation_index: 0, status: "completed", file_path: "old.png", public_url: null }],
      uploads: { [path]: stored(path) },
    },
  );
  assertEquals(await response.json(), { success: true, images_generated: 1 });
  assertEquals(find(requests, "POST", `${URL_BASE}/rest/v1/campaign_asset_images`), []);
  assertEquals(summary(find(requests, "PATCH", `${URL_BASE}/rest/v1/campaign_asset_images`)), [
    `PATCH ${URL_BASE}/rest/v1/campaign_asset_images?id=eq.existing-image`,
    `PATCH ${URL_BASE}/rest/v1/campaign_asset_images?id=eq.existing-image`,
  ]);
  assertEquals(imageUpdates(requests), [
    { status: "generating", prompt: AD_PROMPT, error_message: null },
    { status: "completed", file_path: path, public_url: null, error_message: null },
  ]);
});

Deno.test("generate-campaign-images: a regeneration redoes only its variation of a structured image_prompts asset", async () => {
  const items = [
    { prompt_text: "Croissants on a marble counter" },
    { prompt_text: "Baker\nkneading dough at dawn, flour in the air" },
    { prompt_text: "Box of pastries on a doorstep" },
  ];
  const path = storagePath(PROMPTS_ID, 1, START + 3000);
  const { response, requests } = await run(
    jobRequest({
      job_id: JOB_ID,
      job: jobRow({ asset_id: PROMPTS_ID, variation_index: 1 }, { job_type: "campaign_regenerate_image" }),
    }),
    {
      assets: [assetRow(PROMPTS_ID, "image_prompts", { content: { structured: { image_prompts: items } } })],
      images: [{ id: "existing-image", campaign_asset_id: PROMPTS_ID, variation_index: 1, status: "completed", file_path: "old.png", public_url: null }],
      uploads: { [path]: stored(path) },
    },
  );
  assertEquals(await response.json(), { success: true, images_generated: 1 });
  assertEquals(generationPrompts(requests), [
    "Generate a NEW image for variation 2: Baker kneading dough at dawn, flour in the air",
  ]);
  assertEquals(find(requests, "PATCH", `${URL_BASE}/rest/v1/campaign_assets`), []);
  assertEquals(imageUpdates(requests)[1], { status: "completed", file_path: path, public_url: null, error_message: null });
});

Deno.test("generate-campaign-images: structured image prompts under 10 characters are skipped", async () => {
  const items = [{ prompt_text: "Too short" }, { prompt_text: "" }, { prompt_text: "Croissants on a marble counter" }];
  const path = storagePath(PROMPTS_ID, 2, START + 3000);
  const { response, requests } = await run(
    jobRequest({ job_id: JOB_ID, job: jobRow({ asset_id: PROMPTS_ID }) }),
    {
      assets: [assetRow(PROMPTS_ID, "image_prompts", { content: { structured: { image_prompts: items } } })],
      uploads: { [path]: stored(path) },
    },
  );
  assertEquals(await response.json(), { success: true, images_generated: 1 });
  assertEquals(generationPrompts(requests), ["Generate a NEW image for variation 3: Croissants on a marble counter"]);
});

Deno.test("generate-campaign-images: unstructured image prompts are parsed from numbered and bold blocks", async () => {
  const text = [
    "# Image prompts",
    "1. **Hero Image:** Warm croissants on a wooden board",
    "soft morning light",
    "",
    "**Lifestyle (Social):** A parent sharing pastries at breakfast",
    "---",
    "2. Short one",
  ].join("\n");
  const first = storagePath(PROMPTS_ID, 0, START + 3000);
  const second = storagePath(PROMPTS_ID, 1, START + 8000);
  const { response, requests } = await run(
    jobRequest({ job_id: JOB_ID, job: jobRow({ asset_id: PROMPTS_ID }) }),
    {
      assets: [assetRow(PROMPTS_ID, "image_prompts", { text_content: text })],
      uploads: { [first]: stored(first), [second]: stored(second) },
    },
  );
  assertEquals(await response.json(), { success: true, images_generated: 2 });
  assertEquals(generationPrompts(requests), [
    "Generate a NEW image for variation 1: Hero Image: Warm croissants on a wooden board soft morning light",
    "Generate a NEW image for variation 2: Lifestyle (Social): A parent sharing pastries at breakfast",
  ]);
  assertEquals(summary(find(requests, "PATCH", `${URL_BASE}/rest/v1/campaign_assets`)), [
    `PATCH ${URL_BASE}/rest/v1/campaign_assets?id=eq.${PROMPTS_ID}`,
  ]);
});

Deno.test("generate-campaign-images: structured banners become one prompt each, with the user's instructions appended", async () => {
  const banners = [
    { size: "300x250", headline: "Fresh daily", visual_direction: "croissant close-up" },
    { size: "728x90", headline: "Order by 9am" },
  ];
  const first = storagePath(AD_ID, 0, START + 3000);
  const second = storagePath(AD_ID, 1, START + 8000);
  const { requests } = await run(
    jobRequest({ job_id: JOB_ID, job: jobRow({ asset_id: AD_ID, user_instructions: "Use warm tones" }) }),
    {
      assets: [assetRow(AD_ID, "banner_graphics", { content: { structured: { banner_items: banners } } })],
      uploads: { [first]: stored(first), [second]: stored(second) },
    },
  );
  const bannerPrompt = (size: string, visual: string, headline: string) =>
    `Professional digital banner ad for Example Bakery, size ${size}. Visual: ${visual}. Headline: "${headline}". High-impact, eye-catching, professional typography. Use warm tones`;
  const suffix = " PRIORITY user instruction: Use warm tones";
  assertEquals(generationPrompts(requests), [
    `Generate a NEW image for variation 1: ${bannerPrompt("300x250", "croissant close-up", "Fresh daily")}${suffix}`,
    `Generate a NEW image for variation 2: ${bannerPrompt("728x90", "clean modern design", "Order by 9am")}${suffix}`,
  ]);
});

Deno.test("generate-campaign-images: unstructured banners are split at ### headings, with size and headline read from each", async () => {
  const text = [
    "### Banner 1 (300x250)",
    "Headline: \"Fresh daily\"",
    "### Banner 2",
    "Body only",
  ].join("\n");
  const first = storagePath(AD_ID, 0, START + 3000);
  const second = storagePath(AD_ID, 1, START + 8000);
  const { requests } = await run(
    jobRequest({ job_id: JOB_ID, job: jobRow({ asset_id: AD_ID }) }),
    {
      assets: [assetRow(AD_ID, "banner_graphics", { text_content: text })],
      uploads: { [first]: stored(first), [second]: stored(second) },
    },
  );
  assertEquals(generationPrompts(requests), [
    'Generate a NEW image for variation 1: Professional 300x250 web banner ad for Example Bakery. Text: "Fresh daily". Clean modern design, bold typography, eye-catching.',
    "Generate a NEW image for variation 2: Professional web banner ad for Example Bakery. Clean modern design, bold typography, eye-catching.",
  ]);
});

Deno.test("generate-campaign-images: a landing page makes one image per section, at least five, with a custom prompt replacing the built one", async () => {
  const uploads: Record<string, () => Response> = {};
  for (let i = 0; i < 5; i++) {
    const path = storagePath(AD_ID, i, START + 3000 + i * 5000);
    uploads[path] = stored(path);
  }
  const { response, requests } = await run(
    jobRequest({ job_id: JOB_ID, job: jobRow({ asset_id: AD_ID, custom_prompt: "A sunny bakery storefront" }) }),
    { assets: [assetRow(AD_ID, "landing_page_copy", { text_content: "## Hero\nWelcome\n## Offer\nBuy now" })], uploads },
  );
  assertEquals(await response.json(), { success: true, images_generated: 5 });
  assertEquals(generationPrompts(requests), [0, 1, 2, 3, 4].map((i) => `Generate a NEW image for variation ${String(i + 1)}: A sunny bakery storefront`));
});

Deno.test("generate-campaign-images: a structured landing page makes hero, benefit, credibility and final images", async () => {
  const uploads: Record<string, () => Response> = {};
  for (let i = 0; i < 4; i++) {
    const path = storagePath(AD_ID, i, START + 3000 + i * 5000);
    uploads[path] = stored(path);
  }
  const { response, requests } = await run(
    jobRequest({ job_id: JOB_ID, job: jobRow({ asset_id: AD_ID }) }),
    { assets: [assetRow(AD_ID, "landing_page_copy", { content: { structured: { benefit_sections: [{ title: "Fresh" }] } } })], uploads },
  );
  assertEquals(await response.json(), { success: true, images_generated: 4 });
  const angles = ["modern and minimalist", "warm and inviting", "bold and dynamic", "elegant and sophisticated"];
  assertEquals(
    generationPrompts(requests),
    angles.map((angle, i) =>
      `Generate a NEW image for variation ${String(i + 1)}: ${angle} landing page hero image for Example Bakery pastries. Modern web design, professional photography, visually communicates value, conversion-focused. Section ${String(i + 1)}.`
    ),
  );
});

Deno.test("generate-campaign-images: the brand kit's palette and name are added to built prompts", async () => {
  const path = storagePath(AD_ID, 0, START + 3000);
  const { requests } = await run(
    jobRequest({ job_id: JOB_ID, job: jobRow({ asset_id: AD_ID }) }),
    {
      campaign: campaignRow({ brand_kit_id: BRAND_KIT_ID }),
      brandKit: { id: BRAND_KIT_ID, name: "Bakery Co", colors: ["#111", "#222", "#333", "#444", "#555", "#666"] },
      uploads: { [path]: stored(path) },
    },
  );
  assertEquals(summary(find(requests, "GET", `${URL_BASE}/rest/v1/brand_kits`)), [
    `GET ${URL_BASE}/rest/v1/brand_kits?select=id,name,tagline,voice_tone,colors,fonts,banned_words&id=eq.${BRAND_KIT_ID}`,
  ]);
  const prompt = `${AD_PROMPT} Brand style: use a palette of #111, #222, #333, #444, #555; clean, on-brand, consistent with Bakery Co aesthetic.`;
  assertEquals(bodyOf(find(requests, "POST", `${URL_BASE}/rest/v1/campaign_asset_images`)[0]), [{
    campaign_asset_id: AD_ID,
    campaign_id: CAMPAIGN_ID,
    variation_index: 0,
    prompt,
    status: "generating",
  }]);
  assertEquals(generationPrompts(requests), [`Generate a NEW image for variation 1: ${prompt.slice(0, 380)}`]);
});

Deno.test("generate-campaign-images: a long prompt is cut so the user's instruction still fits within 380 characters", async () => {
  const path = storagePath(AD_ID, 0, START + 3000);
  const sentence = "Warm bakery scene with fresh croissants. ";
  const instructions = "Show\n\nthe   storefront at night";
  const { requests } = await run(
    jobRequest({
      job_id: JOB_ID,
      job: jobRow({ asset_id: AD_ID, custom_prompt: sentence.repeat(10), user_instructions: instructions }),
    }),
    { uploads: { [path]: stored(path) } },
  );
  assertEquals(bodyOf(find(requests, "POST", `${URL_BASE}/rest/v1/campaign_asset_images`)[0]), [{
    campaign_asset_id: AD_ID,
    campaign_id: CAMPAIGN_ID,
    variation_index: 0,
    prompt: `${sentence.repeat(10)}\n\nIMPORTANT additional instructions from the user: ${instructions}`,
    status: "generating",
  }]);
  const cut = `${sentence.repeat(7)}Warm bakery scene with fresh croissan PRIORITY user instruction: Show the storefront at night`;
  assertEquals(cut.length, 380);
  assertEquals(generationPrompts(requests), [`Generate a NEW image for variation 1: ${cut}`]);
});

Deno.test("generate-campaign-images: a JPEG or WebP download is stored with its own extension and type", async () => {
  for (const [contentType, extension] of [["image/jpeg", "jpg"], ["image/webp", "webp"]] as const) {
    const path = storagePath(AD_ID, 0, START + 3000, extension);
    const { requests } = await run(
      jobRequest({ job_id: JOB_ID, job: jobRow({ asset_id: AD_ID }) }),
      {
        download: () => new Response(IMAGE_BYTES, { headers: { "content-type": contentType } }),
        uploads: { [path]: stored(path) },
      },
    );
    const [upload] = find(requests, "POST", `${URL_BASE}/storage/v1/object/campaign-assets`);
    assertEquals(upload?.url, `${URL_BASE}/storage/v1/object/campaign-assets/${path}`);
    assertEquals(imageUpdates(requests), [{ status: "completed", file_path: path, public_url: null, error_message: null }]);
  }
});

Deno.test("generate-campaign-images: an image row without an id is logged and skipped", async () => {
  const { response, requests, logs } = await run(
    jobRequest({ job_id: JOB_ID, job: jobRow({ asset_id: AD_ID }) }),
    { insertedImageId: null },
  );
  assertEquals(await response.json(), { success: true, images_generated: 0 });
  assertEquals(find(requests, "POST", LEONARDO), []);
  assertEquals(logs, [{ level: "error", args: [`Failed to get image record ID for ${AD_ID} v0`] }]);
});

Deno.test("generate-campaign-images: each Leonardo or storage failure marks the image failed and the job still succeeds", async () => {
  const path = storagePath(AD_ID, 0, START + 3000);
  const cases: [string, World][] = [
    [
      'LeonardoAI request failed: 400 — {"error":"Invalid style","path":"$","code":"unexpected"}',
      { create: [() => Response.json({ error: "Invalid style", path: "$", code: "unexpected" }, { status: 400 })] },
    ],
    ["LeonardoAI did not return a generationId", { create: [() => Response.json({ generate: {} })] }],
    ["LeonardoAI generation failed", { poll: [(id) => generation(id, "FAILED")] }],
    ["Failed to download generated image: 404", { download: () => new Response("Not Found", { status: 404 }) }],
    [
      "Upload failed: The resource already exists",
      {
        uploads: {
          [path]: () => Response.json({ statusCode: "409", error: "Duplicate", message: "The resource already exists" }, { status: 400 }),
        },
      },
    ],
  ];
  for (const [message, world] of cases) {
    const { response, requests, logs } = await run(jobRequest({ job_id: JOB_ID, job: jobRow({ asset_id: AD_ID }) }), world);
    assertEquals(response.status, 200, message);
    assertEquals(await response.json(), { success: true, images_generated: 0 }, message);
    assertEquals(imageUpdates(requests), [{ status: "failed", error_message: message }], message);
    assertEquals(logEvents(requests), [
      ["image_generating", "info", "Generating image for ad_copy variation 0"],
      ["image_failed", "error", `Image generation failed for ad_copy: ${message}`],
    ], message);
    assertEquals(find(requests, "PATCH", `${URL_BASE}/rest/v1/campaign_assets`), [], message);
    assertEquals(logs.map((line) => [line.level, line.args[0]]), [["error", `Image gen failed for ${AD_ID} v0:`]], message);
    assertEquals(find(requests, "PATCH", `${URL_BASE}/rest/v1/campaigns`).map(bodyOf).at(-1), { status: "completed" }, message);
  }
});

Deno.test("generate-campaign-images: a generation id is also read from sdGenerationJob, generationId or id", async () => {
  const answers = [
    { sdGenerationJob: { generationId: "gen-1" } },
    { generationId: "gen-1" },
    { id: "gen-1" },
  ];
  for (const answer of answers) {
    const path = storagePath(AD_ID, 0, START + 3000);
    const { response, requests } = await run(
      jobRequest({ job_id: JOB_ID, job: jobRow({ asset_id: AD_ID }) }),
      { create: [() => Response.json(answer)], uploads: { [path]: stored(path) } },
    );
    assertEquals(await response.json(), { success: true, images_generated: 1 }, JSON.stringify(answer));
    assertEquals(summary(find(requests, "GET", `${LEONARDO}/v1/generations`)), [`GET ${LEONARDO}/v1/generations/gen-1`]);
  }
});

Deno.test("generate-campaign-images: a poll that errors or is still pending is retried every 3 seconds", async () => {
  const path = storagePath(AD_ID, 0, START + 9000);
  const { response, requests } = await run(
    jobRequest({ job_id: JOB_ID, job: jobRow({ asset_id: AD_ID }) }),
    {
      poll: [
        () => new Response("Bad Gateway", { status: 502 }),
        (id) => generation(id, "PENDING"),
        (id) => generation(id, "COMPLETE", [`${CDN}/${id}/image.png`]),
      ],
      uploads: { [path]: stored(path) },
    },
  );
  assertEquals(await response.json(), { success: true, images_generated: 1 });
  assertEquals(find(requests, "GET", `${LEONARDO}/v1/generations`).length, 3);
});

Deno.test("generate-campaign-images: a generation still pending after 20 polls fails, and past the deadline the job answers 202 to be retried", async () => {
  const items = [{ prompt_text: "Croissants on a marble counter" }, { prompt_text: "Box of pastries on a doorstep" }];
  const { response, requests } = await run(
    jobRequest({ job_id: JOB_ID, job: jobRow({ asset_id: PROMPTS_ID }) }),
    {
      assets: [assetRow(PROMPTS_ID, "image_prompts", { content: { structured: { image_prompts: items } } })],
      poll: [(id) => generation(id, "PENDING")],
    },
  );
  assertEquals(response.status, 202);
  assertEquals(await response.json(), { error: "Partial: generated 0 images, need retry for remaining" });
  assertEquals(find(requests, "GET", `${LEONARDO}/v1/generations`).length, 20);
  assertEquals(find(requests, "POST", `${LEONARDO}/v2/generations`).length, 1);
  assertEquals(imageUpdates(requests), [{ status: "failed", error_message: "LeonardoAI generation timed out after 60 seconds" }]);
  assertEquals(logEvents(requests).slice(-1), [
    ["image_batch_partial", "warn", "Generated 0 images before deadline, will continue on retry"],
  ]);
  assertEquals(summary(requests).slice(-4, -1), RECONCILE);
});

Deno.test("generate-campaign-images: another active job on the campaign keeps it generating", async () => {
  const path = storagePath(AD_ID, 0, START + 3000);
  const world: World = { uploads: { [path]: stored(path) } };
  const withActiveJob = routes(world).map((route): Route =>
    route.url === `${URL_BASE}/rest/v1/automation_jobs`
      ? { ...route, respond: () => Response.json([{ job_type: "campaign_build_zip", status: "queued", locked_at: null }]) }
      : route
  );
  const result = await run(jobRequest({ job_id: JOB_ID, job: jobRow({ asset_id: AD_ID }) }), withActiveJob);
  assertEquals(find(result.requests, "PATCH", `${URL_BASE}/rest/v1/campaigns`).map(bodyOf), [
    { status: "generating" },
    { status: "generating" },
  ]);
});
