// Pins what build-campaign-zip does today: only the service-role key or the
// internal secret gets in, and the body must carry a job; it marks the
// campaign's ZIP building, logs it, reads the campaign with its avatar and
// product, its completed assets and its inputs, and the pinned People Profile
// version's safe metadata; it zips a summary, each asset's text and _meta.json,
// each asset's and input's stored file (skipping ones that fail to download)
// and a manifest, uploads the ZIP to campaign-zips, marks the campaign ready,
// and logs the export. A failure is a 500 with its message (an upload error
// too, as supabase-js 2.57 throws it as an Error); the campaign is
// never marked failed, because the request body can't be read a second time.
// The database and storage are faked at fetch, behind the real Supabase client;
// the uploaded ZIP is unzipped here to check what it holds.

import { assertEquals } from "https://deno.land/std@0.224.0/assert/mod.ts";
import { strFromU8, unzipSync } from "fflate";
import { loadFunction, type RecordedRequest, type Route } from "../_shared/testing/functionHarness.ts";

const URL_BASE = "https://project.example";
const ENV = {
  SUPABASE_URL: URL_BASE,
  SUPABASE_ANON_KEY: "anon-key",
  SUPABASE_SERVICE_ROLE_KEY: "service-role-key",
  INTERNAL_FUNCTION_SECRET: "internal-secret",
};
const USER_ID = "f708192a-3b4c-45d6-a7e8-f9a0b1c2d3e4";
const CAMPAIGN_ID = "08192a3b-4c5d-46e7-b8f9-a0b1c2d3e4f5";
const JOB_ID = "192a3b4c-5d6e-47f8-89a0-b1c2d3e4f5a6";
const VERSION_ID = "2a3b4c5d-6e7f-4809-9ab1-c2d3e4f5a6b7";
const PROFILE_ID = "3b4c5d6e-7f80-491a-abc2-d3e4f5a6b7c8";
const ZIP_PATH = `${USER_ID}/${CAMPAIGN_ID}/spring_launch_2026_v3.zip`;

const fn = await loadFunction("build-campaign-zip", ENV);

type Row = Record<string, unknown>;

function jobRow(payload: Row = { campaign_id: CAMPAIGN_ID, version_number: 3 }, row: Row = {}): Row {
  return { id: JOB_ID, user_id: USER_ID, campaign_id: CAMPAIGN_ID, job_type: "build_zip", status: "running", payload, ...row };
}

function zipRequest(body: unknown = { job_id: JOB_ID, job: jobRow() }, authorization: string | null = "Bearer service-role-key") {
  const headers = new Headers({ "Content-Type": "application/json" });
  if (authorization !== null) headers.set("Authorization", authorization);
  return new Request(`${URL_BASE}/functions/v1/build-campaign-zip`, {
    method: "POST",
    headers,
    body: typeof body === "string" ? body : JSON.stringify(body),
  });
}

const AVATAR: Row = {
  id: "avatar-1",
  name: "Ops Lead Olivia",
  industry: "Logistics",
  audience_type: "B2B",
  demographics: { Age: "35-45" },
  psychographics: { Values: "Reliability" },
  pain_points: ["Manual dispatch"],
  desires: ["Fewer late loads"],
  objections: ["Switching cost"],
  buying_triggers: ["Missed SLA"],
  tone_preferences: { Formality: "Professional" },
  user_id: USER_ID,
};

const PRODUCT: Row = {
  id: "product-1",
  name: "RouteDesk",
  category: "SaaS",
  description: "Dispatch software for regional fleets.",
  key_features: ["Live map"],
  benefits: ["20% fewer empty miles"],
  pricing: "$99/month",
  usp: "Set up in a day",
  offer_details: "30-day trial",
  brand_voice: "Plain and direct",
  call_to_action: "Start free",
  user_id: USER_ID,
};

function campaignRow(row: Row = {}): Row {
  return {
    id: CAMPAIGN_ID,
    user_id: USER_ID,
    name: "Spring Launch 2026!",
    objective: "Book 40 demos.",
    channel_mix: ["Email", "LinkedIn"],
    status: "completed",
    generation_mode: "full",
    created_at: "2026-03-01T09:00:00Z",
    notes: "Lead with the pilot.",
    people_profile_version_id: null,
    people_profile_access_status: null,
    avatars: AVATAR,
    products: PRODUCT,
    ...row,
  };
}

