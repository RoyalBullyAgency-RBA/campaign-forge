// Feasibility run, throwaway: one real Riverside Roofing clip, made two ways, with every request and response saved.
// Usage: node run.mjs <runDir>. Resumable: each step's result is kept in <runDir>/state.json, so a rerun skips paid steps.
import fs from "node:fs";
import path from "node:path";
import { execFileSync } from "node:child_process";

const SECRETS = "C:/Users/Anon/.t3/userdata/secrets/files/";
const LEO = fs.readFileSync(SECRETS + "dde9d641227f9c058fa7f8d944974212", "utf8").trim();
const EL = fs.readFileSync(SECRETS + "5eadb16a5ba4916dedcd20c8e22bb8d8", "utf8").trim();
const SEED = path.resolve("../../public/v2-seed/riverside");

const run = path.resolve(process.argv[2] ?? "runs/r1");
const cap = path.join(run, "captures");
const media = path.join(run, "media");
fs.mkdirSync(cap, { recursive: true });
fs.mkdirSync(media, { recursive: true });
const stateFile = path.join(run, "state.json");
const state = fs.existsSync(stateFile) ? JSON.parse(fs.readFileSync(stateFile, "utf8")) : {};
const save = () => fs.writeFileSync(stateFile, JSON.stringify(state, null, 2));
let n = fs.readdirSync(cap).length;

// Every call is written to captures/NN-name.json: request (keys redacted), status, headers, body.
// Binary bodies go to media/ and the capture names the file.
const redact = (h = {}) => Object.fromEntries(Object.entries(h).map(([k, v]) => [k, /authorization|xi-api-key/i.test(k) ? "<redacted>" : v]));
async function call(name, url, init = {}, { binaryAs } = {}) {
  const t0 = Date.now();
  const res = await fetch(url, init);
  const headers = Object.fromEntries(res.headers.entries());
  let body;
  if (binaryAs) {
    const buf = Buffer.from(await res.arrayBuffer());
    if (res.ok) {
      fs.writeFileSync(path.join(media, binaryAs), buf);
      body = { savedAs: `media/${binaryAs}`, bytes: buf.length };
    } else body = buf.toString("utf8");
  } else {
    const text = await res.text();
    try { body = JSON.parse(text); } catch { body = text; }
  }
  const reqBody = typeof init.body === "string" ? (() => { try { return JSON.parse(init.body); } catch { return init.body; } })() : init.body ? `<${init.body.constructor?.name ?? "binary"}>` : undefined;
  const scrub = (x) => JSON.parse(JSON.stringify(x, (k, v) => (k === "fields" && typeof v === "string" ? JSON.stringify(Object.fromEntries(Object.entries(JSON.parse(v)).map(([fk, fv]) => [fk, /Security-Token|Signature|Policy|Credential/i.test(fk) ? "<redacted>" : fv]))) : v)));
  const file = `${String(++n).padStart(2, "0")}-${name}.json`;
  fs.writeFileSync(path.join(cap, file), JSON.stringify({ name, at: new Date(t0).toISOString(), ms: Date.now() - t0, request: { method: init.method ?? "GET", url, headers: redact(init.headers), body: reqBody }, response: { status: res.status, headers, body: body && typeof body === "object" ? scrub(body) : body } }, null, 2));
  const gqlError = Array.isArray(body) && body.some((x) => x?.extensions?.code || x?.message);
  if (!res.ok || gqlError) throw new Error(`${name}: ${res.status} ${typeof body === "string" ? body : JSON.stringify(body)}`);
  return body;
}

const leo = (p, init = {}) => ({ ...init, headers: { accept: "application/json", "content-type": "application/json", authorization: `Bearer ${LEO}`, ...(init.headers ?? {}) } });
const LEO_API = "https://cloud.leonardo.ai/api/rest";
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function credits(label) {
  const me = await call(`leonardo-me-${label}`, `${LEO_API}/v1/me`, leo());
  return me.user_details[0].apiPaidTokens + (me.user_details[0].apiSubscriptionTokens ?? 0);
}

async function uploadImage(key, file) {
  if (state[key]) return state[key];
  const r = await call(`leonardo-init-image-${key}`, `${LEO_API}/v1/init-image`, leo("", { method: "POST", body: JSON.stringify({ extension: "jpg" }) }));
  const { url, fields, id } = r.uploadInitImage;
  const form = new FormData();
  for (const [k, v] of Object.entries(JSON.parse(fields))) form.append(k, v);
  form.append("file", new Blob([fs.readFileSync(path.join(SEED, file))], { type: "image/jpeg" }), file);
  await call(`s3-upload-${key}`, url, { method: "POST", body: form });
  state[key] = id;
  save();
  return id;
}

