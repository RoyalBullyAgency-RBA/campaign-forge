// PROTOTYPE, throwaway: real calls for the v2 prototype's Generate buttons, in the dev server only.
// Keys come from .env.local (LEONARDO_API_KEY, ELEVENLABS_API_KEY) and never reach the browser.
// Each Generate starts a job; the browser polls it. Every request and response is saved under .scratch/live/captures
// (keys left out), every file under .scratch/live/media, and every Leonardo cost in .scratch/live/ledger.json.
import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import { execFileSync } from "node:child_process";
import type { IncomingMessage } from "node:http";
import type { Plugin } from "vite";

type Ref = { file: string } | { generated: string };
type Line = { voiceId: string; name: string; words: string };
type Cost = { amount: string; unit: string } | null;
type Job = { id: string; kind: string; status: "working" | "done" | "failed"; step: string; result?: unknown; error?: string; cost: number };

const LEO_API = "https://cloud.leonardo.ai/api/rest";
const EL_API = "https://api.elevenlabs.io";
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

export function prototypeLive(env: Record<string, string>): Plugin {
  const root = __dirname;
  const base = path.join(root, ".scratch", "live");
  const cap = path.join(base, "captures");
  const media = path.join(base, "media");
  const ledgerFile = path.join(base, "ledger.json");
  const uploadsFile = path.join(base, "uploads.json");
  const reelsDir = path.join(base, "reels");
  const LEO = env.LEONARDO_API_KEY ?? "";
  const EL = env.ELEVENLABS_API_KEY ?? "";
  const jobs = new Map<string, Job>();
  const readJson = <T,>(f: string, d: T): T => (fs.existsSync(f) ? (JSON.parse(fs.readFileSync(f, "utf8")) as T) : d);
  // A Profile photo is uploaded to Leonardo once; its id is reused after that (ids don't expire).
  const uploads = () => readJson<Record<string, string>>(uploadsFile, {});
  const ledger = () => readJson<{ at: string; what: string; dollars: number }[]>(ledgerFile, []);
  let n = 0;

  async function call(name: string, url: string, init: RequestInit = {}, binaryAs?: string): Promise<any> {
    const t0 = Date.now();
    const res = await fetch(url, init);
    let body: any;
    if (binaryAs && res.ok) {
      const buf = Buffer.from(await res.arrayBuffer());
      fs.writeFileSync(path.join(media, binaryAs), buf);
      body = { savedAs: binaryAs, bytes: buf.length };
    } else {
      const text = await res.text();
      try {
        body = JSON.parse(text);
      } catch {
        body = text;
      }
    }
    const reqBody = typeof init.body === "string" ? init.body : init.body ? "<form>" : undefined;
    const file = `${new Date(t0).toISOString().replace(/[:.]/g, "-")}-${String(++n).padStart(3, "0")}-${name}.json`;
    fs.writeFileSync(path.join(cap, file), JSON.stringify({ name, ms: Date.now() - t0, request: { method: init.method ?? "GET", url: url.split("?")[0], body: reqBody }, response: { status: res.status, body } }, null, 2));
    const gqlError = Array.isArray(body) && body.some((x: any) => x?.extensions?.code || x?.message);
    if (!res.ok || gqlError) throw new Error(`${name}: ${res.status} ${typeof body === "string" ? body.slice(0, 400) : JSON.stringify(body).slice(0, 400)}`);
    return body;
  }
  const leo = (init: RequestInit = {}): RequestInit => ({ ...init, headers: { accept: "application/json", "content-type": "application/json", authorization: `Bearer ${LEO}`, ...(init.headers ?? {}) } });
  const el = (init: RequestInit = {}): RequestInit => ({ ...init, headers: { "xi-api-key": EL, ...(init.headers ?? {}) } });
  const ff = (...args: string[]) => {
    try {
      return execFileSync("ffmpeg", ["-y", "-loglevel", "error", ...args], { stdio: ["ignore", "pipe", "pipe"], windowsHide: true });
    } catch (e) {
      const err = e as { stderr?: Buffer; message: string; status?: number; signal?: string; code?: string };
      throw new Error(`ffmpeg (status ${err.status}, signal ${err.signal}, code ${err.code}, PATH has ffmpeg: ${/ffmpeg/i.test(process.env.PATH ?? process.env.Path ?? "")}): ${err.stderr?.toString().trim() || err.message}`);
    }
  };
  // Length of a 44.1 kHz mono 16-bit WAV that ff() wrote, read from its size (no second tool to spawn).
  const duration = (file: string) => (fs.statSync(file).size - 44) / (44100 * 2);

  // Upload a local image (a Profile photo in public/, or a file in media/) and return its Leonardo init-image id.
  async function upload(file: string): Promise<string> {
    const abs = file.startsWith("/v2-seed/") ? path.join(root, "public", file) : path.join(media, path.basename(file));
    const digest = crypto.createHash("sha256").update(fs.readFileSync(abs)).digest("hex").slice(0, 24);
    const known = uploads();
    if (known[digest]) return known[digest];
    const ext = path.extname(abs).slice(1).toLowerCase() === "png" ? "png" : "jpg";
    const r = await call("leonardo-init-image", `${LEO_API}/v1/init-image`, leo({ method: "POST", body: JSON.stringify({ extension: ext }) }));
    const { url, fields, id } = r.uploadInitImage;
    const form = new FormData();
    for (const [k, v] of Object.entries(JSON.parse(fields) as Record<string, string>)) form.append(k, v);
    form.append("file", new Blob([fs.readFileSync(abs)], { type: ext === "png" ? "image/png" : "image/jpeg" }), path.basename(abs));
    await call("s3-upload", url, { method: "POST", body: form });
    fs.writeFileSync(uploadsFile, JSON.stringify({ ...known, [digest]: id }, null, 2));
    return id as string;
  }
  const guidance = async (refs: Ref[]) => Promise.all(refs.map(async (x) => ("generated" in x ? { id: x.generated, type: "GENERATED" } : { id: await upload(x.file), type: "UPLOADED" })));

  // Start a v2 generation, record its cost, poll until it's done. Returns the first output.
  async function generate(job: Job, what: string, body: unknown) {
    const r = await call(`leonardo-generate-${job.kind}`, `${LEO_API}/v2/generations`, leo({ method: "POST", body: JSON.stringify(body) }));
    const id = r.generate?.generationId ?? r.sdGenerationJob?.generationId;
    const cost = (r.generate?.cost ?? null) as Cost;
    const dollars = cost?.unit === "DOLLARS" ? Number(cost.amount) : 0;
    job.cost += dollars;
    fs.writeFileSync(ledgerFile, JSON.stringify([...ledger(), { at: new Date().toISOString(), what, dollars, cost, generationId: id }], null, 2));
    for (let i = 0; i < 180; i++) {
      await sleep(i === 0 ? 6000 : 5000);
      const g = await call(`leonardo-poll-${job.kind}`, `${LEO_API}/v1/generations/${id}`, leo());
      const gen = g.generations_by_pk;
      job.step = `${what}: ${String(gen?.status ?? "waiting").toLowerCase()}`;
      if (gen?.status === "COMPLETE") return { generationId: id as string, out: gen.generated_images[0] as { id: string; url: string; motionMP4URL?: string } };
      if (gen?.status === "FAILED") throw new Error(`${what} failed on Leonardo`);
    }
    throw new Error(`${what} timed out`);
  }

  const name = (kind: string, ext: string) => `${new Date().toISOString().replace(/[:.]/g, "-")}-${kind}.${ext}`;
  const mediaUrl = (f: string) => `/api/live/media/${f}`;

  // ---- The three things a reel makes ----

  async function cover(job: Job, p: { prompt: string; refs: Ref[]; model: string }) {
    const refs = await guidance(p.refs.slice(0, 6));
    const model = p.model === "gpt-image" ? "openai/gpt-image-2.6-sunburst" : "gemini-image-2";
    const params: Record<string, unknown> = { prompt: p.prompt, width: 768, height: 1376, quantity: 1, prompt_enhance: "OFF" };
    if (refs.length) params.guidances = { image_reference: refs.map((image) => (model === "gemini-image-2" ? { image, strength: "HIGH" } : { image })) };
    const { out } = await generate(job, "cover picture", { model, public: false, parameters: params });
    const file = name("cover", "jpg");
    await call("download-cover", out.url, {}, file);
    return { url: mediaUrl(file), leonardoId: out.id };
  }

  async function hook(job: Job, p: { text: string; look: string; picture?: Ref }) {
    const refs = p.picture ? await guidance([p.picture]) : [];
    const prompt = `A title graphic for the first seconds of a vertical social video. The words, exactly, spelled exactly: "${p.text}". ${p.look ? `Style: ${p.look}.` : "Bold, easy to read on a phone."} Only the lettering and its own shapes, on a fully transparent background: no photo, no people, no scene. The attached picture is only so the colors fit it; don't draw it. Keep the lettering inside the middle 80% of the width.`;
    const params: Record<string, unknown> = { prompt, width: 768, height: 1376, quantity: 1, quality: "MEDIUM", transparency: true, prompt_enhance: "OFF" };
    if (refs.length) params.guidances = { image_reference: refs.map((image) => ({ image })) };
    const { out } = await generate(job, "hook layer", { model: "openai/gpt-image-2.6-sunburst", public: false, parameters: params });
    const file = name("hook", "png");
    await call("download-hook", out.url, {}, file);
    return { url: mediaUrl(file) };
  }

  // Kling 4.0 speaks the lines itself; then each line's stretch of speech is turned into its speaker's voice.
  async function clip(job: Job, p: { prompt: string; seconds: number; start: Ref; end?: Ref; refs: Ref[]; lines: Line[] }) {
    const [start] = await guidance([p.start]);
    const end = p.end ? (await guidance([p.end]))[0] : null;
    const refs = await guidance(p.refs.slice(0, 10));
    const guidances: Record<string, unknown> = { start_frame: [{ image: start }] };
    if (end) guidances.end_frame = [{ image: end }];
    if (refs.length) guidances.image_reference = refs.map((image) => ({ image }));
    const seconds = Math.max(3, Math.min(30, Math.round(p.seconds)));
    const { out } = await generate(job, "clip", { model: "kling-4.0", public: false, parameters: { prompt: p.prompt.slice(0, 2500), duration: seconds, width: 720, height: 1280, motion_has_audio: true, quantity: 1, guidances } });
    const stem = name("clip", "").slice(0, -1);
    const raw = `${stem}-raw.mp4`;
    await call("download-clip", out.motionMP4URL ?? out.url, {}, raw);
    const rawAbs = path.join(media, raw);
    const first = `${stem}-first.jpg`;
    const last = `${stem}-last.jpg`;
    ff("-i", rawAbs, "-frames:v", "1", "-q:v", "2", path.join(media, first));
    ff("-sseof", "-0.1", "-i", rawAbs, "-update", "1", "-q:v", "2", path.join(media, last));
    const result = { video: mediaUrl(raw), raw: mediaUrl(raw), first: mediaUrl(first), last: mediaUrl(last), heard: "", segments: [] as { name: string; from: number; to: number }[], dollars: job.cost };
    if (!p.lines.length) return result;
    return { ...result, ...(await voiceOver(job, rawAbs, stem, p.lines)), dollars: job.cost };
  }

  // Transcribe the model's speech, cut it at the line boundaries, turn each stretch into its speaker's voice and lay it
  // back on the video. Also runs on its own (POST /voice) on a video already on disk, to check this half for free.
  async function voiceOver(job: Job, rawAbs: string, stem: string, lines: Line[]) {
    const p = { lines };
    const result = { video: "", heard: "", segments: [] as { name: string; from: number; to: number }[] };

    // What was said, word by word, to find where each line starts and ends.
    job.step = "transcribing the speech";
    const wav = `${stem}-speech.wav`;
    ff("-i", rawAbs, "-vn", "-ac", "1", "-ar", "44100", path.join(media, wav));
    const form = new FormData();
    form.append("model_id", "scribe_v1");
    form.append("timestamps_granularity", "word");
    form.append("file", new Blob([fs.readFileSync(path.join(media, wav))]), wav);
    const stt = await call("el-stt", `${EL_API}/v1/speech-to-text`, el({ method: "POST", body: form }));
    const words = ((stt.words ?? []) as { text: string; start: number; end: number; type: string }[]).filter((w) => w.type === "word");
    result.heard = stt.text ?? "";
    const total = duration(path.join(media, wav));

    // Each line owns as many heard words as it has written words, in order; a cut goes halfway between two lines.
    const counts = p.lines.map((l) => l.words.trim().split(/\s+/).filter(Boolean).length);
    const scale = words.length / Math.max(1, counts.reduce((a, b) => a + b, 0));
    const cuts: number[] = [0];
    let at = 0;
    for (let i = 0; i < p.lines.length - 1; i++) {
      at += counts[i] * scale;
      const a = words[Math.max(0, Math.min(words.length - 1, Math.round(at) - 1))];
      const b = words[Math.max(0, Math.min(words.length - 1, Math.round(at)))];
      cuts.push(a && b ? (a.end + b.start) / 2 : (total * (i + 1)) / p.lines.length);
    }
    cuts.push(total);

    // Neighbouring lines by the same speaker are one stretch, so the voice runs once per stretch.
    const stretches: { voiceId: string; name: string; from: number; to: number }[] = [];
    p.lines.forEach((l, i) => {
      const prev = stretches[stretches.length - 1];
      if (prev && prev.voiceId === l.voiceId) prev.to = cuts[i + 1];
      else stretches.push({ voiceId: l.voiceId, name: l.name, from: cuts[i], to: cuts[i + 1] });
    });
    const parts: string[] = [];
    for (const [i, s] of stretches.entries()) {
      job.step = `voice for ${s.name}${stretches.length > 1 ? ` (${i + 1} of ${stretches.length})` : ""}`;
      const part = `${stem}-part${i}.wav`;
      ff("-i", path.join(media, wav), "-ss", s.from.toFixed(3), "-to", s.to.toFixed(3), path.join(media, part));
      const f = new FormData();
      f.append("model_id", "eleven_multilingual_sts_v2");
      f.append("voice_settings", JSON.stringify({ stability: 0.5, similarity_boost: 0.75, style: 0 }));
      f.append("audio", new Blob([fs.readFileSync(path.join(media, part))], { type: "audio/wav" }), part);
      const voiced = `${stem}-voice${i}.mp3`;
      await call("el-voice-changer", `${EL_API}/v1/speech-to-speech/${s.voiceId}?output_format=mp3_44100_128`, el({ method: "POST", body: f }), voiced);
      parts.push(voiced);
      result.segments.push({ name: s.name, from: s.from, to: s.to });
    }
    const voice = `${stem}-voice.wav`;
    const inputs = parts.flatMap((x) => ["-i", path.join(media, x)]);
    ff(...inputs, "-filter_complex", `${parts.map((_, i) => `[${i}:a]`).join("")}concat=n=${parts.length}:v=0:a=1[a]`, "-map", "[a]", path.join(media, voice));
    const final = `${stem}.mp4`;
    ff("-i", rawAbs, "-i", path.join(media, voice), "-map", "0:v", "-map", "1:a", "-c:v", "copy", "-c:a", "aac", "-shortest", path.join(media, final));
    return { ...result, video: mediaUrl(final) };
  }

  async function voice(job: Job, p: { file: string; lines: Line[] }) {
    const abs = p.file.startsWith("/v2-seed/") ? path.join(root, "public", p.file) : path.join(media, path.basename(p.file));
    return voiceOver(job, abs, name("voice-check", "").slice(0, -1), p.lines);
  }

  const kinds: Record<string, (job: Job, p: any) => Promise<unknown>> = { cover, hook, clip, voice };

  const readBody = (req: IncomingMessage) =>
    new Promise<string>((ok) => {
      let b = "";
      req.on("data", (c) => (b += c));
      req.on("end", () => ok(b));
    });

  return {
    name: "prototype-live",
    apply: "serve",
    configureServer(server) {
      fs.mkdirSync(cap, { recursive: true });
      fs.mkdirSync(media, { recursive: true });
      fs.mkdirSync(reelsDir, { recursive: true });
      server.middlewares.use("/api/live", async (req, res) => {
        const send = (status: number, body: unknown) => {
          res.statusCode = status;
          res.setHeader("content-type", "application/json");
          res.end(JSON.stringify(body));
        };
        try {
          const url = req.url ?? "/";
          if (req.method === "GET" && url.startsWith("/media/")) {
            const f = path.join(media, path.basename(decodeURIComponent(url.slice(7).split("?")[0])));
            if (!fs.existsSync(f)) return send(404, { error: "No such file" });
            const ext = path.extname(f);
            res.setHeader("content-type", ext === ".mp4" ? "video/mp4" : ext === ".png" ? "image/png" : ext === ".jpg" ? "image/jpeg" : ext === ".mp3" ? "audio/mpeg" : "application/octet-stream");
            // Byte ranges, so a browser can stream a clip and jump around in it instead of waiting for all of it.
            const size = fs.statSync(f).size;
            res.setHeader("accept-ranges", "bytes");
            const m = /^bytes=(\d*)-(\d*)$/.exec(String(req.headers.range ?? ""));
            if (m && (m[1] || m[2])) {
              const start = m[1] ? Number(m[1]) : Math.max(0, size - Number(m[2]));
              const end = m[1] && m[2] ? Math.min(Number(m[2]), size - 1) : size - 1;
              if (start > end || start >= size) {
                res.statusCode = 416;
                res.setHeader("content-range", `bytes */${size}`);
                return res.end();
              }
              res.statusCode = 206;
              res.setHeader("content-range", `bytes ${start}-${end}/${size}`);
              res.setHeader("content-length", String(end - start + 1));
              return fs.createReadStream(f, { start, end }).pipe(res);
            }
            res.setHeader("content-length", String(size));
            return fs.createReadStream(f).pipe(res);
          }
          // Reels with real results, kept here so they survive a reload and open in any browser.
          if (url.startsWith("/reels")) {
            if (req.method === "GET") {
              const all = Object.fromEntries(fs.readdirSync(reelsDir).filter((f) => f.endsWith(".json")).map((f) => [f.slice(0, -5), JSON.parse(fs.readFileSync(path.join(reelsDir, f), "utf8"))]));
              return send(200, all);
            }
            if (req.method === "POST") {
              const reel = JSON.parse(await readBody(req)) as { id?: string };
              if (!reel.id || !/^[\w-]+$/.test(reel.id)) return send(400, { error: "A reel needs an id" });
              fs.writeFileSync(path.join(reelsDir, `${reel.id}.json`), JSON.stringify(reel, null, 2));
              return send(200, { saved: reel.id });
            }
          }
          if (req.method === "GET" && url.startsWith("/status")) {
            const spent = ledger().reduce((a, x) => a + x.dollars, 0);
            return send(200, { ready: !!LEO && !!EL, spent: Math.round(spent * 10000) / 10000, calls: ledger().length });
          }
          if (req.method === "GET" && url.startsWith("/job/")) {
            const job = jobs.get(url.slice(5));
            return job ? send(200, job) : send(404, { error: "No such job" });
          }
          const kind = url.slice(1).split("?")[0];
          if (req.method === "POST" && kinds[kind]) {
            if (!LEO || !EL) return send(503, { error: "No Leonardo or ElevenLabs key in .env.local." });
            const payload = JSON.parse(await readBody(req));
            const job: Job = { id: crypto.randomUUID(), kind, status: "working", step: "starting", cost: 0 };
            jobs.set(job.id, job);
            kinds[kind](job, payload)
              .then((result) => Object.assign(job, { status: "done", step: "done", result }))
              .catch((e: unknown) => Object.assign(job, { status: "failed", error: String(e instanceof Error ? e.message : e) }));
            return send(202, { id: job.id });
          }
          send(404, { error: "Unknown" });
        } catch (e) {
          send(500, { error: String(e) });
        }
      });
    },
  };
}