function asset(row: Row = {}): Row {
  return {
    id: "asset-1",
    campaign_id: CAMPAIGN_ID,
    asset_type: "email",
    title: "Welcome Email #1",
    status: "completed",
    version_number: 2,
    text_content: "Subject: Hello",
    file_path: null,
    created_at: "2026-03-02T09:00:00Z",
    updated_at: "2026-03-03T09:00:00Z",
    ...row,
  };
}

/** PostgREST's answer when .single() finds no row. */
const noSingleRow = () =>
  Response.json(
    { code: "PGRST116", details: "The result contains 0 rows", hint: null, message: "JSON object requested, multiple (or no) rows returned" },
    { status: 406 },
  );

/** Storage's error body for a download it refuses. */
const storageMissing = () => Response.json({ statusCode: "404", error: "not_found", message: "Object not found" }, { status: 400 });

function indexOf(bytes: Uint8Array, pattern: Uint8Array, from = 0): number {
  outer: for (let i = from; i <= bytes.length - pattern.length; i += 1) {
    for (let j = 0; j < pattern.length; j += 1) {
      if (bytes[i + j] !== pattern[j]) continue outer;
    }
    return i;
  }
  return -1;
}

/**
 * The file storage-js uploads a Blob as: the multipart part named "" (Deno's
 * own formData() drops a part with an empty name, so it is found by hand).
 */
async function uploadedFile(request: Request): Promise<{ type: string | null; bytes: Uint8Array } | null> {
  const boundary = /boundary=(.+)$/.exec(request.headers.get("content-type") ?? "")?.[1];
  if (!boundary) return null;
  const body = new Uint8Array(await request.arrayBuffer());
  const encoder = new TextEncoder();
  const start = indexOf(body, encoder.encode('Content-Disposition: form-data; name=""; filename="blob"'));
  if (start < 0) return null;
  const headersEnd = indexOf(body, encoder.encode("\r\n\r\n"), start);
  const end = indexOf(body, encoder.encode(`\r\n--${boundary}`), headersEnd);
  const headers = new TextDecoder().decode(body.slice(start, headersEnd));
  return { type: /Content-Type: (.+)/.exec(headers)?.[1] ?? null, bytes: body.slice(headersEnd + 4, end) };
}

interface World {
  campaign?: Row | null;
  assets?: Row[];
  inputs?: Row[];
  version?: Row | null;
  profile?: Row | null;
  /** Stored files by bucket and path; a path not listed fails to download. */
  files?: Record<string, string | Uint8Array>;
  upload?: (request: Request) => Response | Promise<Response>;
}

interface Run {
  response: Response;
  requests: RecordedRequest[];
  logs: { level: string; args: unknown[] }[];
  /** The uploaded ZIP's files, decoded as text, by name. */
  zip: Record<string, string>;
  /** The uploaded ZIP's files as bytes. */
  zipBytes: Record<string, Uint8Array>;
  uploadedType: string | null;
}