async function uploadAudio(key, file) {
  if (state[key]) return state[key];
  const r = await call(`leonardo-media-${key}`, `${LEO_API}/v1/media`, leo("", { method: "POST", body: JSON.stringify({ extension: "mp3", originalFilename: path.basename(file) }) }));
  const u = r.uploadMedia ?? r.uploadInitImage ?? r;
  const form = new FormData();
  for (const [k, v] of Object.entries(typeof u.fields === "string" ? JSON.parse(u.fields) : u.fields)) form.append(k, v);
  form.append("file", new Blob([fs.readFileSync(file)], { type: "audio/mpeg" }), path.basename(file));
  await call(`s3-upload-${key}`, u.url, { method: "POST", body: form });
  state[key] = u.uploadId ?? u.id;
  save();
  return state[key];
}

// Starts a v2 generation once, then polls it until it's done.
async function generate(key, body) {
  if (!state[key]) {
    const r = await call(`leonardo-generate-${key}`, `${LEO_API}/v2/generations`, leo("", { method: "POST", body: JSON.stringify(body) }));
    state[key] = { generationId: r.generate?.generationId ?? r.sdGenerationJob?.generationId, cost: r.generate?.cost ?? null };
    save();
  }
  if (state[key].done) return state[key].done;
  for (let i = 0; i < 120; i++) {
    await sleep(i === 0 ? 8000 : 10000);
    const g = await call(`leonardo-poll-${key}`, `${LEO_API}/v1/generations/${state[key].generationId}`, leo());
    const gen = g.generations_by_pk;
    process.stdout.write(`  ${key}: ${gen?.status}\n`);
    if (gen?.status === "COMPLETE") {
      state[key].done = gen.generated_images[0];
      save();
      return state[key].done;
    }
    if (gen?.status === "FAILED") throw new Error(`${key} failed`);
  }
  throw new Error(`${key} timed out`);
}

const el = (init = {}) => ({ ...init, headers: { "xi-api-key": EL, ...(init.headers ?? {}) } });
const ff = (...args) => execFileSync("ffmpeg", ["-y", "-loglevel", "error", ...args]);

async function transcribe(key, file) {
  if (state[key]) return state[key];
  const form = new FormData();
  form.append("model_id", "scribe_v1");
  form.append("file", new Blob([fs.readFileSync(file)]), path.basename(file));
  const r = await call(`el-stt-${key}`, "https://api.elevenlabs.io/v1/speech-to-text", el({ method: "POST", body: form }));
  state[key] = r.text;
  save();
  return r.text;
}

// ---- The run ----

const DALE_VOICE = "cjVigY5qzO86Huf0OWal"; // Dale's voice in the seed: ElevenLabs stock "Eric".
const DALE_IPA = "deɪl ˈwɪtəkər";
const LINE = "Hi, I'm Dale Whitaker, owner of Riverside Roofing. Hail hit your roof? Call us today for a free inspection.";
const SHOT = "Dale, a roofer in his fifties, stands in front of a suburban house and speaks warmly straight to the camera. Locked-off camera, natural daylight, one continuous vertical shot.";

const before = await credits("before");
console.log("Leonardo credits before:", before);

// 1. Starting frame: Nano Banana Pro with two of Dale's Profile photos, at 9:16.
const front = await uploadImage("upload-dale-front", "dale-front.jpg");
const onRoof = await uploadImage("upload-dale-on-roof", "dale-on-roof.jpg");
const frame = await generate("frame", {
  model: "gemini-image-2",
  public: false,
  parameters: {
    width: 768,
    height: 1376,
    quantity: 1,
    prompt: "Photo of the man in these photos standing in front of a suburban house with a freshly repaired roof, looking straight at the camera, mid-shot, natural daylight, vertical framing.",
    prompt_enhance: "OFF",
    guidances: { image_reference: [front, onRoof].map((id) => ({ image: { id, type: "UPLOADED" }, strength: "HIGH" })) },
  },
});
await call("download-frame", frame.url, {}, { binaryAs: "frame.jpg" });
console.log("frame:", frame.id);

