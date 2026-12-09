// A stand-in for the ElevenLabs API, for tests and proof runs. It answers the four calls the app
// makes with the same shapes the real API returned on 2026-12-09, and records what it was asked.
// The journeys start it on FAKE_ELEVENLABS_PORT, a port the check picked for this run.
import { readFileSync } from "node:fs";
import { createServer, type IncomingMessage, type ServerResponse } from "node:http";
import { fileURLToPath } from "node:url";

export const FAKE_KEY = "test-key";
const port = Number(process.env["FAKE_ELEVENLABS_PORT"]);
const base = `http://127.0.0.1:${port}`;
const clip = readFileSync(fileURLToPath(new URL("../fixtures/clip.mp3", import.meta.url)));

type FakeVoice = {
  voice_id: string;
  name: string;
  category: string;
  labels: Record<string, string>;
  description: string | null;
  preview_url: string;
  voice_verification: { requires_verification: boolean; is_verified: boolean };
};

const voice = (
  voice_id: string,
  name: string,
  category: string,
  labels: Record<string, string>,
  description: string | null,
  requiresVerification = false,
): FakeVoice => ({
  voice_id,
  name,
  category,
  labels,
  description,
  preview_url: `${base}/preview/${voice_id}.mp3`,
  voice_verification: { requires_verification: requiresVerification, is_verified: false },
});

const seed = (): FakeVoice[] => [
  voice(
    "h5Nn1PzA7gXr3DkW9qEs",
    "Harlan",
    "premade",
    { accent: "american", gender: "male", age: "middle aged" },
    "Warm and steady",
  ),
  voice(
    "b9Ty4KmE2uQo6LcV0rFa",
    "Bea",
    "premade",
    { accent: "american", gender: "female", age: "young" },
    "Bright and upbeat",
  ),
  voice(
    "r7Qd2VwLk9Tz4HcN1pXa",
    "Dale Whitaker (Riverside Roofing)",
    "cloned",
    { accent: "american", gender: "male" },
    "Cloned from a phone recording",
  ),
  voice(
    "g6Pe0XvS4kDa9NhJ2mQi",
    "Gruff contractor",
    "generated",
    { gender: "male", age: "middle aged" },
    "Designed from a text description",
  ),
  voice(
    "s1Lu8FqB3wTn7GzK5cYo",
    "Southern storyteller",
    "professional",
    { accent: "southern us", gender: "male", age: "old" },
    "Added from the Voice Library",
  ),
  voice("p0Nd1NgVr1F1c4t10nXx", "Pending clone", "cloned", {}, null, true),
];

let voices = seed();
let slotsUsed = 12;
let requests: { method: string; path: string; body?: unknown }[] = [];
let counter = 0;

function json(res: ServerResponse, status: number, body: unknown) {
  res.writeHead(status, { "content-type": "application/json" });
  res.end(JSON.stringify(body));
}

async function read(req: IncomingMessage): Promise<Buffer> {
  const chunks: Buffer[] = [];
  for await (const c of req) chunks.push(Buffer.isBuffer(c) ? c : Buffer.from(String(c)));
  return Buffer.concat(chunks);
}

async function handle(req: IncomingMessage, res: ServerResponse) {
  const url = new URL(req.url ?? "/", base);
  const path = url.pathname;

  if (path === "/__requests") return json(res, 200, requests);
  if (path === "/__reset") {
    voices = seed();
    slotsUsed = 12;
    requests = [];
    return json(res, 200, { ok: true });
  }
  if (path.startsWith("/preview/")) {
    res.writeHead(200, { "content-type": "audio/mpeg", "access-control-allow-origin": "*" });
    return res.end(clip);
  }
  if (req.headers["xi-api-key"] !== FAKE_KEY) {
    return json(res, 401, { detail: { status: "invalid_api_key", message: "Invalid API key" } });
  }

  if (req.method === "GET" && path === "/v2/voices") {
    requests.push({ method: "GET", path });
    return json(res, 200, {
      voices,
      has_more: false,
      total_count: voices.length,
      next_page_token: null,
    });
  }
  if (req.method === "GET" && path === "/v1/user/subscription") {
    requests.push({ method: "GET", path });
    return json(res, 200, {
      tier: "creator",
      voice_slots_used: slotsUsed,
      voice_limit: 30,
      can_use_instant_voice_cloning: true,
    });
  }
  if (req.method === "POST" && path === "/v1/voices/add") {
    const form = await new Request(url, {
      method: "POST",
      headers: { "content-type": req.headers["content-type"] ?? "" },
      body: new Uint8Array(await read(req)),
    }).formData();
    const field = form.get("name");
    const name = typeof field === "string" ? field : "";
    const files = form.getAll("files").length;
    requests.push({
      method: "POST",
      path,
      body: { name, files, denoise: form.get("remove_background_noise") },
    });
    // Names steer the outcome, so tests can reach each branch.
    if (/library/i.test(name)) {
      return json(res, 400, {
        detail: {
          status: "voice_too_similar_to_library_voice",
          message: "This recording is too similar to a protected voice in the Voice Library.",
        },
      });
    }
    const id = `c${String(++counter).padStart(19, "0")}`;
    const needsVerification = /verify/i.test(name);
    voices = [voice(id, name, "cloned", {}, null, needsVerification), ...voices];
    slotsUsed += 1;
    return json(res, 200, { voice_id: id, requires_verification: needsVerification });
  }
  const tts = /^\/v1\/text-to-speech\/([A-Za-z0-9]+)$/.exec(path);
  if (req.method === "POST" && tts) {
    const body: unknown = JSON.parse((await read(req)).toString("utf8"));
    requests.push({ method: "POST", path, body });
    res.writeHead(200, { "content-type": "audio/mpeg" });
    return res.end(clip);
  }
  json(res, 404, { detail: { status: "not_found", message: `No fake for ${req.method} ${path}` } });
}

createServer((req, res) => {
  handle(req, res).catch((error: unknown) => json(res, 500, { detail: String(error) }));
}).listen(port, "127.0.0.1", () => console.log(`Fake ElevenLabs on ${base}`));