async function run(request: Request, world: World = {}): Promise<Run> {
  const campaign = world.campaign === undefined ? campaignRow() : world.campaign;
  let zipBytes: Record<string, Uint8Array> = {};
  let uploadedType: string | null = null;
  const rest = (method: string, table: string, respond: Route["respond"]): Route => ({
    method,
    url: `${URL_BASE}/rest/v1/${table}`,
    respond,
  });
  const stored = Object.entries(world.files ?? {}).map(([key, bytes]): Route => ({
    method: "GET",
    url: `${URL_BASE}/storage/v1/object/${key}`,
    respond: () => new Response(typeof bytes === "string" ? bytes : new Uint8Array(bytes)),
  }));
  const missing = [...(world.assets ?? [asset()]), ...(world.inputs ?? [])]
    .map((row) => {
      const path = row["file_path"];
      if (typeof path !== "string") return undefined;
      const bucket = "input_type" in row ? "campaign-inputs" : "campaign-assets";
      return `${bucket}/${path}`;
    })
    .filter((key): key is string => key !== undefined && !(key in (world.files ?? {})))
    .map((key): Route => ({ method: "GET", url: `${URL_BASE}/storage/v1/object/${key}`, respond: storageMissing }));

  const routes: Route[] = [
    rest("PATCH", "campaigns", () => new Response(null, { status: 204 })),
    rest("POST", "generation_logs", () => new Response(null, { status: 201 })),
    rest("POST", "activity_logs", () => new Response(null, { status: 201 })),
    rest("GET", "campaigns", () => campaign ? Response.json(campaign) : noSingleRow()),
    rest("GET", "campaign_assets", () => Response.json(world.assets ?? [asset()])),
    rest("GET", "campaign_inputs", () => Response.json(world.inputs ?? [])),
    rest("GET", "people_profile_versions", () => Response.json(world.version ? [world.version] : [])),
    rest("GET", "people_profiles", () => Response.json(world.profile ? [world.profile] : [])),
    ...stored,
    ...missing,
    {
      method: "POST",
      url: `${URL_BASE}/storage/v1/object/campaign-zips/${ZIP_PATH}`,
      respond: async (upload) => {
        const file = await uploadedFile(upload.clone());
        if (file) {
          uploadedType = file.type;
          zipBytes = unzipSync(file.bytes);
        }
        return world.upload ? world.upload(upload) : Response.json({ Key: `campaign-zips/${ZIP_PATH}`, Id: "4c5d6e7f-8091-4a2b-bcd3-e4f5a6b7c8d9" });
      },
    },
  ];
  const { response, requests, logs } = await fn.call(request, routes);
  const zip = Object.fromEntries(Object.entries(zipBytes).map(([name, bytes]) => [name, strFromU8(bytes)]));
  return { response, requests, logs, zip, zipBytes, uploadedType };
}

function summary(requests: RecordedRequest[]) {
  return requests.map((r) => `${r.method} ${decodeURIComponent(r.url)}`);
}

function bodyOf(request: RecordedRequest | undefined): unknown {
  return request?.body ? JSON.parse(request.body) : undefined;
}

function bodiesOf(requests: RecordedRequest[], method: string, table: string): unknown[] {
  return requests.filter((r) => r.method === method && r.url.startsWith(`${URL_BASE}/rest/v1/${table}`)).map(bodyOf);
}

/** Each generation log's event and message. */
function logEvents(requests: RecordedRequest[]): unknown[] {
  return bodiesOf(requests, "POST", "generation_logs").map((body) => {
    const row: unknown = Array.isArray(body) ? body[0] : body;
    return typeof row === "object" && row !== null && "event_type" in row && "message" in row ? [row.event_type, row.message] : row;
  });
}

function parsed(zip: Record<string, string>, name: string): unknown {
  const text = zip[name];
  return text === undefined ? undefined : JSON.parse(text);
}

function field(value: unknown, key: string): unknown {
  return typeof value === "object" && value !== null && key in value ? Reflect.get(value, key) : undefined;
}

const LOG_COLUMNS = `columns="user_id","campaign_id","automation_job_id","event_type","message","level","metadata"`;
const BUILDING = `PATCH ${URL_BASE}/rest/v1/campaigns?id=eq.${CAMPAIGN_ID}`;
const LOG = `POST ${URL_BASE}/rest/v1/generation_logs?${LOG_COLUMNS}`;
const CAMPAIGN = `GET ${URL_BASE}/rest/v1/campaigns?select=*,avatars(*),products(*)&id=eq.${CAMPAIGN_ID}`;
const ASSETS = `GET ${URL_BASE}/rest/v1/campaign_assets?select=*&campaign_id=eq.${CAMPAIGN_ID}&status=eq.completed`;
const INPUTS = `GET ${URL_BASE}/rest/v1/campaign_inputs?select=*&campaign_id=eq.${CAMPAIGN_ID}`;
const UPLOAD = `POST ${URL_BASE}/storage/v1/object/campaign-zips/${ZIP_PATH}`;
const ACTIVITY = `POST ${URL_BASE}/rest/v1/activity_logs?columns="actor_user_id","entity_type","entity_id","action","campaign_id","metadata"`;

