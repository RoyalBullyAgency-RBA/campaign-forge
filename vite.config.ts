import { defineConfig, loadEnv, type Plugin } from "vite";
import { prototypeLive } from "./prototype-live";
import react from "@vitejs/plugin-react";
import path from "path";
import fs from "fs";
import crypto from "crypto";
import { componentTagger } from "lovable-tagger";

// PROTOTYPE, throwaway: a local proxy to ElevenLabs for the v2 prototype, in the dev server only.
// The key stays on this machine: it's read from the file named by ELEVENLABS_KEY_FILE (or by .scratch/elevenlabs-key-path),
// never sent to the browser. Every take is saved in .scratch/el-cache under a hash of its exact input
// (voice, model, the text as sent), so asking again with nothing changed plays the saved file and costs nothing.
function elevenLabsProxy(envKey = ""): Plugin {
  const root = __dirname;
  const cache = path.join(root, ".scratch", "el-cache");
  const keyFile = () => process.env.ELEVENLABS_KEY_FILE || (fs.existsSync(path.join(root, ".scratch", "elevenlabs-key-path")) ? fs.readFileSync(path.join(root, ".scratch", "elevenlabs-key-path"), "utf8").trim() : "");
  const key = () => {
    if (envKey) return envKey;
    const f = keyFile();
    return f && fs.existsSync(f) ? fs.readFileSync(f, "utf8").trim() : "";
  };
  const api = (p: string, init: RequestInit = {}) => fetch(`https://api.elevenlabs.io${p}`, { ...init, headers: { "xi-api-key": key(), ...(init.headers ?? {}) } });
  const hash = (x: unknown) => crypto.createHash("sha256").update(JSON.stringify(x)).digest("hex").slice(0, 32);
  const readBody = (req: import("http").IncomingMessage) => new Promise<string>((ok) => {
    let b = "";
    req.on("data", (c) => (b += c));
    req.on("end", () => ok(b));
  });

  // A person's "say it like" text is sent in place of their name, as plain text, which every model reads. That's what
  // an alias rule in a pronunciation dictionary would do; dictionaries need a permission this key doesn't have.
  const withSayAs = (text: string, name: string, sayAs: string) => (sayAs.trim() && name.trim() ? text.split(name.trim()).join(sayAs.trim()) : text);

  return {
    name: "prototype-elevenlabs-proxy",
    apply: "serve",
    configureServer(server) {
      fs.mkdirSync(cache, { recursive: true });
      server.middlewares.use("/api/el", async (req, res) => {
        const send = (status: number, body: unknown) => {
          res.statusCode = status;
          res.setHeader("content-type", "application/json");
          res.end(JSON.stringify(body));
        };
        try {
          if (!key()) return send(503, { error: "No ElevenLabs key on this machine." });
          if (req.method === "GET" && req.url?.startsWith("/voices")) {
            const r = await api("/v2/voices?page_size=100");
            const d = (await r.json()) as { voices: Record<string, unknown>[] };
            return send(r.status, d.voices.map((v) => ({ voice_id: v.voice_id, name: v.name, category: v.category, labels: v.labels ?? {}, description: v.description ?? null, preview_url: v.preview_url ?? null })));
          }
          if (req.method === "GET" && req.url?.startsWith("/subscription")) {
            const r = await api("/v1/user/subscription");
            const d = (await r.json()) as Record<string, unknown>;
            return send(r.status, { tier: d.tier, voice_slots_used: d.voice_slots_used, voice_limit: d.voice_limit, can_use_instant_voice_cloning: d.can_use_instant_voice_cloning, character_count: d.character_count, character_limit: d.character_limit });
          }
          if (req.method === "POST" && req.url?.startsWith("/hear")) {
            const { voiceId, modelId, text, name, sayAs } = JSON.parse(await readBody(req)) as { voiceId: string; modelId: string; text: string; name: string; sayAs: string };
            const said = withSayAs(text, name ?? "", sayAs ?? "");
            const file = path.join(cache, `${hash({ voiceId, modelId, said })}.mp3`);
            res.setHeader("content-type", "audio/mpeg");
            res.setHeader("x-text", encodeURIComponent(said));
            if (fs.existsSync(file)) {
              res.setHeader("x-cache", "hit");
              return res.end(fs.readFileSync(file));
            }
            const r = await api(`/v1/text-to-speech/${voiceId}?output_format=mp3_44100_128`, { method: "POST", headers: { "content-type": "application/json; charset=utf-8" }, body: JSON.stringify({ text: said, model_id: modelId }) });
            if (!r.ok) return send(r.status, { error: await r.text() });
            const audio = Buffer.from(await r.arrayBuffer());
            fs.writeFileSync(file, audio);
            res.setHeader("x-cache", "miss");
            res.setHeader("x-characters", String(r.headers.get("character-cost") ?? said.length));
            return res.end(audio);
          }
          send(404, { error: "Unknown" });
        } catch (e) {
          send(500, { error: String(e) });
        }
      });
    },
  };
}

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, __dirname, "");
  return {
  server: {
    host: "::",
    port: 8080,
    hmr: {
      overlay: false,
    },
    // PROTOTYPE, throwaway: the journeys write their screenshots and traces into .proof, as Playwright's own
    // test-results is left unwatched. Watched, it kept each dev server on this folder busy, and a run of every journey
    // took 20 to 36 minutes instead of 6.
    watch: { ignored: ["**/.proof/**"] },
  },
  plugins: [react(), mode === "development" && componentTagger(), elevenLabsProxy(env.ELEVENLABS_API_KEY), prototypeLive(env)].filter(Boolean),
  resolve: {
    alias: {
      "@": path.resolve(__dirname, "./src"),
    },
  },
  };
});
