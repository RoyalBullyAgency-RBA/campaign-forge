// Pins what generate-ai-chat-images does today: only POST with a Bearer token
// gets in; the service-role key or internal secret is an internal call,
// proven by an ai_chat_image job for the conversation's owner, and anything
// else must be the conversation's signed-in owner; it needs a uuid
// message_id naming a completed asset message; it fulfils the message's
// image rows (all, or only_index's), skipping completed ones unless
// targeted; for each it asks Leonardo for a generation, polls it, downloads
// the image and stores it in ai-chat-files under the owner; a failed image is
// marked failed and logged; it answers 500 when every image failed, and
// records the error on the job when it throws. The auth server, the
// database, storage and Leonardo are faked at fetch, behind the real
// Supabase client. The function waits on timers between polls and images,
// so each call runs on a fake clock that jumps to the next timer.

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

const OWNER_ID = "c4d5e6f7-0819-4a2b-83c4-d5e6f7a8b9c0";
const OTHER_USER_ID = "d5e6f708-192a-4b3c-94d5-e6f7a8b9c0d1";
const MESSAGE_ID = "e6f70819-2a3b-4c4d-a5e6-f7a8b9c0d1e2";
const CONVERSATION_ID = "f708192a-3b4c-4d5e-b6f7-a8b9c0d1e2f3";
const JOB_ID = "08192a3b-4c5d-4e6f-87a8-b9c0d1e2f3a4";
const IMAGE_0 = "192a3b4c-5d6e-4f70-98b9-c0d1e2f3a4b5";
const IMAGE_1 = "2a3b4c5d-6e7f-4081-a9c0-d1e2f3a4b5c6";
const STYLE_ID = "7f3a9c2e-1d4b-4e8f-a6c5-3b2d1e0f9a8c";
const DEFAULT_STYLE_ID = "111dc692-d470-4eec-b791-3475abac4c46";
const START = Date.UTC(2026, 10, 29, 11, 0, 0);

const fn = await loadFunction("generate-ai-chat-images", ENV);

type Row = Record<string, unknown>;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