Deno.test("build-campaign-zip: a preflight gets the CORS headers and calls nothing", async () => {
  const { response, requests } = await fn.call(new Request(`${URL_BASE}/functions/v1/build-campaign-zip`, { method: "OPTIONS" }));
  assertEquals(response.status, 200);
  assertEquals(await response.text(), "");
  assertEquals(response.headers.get("Access-Control-Allow-Origin"), "*");
  assertEquals(requests, []);
});

Deno.test("build-campaign-zip: callers without the service-role key or the internal secret get 401 and nothing runs", async () => {
  const cases: [string | null, string][] = [
    [null, "Missing Authorization"],
    // Headers drop the trailing space, so the token read is "Bearer" itself.
    ["Bearer ", "Unauthorized"],
    ["Bearer anon-key", "Publishable/anon keys are not accepted for internal functions"],
    ["Bearer user-jwt", "Unauthorized"],
  ];
  for (const [authorization, error] of cases) {
    const { response, requests } = await fn.call(zipRequest(undefined, authorization));
    assertEquals(response.status, 401, String(authorization));
    assertEquals(await response.json(), { error });
    assertEquals(requests, []);
  }
});

Deno.test("build-campaign-zip: the service-role key and the internal secret both get in", async () => {
  for (const authorization of ["Bearer service-role-key", "bearer internal-secret"]) {
    const { response } = await run(zipRequest(undefined, authorization));
    assertEquals(response.status, 200, authorization);
  }
});

Deno.test("build-campaign-zip: a body without a job is 400 and calls nothing", async () => {
  const { response, requests } = await fn.call(zipRequest({ job_id: JOB_ID }));
  assertEquals(response.status, 400);
  assertEquals(await response.json(), { error: "job required" });
  assertEquals(requests, []);
});

Deno.test("build-campaign-zip: a body that isn't JSON is 500 with the parse error and calls nothing", async () => {
  let parseError = "";
  try {
    JSON.parse("not json");
  } catch (error) {
    parseError = error instanceof Error ? error.message : "";
  }
  const { response, requests, logs } = await fn.call(zipRequest("not json"));
  assertEquals(response.status, 500);
  assertEquals(await response.json(), { error: parseError });
  assertEquals(requests, []);
  assertEquals(logs.map((line) => line.level), ["error"]);
});

Deno.test("build-campaign-zip: a job without a payload is 500 and calls nothing", async () => {
  const { response, requests } = await fn.call(zipRequest({ job_id: JOB_ID, job: jobRow(undefined, { payload: undefined }) }));
  assertEquals(response.status, 500);
  assertEquals(await response.json(), { error: "Cannot read properties of undefined (reading 'campaign_id')" });
  assertEquals(requests, []);
});

Deno.test("build-campaign-zip: it marks the ZIP building, reads, zips, uploads, marks it ready and logs, all with the service role", async () => {
  const { response, requests, logs } = await run(zipRequest());
  assertEquals(response.status, 200);
  assertEquals(summary(requests), [BUILDING, LOG, CAMPAIGN, ASSETS, INPUTS, UPLOAD, BUILDING, LOG, ACTIVITY]);
  for (const request of requests) {
    assertEquals(request.headers["authorization"], "Bearer service-role-key");
    assertEquals(request.headers["apikey"], "service-role-key");
  }
  assertEquals(requests[2]?.headers["accept"], "application/vnd.pgrst.object+json");
  assertEquals(bodiesOf(requests, "PATCH", "campaigns"), [
    { latest_zip_status: "building" },
    { latest_zip_path: ZIP_PATH, latest_zip_status: "ready" },
  ]);
  assertEquals(logs, []);
});