// 2a. Arm C (what the prototype shows): Wan 3.0 speaks the line, then Voice Changer turns it into Dale's voice.
const wanC = await generate("video-c", {
  model: "alibaba/wan-3.0",
  public: false,
  parameters: {
    prompt: `${SHOT} He says: "${LINE}"`,
    guidances: { start_frame: [{ image: { id: frame.id, type: "GENERATED" } }] },
    duration: 8,
    resolution: "480p",
    width: 480,
    height: 854,
    motion_has_audio: true,
    seed: 4242,
  },
});
const videoCUrl = wanC.motionMP4URL ?? wanC.url;
await call("download-video-c", videoCUrl, {}, { binaryAs: "c-wan.mp4" });
ff("-i", path.join(media, "c-wan.mp4"), "-vn", "-ac", "1", "-ar", "44100", path.join(media, "c-wan-speech.wav"));
const cHeard = await transcribe("stt-c-wan", path.join(media, "c-wan-speech.wav"));
if (!state.stsC) {
  const form = new FormData();
  form.append("model_id", "eleven_multilingual_sts_v2");
  form.append("voice_settings", JSON.stringify({ stability: 0.5, similarity_boost: 0.75, style: 0 }));
  form.append("audio", new Blob([fs.readFileSync(path.join(media, "c-wan-speech.wav"))], { type: "audio/wav" }), "c-wan-speech.wav");
  await call("el-voice-changer-c", `https://api.elevenlabs.io/v1/speech-to-speech/${DALE_VOICE}?output_format=mp3_44100_128`, el({ method: "POST", body: form }), { binaryAs: "c-dale.mp3" });
  state.stsC = true;
  save();
}
ff("-i", path.join(media, "c-wan.mp4"), "-i", path.join(media, "c-dale.mp3"), "-map", "0:v", "-map", "1:a", "-c:v", "copy", "-c:a", "aac", "-shortest", path.join(media, "c-final.mp4"));

// 2b. Arm B: ElevenLabs v4 reads the line in Dale's voice, his name from its IPA, then Wan 3.0 is given that audio.
const said = LINE.replace("Dale Whitaker", DALE_IPA.split(" ").map((x) => `/${x}/`).join(" "));
if (!state.ttsB) {
  await call("el-tts-b", `https://api.elevenlabs.io/v1/text-to-speech/${DALE_VOICE}?output_format=mp3_44100_128`, el({ method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ text: said, model_id: "eleven_v4" }) }), { binaryAs: "b-dale.mp3" });
  state.ttsB = true;
  save();
}
const audioB = await uploadAudio("upload-audio-b", path.join(media, "b-dale.mp3"));
const wanB = await generate("video-b", {
  model: "alibaba/wan-3.0",
  public: false,
  parameters: {
    prompt: `${SHOT} He says the words in Audio 1, lip-synced precisely to Audio 1.`,
    // Leonardo's Wan 3.0 refuses start_frame together with audio_reference (run 1, 4 Dec), so the frame goes in as a reference.
    guidances: { image_reference: [{ image: { id: frame.id, type: "GENERATED" } }], audio_reference: [{ audio: { id: audioB, type: "UPLOADED" } }] },
    duration: 8,
    resolution: "480p",
    width: 480,
    height: 854,
    motion_has_audio: true,
    seed: 4242,
  },
});
await call("download-video-b", wanB.motionMP4URL ?? wanB.url, {}, { binaryAs: "b-wan.mp4" });
ff("-i", path.join(media, "b-wan.mp4"), "-vn", "-ac", "1", "-ar", "44100", path.join(media, "b-wan-speech.wav"));
const bHeard = await transcribe("stt-b-wan", path.join(media, "b-wan-speech.wav"));
// Lay the exact ElevenLabs take over the video too, to judge the lips against the words we asked for.
ff("-i", path.join(media, "b-wan.mp4"), "-i", path.join(media, "b-dale.mp3"), "-map", "0:v", "-map", "1:a", "-c:v", "copy", "-c:a", "aac", path.join(media, "b-final.mp4"));

const after = await credits("after");
const summary = { line: LINE, sentToV4: said, armC_wanSaid: cHeard, armB_wanSaid: bHeard, leonardoCredits: { before, after, spent: before - after, frame: state.frame.cost, videoC: state["video-c"].cost, videoB: state["video-b"].cost } };
fs.writeFileSync(path.join(run, "summary.json"), JSON.stringify(summary, null, 2));
console.log(JSON.stringify(summary, null, 2));