function imagesRequest(body: unknown, authorization: string | null = "Bearer service-role-key", method = "POST") {
  const headers = new Headers({ "Content-Type": "application/json" });
  if (authorization !== null) headers.set("Authorization", authorization);
  return new Request(`${URL_BASE}/functions/v1/generate-ai-chat-images`, {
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
  return { id, variation_index: variation, prompt: `Sunlit bakery counter, variation ${String(variation)}`, status: "queued", file_path: null, ...overrides };
}

const MESSAGE = {
  id: MESSAGE_ID,
  conversation_id: CONVERSATION_ID,
  message_kind: "asset",
  asset_type: "image_prompts",
  generation_status: "completed",
};
const JOB = { id: JOB_ID, user_id: OWNER_ID, job_type: "ai_chat_image", payload: { message_id: MESSAGE_ID } };

/** Leonardo's v1 poll answer for a generation in the given state. */
function generation(id: string, status: string, urls: string[] = []) {
  return Response.json({
    generations_by_pk: {
      id,
      status,
      prompt: "faked",
      modelId: "gemini-2.5-flash-image",
      createdAt: "2026-11-29T11:00:00.000Z",
      generated_images: urls.map((url, i) => ({ id: `${id}-image-${String(i)}`, url, nsfw: false, likeCount: 0 })),
    },
  });
}

interface World {
  /** The message, or null when there is none. */
  message?: Row | null;
  /** The message's conversation, or null when there is none. */
  conversation?: Row | null;
  /** The job row the internal call names, or null when there is none. */
  job?: Row | null;
  /** The message's image rows; the list read filters them by only_index. */
  images?: Row[];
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
 * function: reads give the world's rows (a maybeSingle() GET reads a list),
 * writes succeed, each generation completes on its first poll with one image
 * on Leonardo's CDN, the download serves its bytes and every upload is stored.
 */
function routes(world: World = {}, caller = OWNER_ID): Route[] {
  const message = world.message === undefined ? MESSAGE : world.message;
  const conversation = world.conversation === undefined ? { id: CONVERSATION_ID, user_id: OWNER_ID } : world.conversation;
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
      return answer ? answer(creates) : Response.json({ generate: { generationId: `gen-${String(creates)}`, cost: { amount: 8 } } });
    },
  }];
  for (let i = 1; i <= 6; i++) {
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
  for (let variation = 0; variation < 4; variation++) {
    for (const extension of ["png", "jpg", "webp"]) {
      const path = storagePath(variation, extension);
      uploads.push({
        method: "POST",
        url: `${URL_BASE}/storage/v1/object/ai-chat-files/${path}`,
        respond: () => world.upload ? world.upload() : Response.json({ Key: `ai-chat-files/${path}`, Id: "3b4c5d6e-7f80-4192-b0d1-e2f3a4b5c6d7" }),
      });
    }
  }
  return [
    signedIn(caller),
    rest("GET", "ai_chat_messages", () => Response.json(message ? [message] : [])),
    rest("GET", "ai_chat_conversations", () => Response.json(conversation ? [conversation] : [])),
    rest("GET", "automation_jobs", () => Response.json(job ? [job] : [])),
    rest("PATCH", "automation_jobs", noContent),
    rest("GET", "ai_chat_message_images", (request) => {
      const only = new URL(request.url).searchParams.get("variation_index");
      return Response.json(images.filter((image) => only === null || `eq.${String(image["variation_index"])}` === only));
    }),
    rest("PATCH", "ai_chat_message_images", noContent),
    rest("GET", "app_settings", () => Response.json(styleSetting ? [styleSetting] : [])),
    rest("POST", "generation_logs", created),
    ...leonardo,
    ...uploads,
  ];
}

function storagePath(variation: number, extension = "png") {
  return `${OWNER_ID}/chat-images/${MESSAGE_ID}/v${String(variation)}.${extension}`;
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
  return find(requests, "PATCH", `${URL_BASE}/rest/v1/ai_chat_message_images`).map((r) => [
    decodeURIComponent(new URL(r.url).search),
    bodyOf(r),
  ]);
}

function logRows(requests: RecordedRequest[]): unknown[] {
  return find(requests, "POST", `${URL_BASE}/rest/v1/generation_logs`).map(bodyOf);
}

const MESSAGE_READ =
  `GET ${URL_BASE}/rest/v1/ai_chat_messages?select=id,conversation_id,message_kind,asset_type,generation_status&id=eq.${MESSAGE_ID}`;
const CONVERSATION_READ = `GET ${URL_BASE}/rest/v1/ai_chat_conversations?select=id,user_id&id=eq.${CONVERSATION_ID}`;
const JOB_READ = `GET ${URL_BASE}/rest/v1/automation_jobs?select=id,user_id,job_type,payload&id=eq.${JOB_ID}`;
const IMAGES_READ =
  `GET ${URL_BASE}/rest/v1/ai_chat_message_images?select=id,variation_index,prompt,status,file_path&message_id=eq.${MESSAGE_ID}&order=variation_index.asc&limit=4`;
const STYLE_READ = `GET ${URL_BASE}/rest/v1/app_settings?select=value&key=eq.leonardo_style_id`;
const LOG = `POST ${URL_BASE}/rest/v1/generation_logs`;
const BODY = { message_id: MESSAGE_ID, job_id: JOB_ID };

Deno.test("generate-ai-chat-images: a preflight gets the CORS headers, any other method but POST is 405, and nothing is called", async () => {
  const preflight = await run(new Request(`${URL_BASE}/functions/v1/generate-ai-chat-images`, { method: "OPTIONS" }));
  assertEquals(preflight.response.status, 200);
  assertEquals(await preflight.response.text(), "");
  assertEquals(preflight.response.headers.get("Access-Control-Allow-Origin"), "*");
  const get = await run(imagesRequest(null, "Bearer service-role-key", "GET"));
  assertEquals(get.response.status, 405);
  assertEquals(await get.response.json(), { error: "Method not allowed" });
  assertEquals([...preflight.requests, ...get.requests], []);
});

Deno.test("generate-ai-chat-images: without a Bearer token it is 401 and calls nothing; a user token auth rejects is 401 after the auth check", async () => {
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

Deno.test("generate-ai-chat-images: a missing, non-uuid or unreadable message_id is 400 before any row is read", async () => {
  for (const body of [{}, { message_id: "message-1" }, { message_id: 7 }, "not json"]) {
    const { response, requests } = await run(imagesRequest(body));
    assertEquals(response.status, 400, JSON.stringify(body));
    assertEquals(await response.json(), { error: "message_id is required" });
    assertEquals(requests, []);
  }
});

Deno.test("generate-ai-chat-images: a JSON null body throws reading message_id and answers 500, with no job to record it on", async () => {
  const { response, requests, logs } = await run(imagesRequest(null));
  assertEquals(response.status, 500);
  const answer: unknown = await response.json();
  assertEquals(isRecord(answer) && typeof answer["error"] === "string" && answer["error"].includes("message_id"), true, JSON.stringify(answer));
  assertEquals(requests, []);
  assertEquals(logs.map((line) => [line.level, line.args[0]]), [["error", "generate-ai-chat-images error:"]]);
});

Deno.test("generate-ai-chat-images: a missing message or conversation is 404, and an internal call without job_id is 400", async () => {
  const noMessage = await run(imagesRequest(BODY), routes({ message: null }));
  assertEquals(noMessage.response.status, 404);
  assertEquals(await noMessage.response.json(), { error: "Message not found" });
  assertEquals(summary(noMessage.requests), [MESSAGE_READ]);

  const noConversation = await run(imagesRequest(BODY), routes({ conversation: null }));
  assertEquals(noConversation.response.status, 404);
  assertEquals(await noConversation.response.json(), { error: "Conversation not found" });
  assertEquals(summary(noConversation.requests), [MESSAGE_READ, CONVERSATION_READ]);

  const noJob = await run(imagesRequest({ message_id: MESSAGE_ID }, "Bearer internal-secret"));
  assertEquals(noJob.response.status, 400);
  assertEquals(await noJob.response.json(), { error: "Internal call requires job_id" });
  assertEquals(summary(noJob.requests), [MESSAGE_READ, CONVERSATION_READ]);
});

Deno.test("generate-ai-chat-images: an internal call is 403 unless its job is the owner's ai_chat_image job for this message", async () => {
  const jobs: (Row | null)[] = [
    null,
    { ...JOB, job_type: "standalone_asset_image" },
    { ...JOB, user_id: OTHER_USER_ID },
    { ...JOB, payload: { message_id: IMAGE_0 } },
    { ...JOB, payload: null },
  ];
  for (const job of jobs) {
    const { response, requests } = await run(imagesRequest(BODY), routes({ job }));
    assertEquals(response.status, 403, JSON.stringify(job));
    assertEquals(await response.json(), { error: "Forbidden" });
    assertEquals(summary(requests), [MESSAGE_READ, CONVERSATION_READ, JOB_READ]);
  }
});

Deno.test("generate-ai-chat-images: a signed-in user who doesn't own the conversation is 403; the owner gets in without a job", async () => {
  const other = await run(imagesRequest({ message_id: MESSAGE_ID }, "Bearer user-jwt"), routes({}, OTHER_USER_ID));
  assertEquals(other.response.status, 403);
  assertEquals(await other.response.json(), { error: "Forbidden" });
  assertEquals(summary(other.requests), [`GET ${URL_BASE}/auth/v1/user`, MESSAGE_READ, CONVERSATION_READ]);

  const owner = await run(imagesRequest({ message_id: MESSAGE_ID }, "Bearer user-jwt"), routes({ images: [] }));
  assertEquals(owner.response.status, 200);
  assertEquals(await owner.response.json(), { ok: true, processed: 0, success: 0, failure: 0 });
  assertEquals(summary(owner.requests), [`GET ${URL_BASE}/auth/v1/user`, MESSAGE_READ, CONVERSATION_READ, IMAGES_READ]);
  assertEquals(owner.requests[1]?.headers["authorization"], "Bearer service-role-key");
});

Deno.test("generate-ai-chat-images: a message that isn't a completed asset is 400 before its images are read", async () => {
  for (const message of [{ ...MESSAGE, message_kind: "text" }, { ...MESSAGE, generation_status: "generating" }]) {
    const { response, requests } = await run(imagesRequest(BODY), routes({ message }));
    assertEquals(response.status, 400, JSON.stringify(message));
    assertEquals(await response.json(), { error: "Only completed deliverables can have images" });
    assertEquals(summary(requests), [MESSAGE_READ, CONVERSATION_READ, JOB_READ]);
  }
});

Deno.test("generate-ai-chat-images: without a Leonardo key it answers 500 and records the error on the job", async () => {
  const noKey = await loadFunction("generate-ai-chat-images", { ...ENV, LEONARDO_API_KEY: "" });
  const { response, requests } = await run(imagesRequest(BODY), routes(), noKey);
  assertEquals(response.status, 500);
  assertEquals(await response.json(), { error: "Image generation is not configured" });
  assertEquals(summary(requests), [MESSAGE_READ, CONVERSATION_READ, JOB_READ, IMAGES_READ, `PATCH ${URL_BASE}/rest/v1/automation_jobs?id=eq.${JOB_ID}`]);
  assertEquals(bodyOf(requests[4]), { last_error: "Image generation is not configured" });
});

Deno.test("generate-ai-chat-images: it generates each image, stores it under the owner and marks it completed", async () => {
  const images = [imageRow(IMAGE_0, 0), imageRow(IMAGE_1, 1, { status: "failed" })];
  const { response, requests } = await run(imagesRequest(BODY), routes({ images }));
  assertEquals(response.status, 200);
  assertEquals(await response.json(), { ok: true, processed: 2, success: 2, failure: 0 });
  assertEquals(summary(requests), [
    MESSAGE_READ,
    CONVERSATION_READ,
    JOB_READ,
    IMAGES_READ,
    STYLE_READ,
    `PATCH ${URL_BASE}/rest/v1/ai_chat_message_images?id=eq.${IMAGE_0}`,
    `POST ${LEONARDO}/v2/generations`,
    `GET ${LEONARDO}/v1/generations/gen-1`,
    `GET ${CDN}/gen-1/image`,
    `POST ${URL_BASE}/storage/v1/object/ai-chat-files/${storagePath(0)}`,
    `PATCH ${URL_BASE}/rest/v1/ai_chat_message_images?id=eq.${IMAGE_0}`,
    `PATCH ${URL_BASE}/rest/v1/ai_chat_message_images?id=eq.${IMAGE_1}`,
    `POST ${LEONARDO}/v2/generations`,
    `GET ${LEONARDO}/v1/generations/gen-2`,
    `GET ${CDN}/gen-2/image`,
    `POST ${URL_BASE}/storage/v1/object/ai-chat-files/${storagePath(1)}`,
    `PATCH ${URL_BASE}/rest/v1/ai_chat_message_images?id=eq.${IMAGE_1}`,
    LOG,
  ]);

  const [create] = find(requests, "POST", `${LEONARDO}/v2/generations`);
  assertEquals(create?.headers["authorization"], "Bearer leonardo-key");
  assertEquals(bodyOf(create), {
    model: "gemini-2.5-flash-image",
    parameters: {
      width: 1024,
      height: 1024,
      prompt: "Generate an image: Sunlit bakery counter, variation 0",
      quantity: 1,
      style_ids: [STYLE_ID],
      prompt_enhance: "OFF",
    },
    public: false,
  });
  assertEquals(find(requests, "GET", `${LEONARDO}/v1/generations/`)[0]?.headers["authorization"], "Bearer leonardo-key");
  const [upload] = find(requests, "POST", `${URL_BASE}/storage/`);
  assertEquals(upload?.headers["authorization"], "Bearer service-role-key");
  assertEquals(upload?.headers["x-upsert"], "true");

  assertEquals(imageUpdates(requests), [
    [`?id=eq.${IMAGE_0}`, { status: "generating", error_message: null }],
    [`?id=eq.${IMAGE_0}`, { status: "completed", file_path: storagePath(0), mime_type: "image/png", width: 1024, height: 1024, error_message: null }],
    [`?id=eq.${IMAGE_1}`, { status: "generating", error_message: null }],
    [`?id=eq.${IMAGE_1}`, { status: "completed", file_path: storagePath(1), mime_type: "image/png", width: 1024, height: 1024, error_message: null }],
  ]);
  assertEquals(logRows(requests), [{
    user_id: OWNER_ID,
    campaign_id: null,
    automation_job_id: JOB_ID,
    level: "info",
    event_type: "standalone_chat_images_done",
    message: "Chat images finished — 2 succeeded, 0 failed",
    metadata: { message_id: MESSAGE_ID, processed: 2, asset_type: "image_prompts" },
  }]);
});

Deno.test("generate-ai-chat-images: a completed image is skipped unless only_index targets it", async () => {
  const done = imageRow(IMAGE_0, 0, { status: "completed", file_path: storagePath(0) });
  const skipped = await run(imagesRequest(BODY), routes({ images: [done] }));
  assertEquals(await skipped.response.json(), { ok: true, processed: 0, success: 1, failure: 0 });
  assertEquals(summary(skipped.requests), [MESSAGE_READ, CONVERSATION_READ, JOB_READ, IMAGES_READ, STYLE_READ, LOG]);

  const targeted = await run(imagesRequest({ ...BODY, only_index: 0 }), routes({ images: [done, imageRow(IMAGE_1, 1)] }));
  assertEquals(await targeted.response.json(), { ok: true, processed: 1, success: 1, failure: 0 });
  assertEquals(summary(targeted.requests)[3], `${IMAGES_READ}&variation_index=eq.0`);
  assertEquals(imageUpdates(targeted.requests).map(([query]) => query), [`?id=eq.${IMAGE_0}`, `?id=eq.${IMAGE_0}`]);
});

Deno.test("generate-ai-chat-images: the style comes from app_settings as a string or { value }, else the default", async () => {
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

Deno.test("generate-ai-chat-images: it reads each generation id shape, polls past a non-OK and a pending answer, and names the file by content type", async () => {
  const shapes: [Row, string][] = [
    [{ sdGenerationJob: { generationId: "gen-1" } }, "png"],
    [{ generationId: "gen-1" }, "png"],
    [{ id: "gen-1" }, "png"],
  ];
  for (const [answer] of shapes) {
    const { response } = await run(imagesRequest(BODY), routes({ create: [() => Response.json(answer)] }));
    assertEquals(await response.json(), { ok: true, processed: 1, success: 1, failure: 0 }, JSON.stringify(answer));
  }
  const polled = await run(
    imagesRequest(BODY),
    routes({ poll: [() => new Response("busy", { status: 503 }), (id) => generation(id, "PENDING"), (id) => generation(id, "COMPLETE", [`${CDN}/gen-1/image`])] }),
  );
  assertEquals(await polled.response.json(), { ok: true, processed: 1, success: 1, failure: 0 });
  assertEquals(find(polled.requests, "GET", `${LEONARDO}/v1/generations/gen-1`).length, 3);

  const formats: [string, string][] = [["image/jpeg", "jpg"], ["image/jpg", "jpg"], ["image/webp", "webp"], ["application/octet-stream", "png"]];
  for (const [contentType, extension] of formats) {
    const { requests } = await run(imagesRequest(BODY), routes({ contentType }));
    assertEquals(imageUpdates(requests)[1]?.[1], {
      status: "completed",
      file_path: storagePath(0, extension),
      mime_type: `image/${extension}`,
      width: 1024,
      height: 1024,
      error_message: null,
    }, contentType);
  }
});

Deno.test("generate-ai-chat-images: each image failure is marked and logged; one success keeps the call 200", async () => {
  const images = [imageRow(IMAGE_0, 0), imageRow(IMAGE_1, 1)];
  const { response, requests } = await run(
    imagesRequest(BODY),
    routes({
      images,
      create: [
        () => new Response(`{"error":"${"x".repeat(400)}"}`, { status: 400 }),
        (n) => Response.json({ generate: { generationId: `gen-${String(n)}` } }),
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
      event_type: "standalone_chat_image_failed",
      message: "Chat image generation failed for variation 0",
      // The log keeps the error's first 300 characters, the image row its first 500.
      metadata: { message_id: MESSAGE_ID, variation_index: 0, error: failure.slice(0, 300) },
    },
    {
      user_id: OWNER_ID,
      campaign_id: null,
      automation_job_id: JOB_ID,
      level: "info",
      event_type: "standalone_chat_images_done",
      message: "Chat images finished — 1 succeeded, 1 failed",
      metadata: { message_id: MESSAGE_ID, processed: 2, asset_type: "image_prompts" },
    },
  ]);
});

Deno.test("generate-ai-chat-images: no generation id, a FAILED generation, a timeout, a failed download and a failed upload each fail the image", async () => {
  const missingImage: Route = { method: "GET", url: `${CDN}/gen-1/missing`, respond: () => new Response("gone", { status: 404 }) };
  const cases: [World, string][] = [
    [{ create: [() => Response.json({ status: "queued" })] }, "Image provider did not return a generation id"],
    [{ poll: [(id) => generation(id, "FAILED")] }, "Image generation failed"],
    [{ poll: [(id) => generation(id, "PENDING")] }, "Image generation timed out"],
    // COMPLETE without images keeps polling until it times out.
    [{ poll: [(id) => generation(id, "COMPLETE")] }, "Image generation timed out"],
    [{ poll: [(id) => generation(id, "COMPLETE", [`${CDN}/gen-1/missing`])] }, "Failed to download generated image: 404"],
    // Storage's upload error is an Error since supabase-js 2.57, so its message is the image's error_message.
    [{ upload: () => Response.json({ statusCode: "403", error: "Unauthorized", message: "new row violates row-level security policy" }, { status: 400 }) }, "new row violates row-level security policy"],
  ];
  for (const [world, error] of cases) {
    const { response, requests } = await run(imagesRequest(BODY), [missingImage, ...routes(world)]);
    assertEquals(response.status, 500, error);
    assertEquals(await response.json(), { error: "All image generations failed", success: 0, failure: 1 });
    assertEquals(imageUpdates(requests)[1], [`?id=eq.${IMAGE_0}`, { status: "failed", error_message: error }]);
    const [failed, done] = logRows(requests);
    assertEquals(isRecord(failed) && isRecord(failed["metadata"]) ? failed["metadata"]["error"] : failed, error);
    assertEquals(isRecord(done) ? [done["level"], done["message"]] : done, ["error", "Chat images finished — 0 succeeded, 1 failed"]);
  }
});

Deno.test("generate-ai-chat-images: polling gives up after 20 tries", async () => {
  const { requests } = await run(imagesRequest(BODY), routes({ poll: [(id) => generation(id, "PENDING")] }));
  assertEquals(find(requests, "GET", `${LEONARDO}/v1/generations/gen-1`).length, 20);
});