Deno.test("build-campaign-zip: the ZIP is upserted to campaign-zips under the user, campaign and name slug, and the answer counts it", async () => {
  const { response, requests, zipBytes, uploadedType } = await run(zipRequest());
  const upload = requests.find((r) => r.url.includes("/storage/v1/object/campaign-zips/"));
  assertEquals(upload?.headers["x-upsert"], "true");
  assertEquals(uploadedType, "application/zip");
  const answer: unknown = await response.json();
  assertEquals(field(answer, "success"), true);
  assertEquals(field(answer, "zip_path"), ZIP_PATH);
  assertEquals(field(answer, "file_count"), 4);
  assertEquals(Object.keys(zipBytes).sort(), [
    "assets/email/_meta.json",
    "assets/email/welcome_email_1_v2.md",
    "campaign-summary.json",
    "manifest.json",
  ]);
  assertEquals(typeof field(answer, "size_bytes"), "number");
});

Deno.test("build-campaign-zip: the logs say building and ready with the version, files and size, and the activity log records the export", async () => {
  const { response, requests } = await run(zipRequest());
  const answer: unknown = await response.json();
  const size = Number(field(answer, "size_bytes"));
  assertEquals(logEvents(requests), [
    ["zip_building", "Building ZIP for v3..."],
    ["zip_ready", `ZIP export ready (v3, 4 files, ${(size / 1024).toFixed(0)} KB)`],
  ]);
  const [building] = bodiesOf(requests, "POST", "generation_logs");
  assertEquals(building, [{
    user_id: USER_ID,
    campaign_id: CAMPAIGN_ID,
    automation_job_id: JOB_ID,
    event_type: "zip_building",
    message: "Building ZIP for v3...",
    level: "info",
    metadata: {},
  }]);
  assertEquals(bodiesOf(requests, "POST", "activity_logs"), [[{
    actor_user_id: USER_ID,
    entity_type: "campaign",
    entity_id: CAMPAIGN_ID,
    action: "export_ready",
    campaign_id: CAMPAIGN_ID,
    metadata: { version: 3, file_count: 4, size_bytes: size },
  }]]);
});

Deno.test("build-campaign-zip: the summary holds the campaign, avatar and product fields it lists, and no People Profile without a pinned version", async () => {
  const { zip } = await run(zipRequest());
  assertEquals(parsed(zip, "campaign-summary.json"), {
    campaign: {
      name: "Spring Launch 2026!",
      objective: "Book 40 demos.",
      channels: ["Email", "LinkedIn"],
      status: "completed",
      version: 3,
      generation_mode: "full",
      created_at: "2026-03-01T09:00:00Z",
      notes: "Lead with the pilot.",
    },
    avatar: {
      name: "Ops Lead Olivia",
      industry: "Logistics",
      audience_type: "B2B",
      demographics: { Age: "35-45" },
      psychographics: { Values: "Reliability" },
      pain_points: ["Manual dispatch"],
      desires: ["Fewer late loads"],
      objections: ["Switching cost"],
      buying_triggers: ["Missed SLA"],
      tone_preferences: { Formality: "Professional" },
    },
    product: {
      name: "RouteDesk",
      category: "SaaS",
      description: "Dispatch software for regional fleets.",
      key_features: ["Live map"],
      benefits: ["20% fewer empty miles"],
      pricing: "$99/month",
      usp: "Set up in a day",
      offer_details: "30-day trial",
      brand_voice: "Plain and direct",
      call_to_action: "Start free",
    },
    people_profile: null,
  });
  assertEquals(zip["campaign-summary.json"]?.startsWith('{\n  "campaign": {'), true);
});

Deno.test("build-campaign-zip: a campaign without an avatar or product has null for each", async () => {
  const { zip } = await run(zipRequest(), { campaign: campaignRow({ avatars: null, products: null }) });
  const summary = parsed(zip, "campaign-summary.json");
  assertEquals([field(summary, "avatar"), field(summary, "product")], [null, null]);
});

Deno.test("build-campaign-zip: a pinned People Profile version adds its safe metadata to the summary and the manifest", async () => {
  const { requests, zip } = await run(zipRequest(), {
    campaign: campaignRow({ people_profile_version_id: VERSION_ID, people_profile_access_status: "active" }),
    version: {
      id: VERSION_ID,
      version: 4,
      schema_version: "1.0",
      published_at: "2026-02-01T00:00:00Z",
      imported_at: "2026-02-02T00:00:00Z",
      people_profile_id: PROFILE_ID,
    },
    profile: { display_name: "Dana Reyes", availability: "available" },
  });
  assertEquals(summary(requests).slice(5, 7), [
    `GET ${URL_BASE}/rest/v1/people_profile_versions?select=id,version,schema_version,published_at,imported_at,people_profile_id&id=eq.${VERSION_ID}`,
    `GET ${URL_BASE}/rest/v1/people_profiles?select=display_name,availability&id=eq.${PROFILE_ID}`,
  ]);
  const expected = {
    display_name: "Dana Reyes",
    pinned_version: 4,
    schema_version: "1.0",
    published_at: "2026-02-01T00:00:00Z",
    imported_at: "2026-02-02T00:00:00Z",
    availability: "available",
    access_status: "active",
    note: "Source profile documents are intentionally excluded from campaign exports.",
  };
  assertEquals(field(parsed(zip, "campaign-summary.json"), "people_profile"), expected);
  assertEquals(field(parsed(zip, "manifest.json"), "people_profile"), expected);
});

Deno.test("build-campaign-zip: a pinned version with no profile row has null name and availability; a missing version adds nothing", async () => {
  const withVersion = await run(zipRequest(), {
    campaign: campaignRow({ people_profile_version_id: VERSION_ID, people_profile_access_status: "revoked" }),
    version: { id: VERSION_ID, version: 1, schema_version: "1.0", published_at: null, imported_at: null, people_profile_id: PROFILE_ID },
    profile: null,
  });
  const profile = field(parsed(withVersion.zip, "campaign-summary.json"), "people_profile");
  assertEquals([field(profile, "display_name"), field(profile, "availability"), field(profile, "access_status")], [null, null, "revoked"]);

  const noVersion = await run(zipRequest(), { campaign: campaignRow({ people_profile_version_id: VERSION_ID }), version: null });
  assertEquals(field(parsed(noVersion.zip, "campaign-summary.json"), "people_profile"), null);
  assertEquals(summary(noVersion.requests).filter((line) => line.includes("people_profiles")), []);
});

Deno.test("build-campaign-zip: each asset's text goes under its type with a sanitized title and version, metadata as .json, and _meta.json per type", async () => {
  const assets = [
    asset({ id: "a1", asset_type: "ad_copy", title: "Hook: Save 20%!", version_number: 1, text_content: "Ad one" }),
    asset({ id: "a2", asset_type: "ad_copy", title: "Second  Hook", version_number: 5, text_content: "Ad two" }),
    asset({ id: "a3", asset_type: "metadata", title: "SEO Meta", version_number: 1, text_content: "{\"k\":1}" }),
    asset({ id: "a4", asset_type: "landing_page", title: "No Text", version_number: 1, text_content: null }),
  ];
  const { zip } = await run(zipRequest(), { assets });
  assertEquals(Object.keys(zip).sort(), [
    "assets/ad_copy/_meta.json",
    "assets/ad_copy/hook_save_20_v1.md",
    "assets/ad_copy/second_hook_v5.md",
    "assets/landing_page/_meta.json",
    "assets/metadata/_meta.json",
    "assets/metadata/seo_meta_v1.json",
    "campaign-summary.json",
    "manifest.json",
  ]);
  assertEquals([zip["assets/ad_copy/hook_save_20_v1.md"], zip["assets/metadata/seo_meta_v1.json"]], ["Ad one", "{\"k\":1}"]);
  // The last asset of a type writes that type's _meta.json.
  assertEquals(parsed(zip, "assets/ad_copy/_meta.json"), {
    asset_type: "ad_copy",
    title: "Second  Hook",
    status: "completed",
    version: 5,
    created_at: "2026-03-02T09:00:00Z",
    updated_at: "2026-03-03T09:00:00Z",
  });
});

Deno.test("build-campaign-zip: stored asset and input files are added, and ones that fail to download are skipped", async () => {
  const image = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 1, 2, 3]);
  const assets = [
    asset({ id: "a1", asset_type: "ad_creative", title: "Hero Image", text_content: null, file_path: `${USER_ID}/hero.png` }),
    asset({ id: "a2", asset_type: "ad_creative", title: "Lost Image", text_content: null, file_path: `${USER_ID}/lost.jpg` }),
  ];
  const inputs = [
    { id: "i1", campaign_id: CAMPAIGN_ID, input_type: "brief", file_name: "Brief Final.pdf", file_path: `${USER_ID}/brief.pdf` },
    { id: "i2", campaign_id: CAMPAIGN_ID, input_type: "brand", file_name: "logo.svg", file_path: `${USER_ID}/logo.svg` },
  ];
  const { requests, zip, zipBytes } = await run(zipRequest(), {
    assets,
    inputs,
    files: {
      [`campaign-assets/${USER_ID}/hero.png`]: image,
      [`campaign-inputs/${USER_ID}/brief.pdf`]: "%PDF-1.4 brief",
    },
  });
  assertEquals(summary(requests).slice(5, 9), [
    `GET ${URL_BASE}/storage/v1/object/campaign-assets/${USER_ID}/hero.png`,
    `GET ${URL_BASE}/storage/v1/object/campaign-assets/${USER_ID}/lost.jpg`,
    `GET ${URL_BASE}/storage/v1/object/campaign-inputs/${USER_ID}/brief.pdf`,
    `GET ${URL_BASE}/storage/v1/object/campaign-inputs/${USER_ID}/logo.svg`,
  ]);
  assertEquals(Object.keys(zip).sort(), [
    "assets/ad_creative/_meta.json",
    "assets/ad_creative/hero_image.png",
    "campaign-summary.json",
    "inputs/brief/Brief Final.pdf",
    "manifest.json",
  ]);
  assertEquals(zipBytes["assets/ad_creative/hero_image.png"], image);
  assertEquals(zip["inputs/brief/Brief Final.pdf"], "%PDF-1.4 brief");
});

Deno.test("build-campaign-zip: the manifest counts assets, inputs and files and lists each asset", async () => {
  const assets = [
    asset({ id: "a1", asset_type: "email", title: "Welcome", text_content: "Hi", file_path: null }),
    asset({ id: "a2", asset_type: "ad_creative", title: "Hero", text_content: null, file_path: `${USER_ID}/hero.png` }),
  ];
  const inputs = [{ id: "i1", campaign_id: CAMPAIGN_ID, input_type: "brief", file_name: "brief.txt", file_path: `${USER_ID}/brief.txt` }];
  const { zip } = await run(zipRequest(), {
    assets,
    inputs,
    files: { [`campaign-assets/${USER_ID}/hero.png`]: "png", [`campaign-inputs/${USER_ID}/brief.txt`]: "brief" },
  });
  const manifest = parsed(zip, "manifest.json");
  assertEquals(typeof field(manifest, "exported_at"), "string");
  assertEquals({ ...(typeof manifest === "object" ? manifest : {}), exported_at: "(time)" }, {
    campaign_id: CAMPAIGN_ID,
    version: 3,
    exported_at: "(time)",
    asset_count: 2,
    input_count: 1,
    people_profile: null,
    // Counted before the manifest itself is added.
    file_count: 6,
    assets: [
      { type: "email", title: "Welcome", status: "completed", version: 2, has_text: true, has_file: false },
      { type: "ad_creative", title: "Hero", status: "completed", version: 2, has_text: false, has_file: true },
    ],
  });
  assertEquals(Object.keys(zip).length, 7);
});

Deno.test("build-campaign-zip: the campaign id falls back to the job's and the version to 1", async () => {
  const path = `${USER_ID}/${CAMPAIGN_ID}/spring_launch_2026_v1.zip`;
  const { requests } = await fn.call(zipRequest({ job_id: JOB_ID, job: jobRow({}) }), [
    { method: "PATCH", url: `${URL_BASE}/rest/v1/campaigns`, respond: () => new Response(null, { status: 204 }) },
    { method: "POST", url: `${URL_BASE}/rest/v1/generation_logs`, respond: () => new Response(null, { status: 201 }) },
    { method: "POST", url: `${URL_BASE}/rest/v1/activity_logs`, respond: () => new Response(null, { status: 201 }) },
    { method: "GET", url: `${URL_BASE}/rest/v1/campaigns`, respond: () => Response.json(campaignRow()) },
    { method: "GET", url: `${URL_BASE}/rest/v1/campaign_assets`, respond: () => Response.json([asset()]) },
    { method: "GET", url: `${URL_BASE}/rest/v1/campaign_inputs`, respond: () => Response.json([]) },
    { method: "POST", url: `${URL_BASE}/storage/v1/object/campaign-zips/${path}`, respond: () => Response.json({ Key: `campaign-zips/${path}` }) },
  ]);
  assertEquals(summary(requests)[0], BUILDING);
  assertEquals(logEvents(requests)[0], ["zip_building", "Building ZIP for v1..."]);
  assertEquals(summary(requests)[5], `POST ${URL_BASE}/storage/v1/object/campaign-zips/${path}`);
});

Deno.test("build-campaign-zip: a long campaign name is cut to 40 characters in the ZIP's name", async () => {
  const name = "An Extremely Long Campaign Name That Goes On And On";
  const slug = "an_extremely_long_campaign_name_that_goe";
  const path = `${USER_ID}/${CAMPAIGN_ID}/${slug}_v3.zip`;
  const { requests } = await fn.call(zipRequest(), [
    { method: "PATCH", url: `${URL_BASE}/rest/v1/campaigns`, respond: () => new Response(null, { status: 204 }) },
    { method: "POST", url: `${URL_BASE}/rest/v1/generation_logs`, respond: () => new Response(null, { status: 201 }) },
    { method: "POST", url: `${URL_BASE}/rest/v1/activity_logs`, respond: () => new Response(null, { status: 201 }) },
    { method: "GET", url: `${URL_BASE}/rest/v1/campaigns`, respond: () => Response.json(campaignRow({ name })) },
    { method: "GET", url: `${URL_BASE}/rest/v1/campaign_assets`, respond: () => Response.json([asset()]) },
    { method: "GET", url: `${URL_BASE}/rest/v1/campaign_inputs`, respond: () => Response.json([]) },
    { method: "POST", url: `${URL_BASE}/storage/v1/object/campaign-zips/${path}`, respond: () => Response.json({ Key: `campaign-zips/${path}` }) },
  ]);
  assertEquals(slug.length, 40);
  assertEquals(bodiesOf(requests, "PATCH", "campaigns")[1], { latest_zip_path: path, latest_zip_status: "ready" });
});

Deno.test("build-campaign-zip: a missing campaign is 500 and the campaign is left building, not marked failed", async () => {
  const { response, requests, logs } = await run(zipRequest(), { campaign: null });
  assertEquals(response.status, 500);
  assertEquals(await response.json(), { error: "Campaign not found" });
  assertEquals(summary(requests), [BUILDING, LOG, CAMPAIGN]);
  assertEquals(bodiesOf(requests, "PATCH", "campaigns"), [{ latest_zip_status: "building" }]);
  assertEquals(logs.map((line) => [line.level, line.args[0]]), [["error", new Error("Campaign not found")]]);
});

Deno.test("build-campaign-zip: a campaign with no completed assets is 500 and nothing is uploaded", async () => {
  const { response, requests } = await run(zipRequest(), { assets: [] });
  assertEquals(response.status, 500);
  assertEquals(await response.json(), { error: "No completed assets to bundle" });
  assertEquals(summary(requests), [BUILDING, LOG, CAMPAIGN, ASSETS]);
  assertEquals(bodiesOf(requests, "PATCH", "campaigns"), [{ latest_zip_status: "building" }]);
});

Deno.test("build-campaign-zip: a failed upload is 500 with storage's message and the campaign is not marked ready", async () => {
  // Storage's upload error is an Error since supabase-js 2.57, so its message reaches the response.
  const { response, requests } = await run(zipRequest(), {
    upload: () => Response.json({ statusCode: "403", error: "Unauthorized", message: "new row violates row-level security policy" }, { status: 400 }),
  });
  assertEquals(response.status, 500);
  assertEquals(await response.json(), { error: "new row violates row-level security policy" });
  assertEquals(summary(requests), [BUILDING, LOG, CAMPAIGN, ASSETS, INPUTS, UPLOAD]);
  assertEquals(bodiesOf(requests, "PATCH", "campaigns"), [{ latest_zip_status: "building" }]);
});
