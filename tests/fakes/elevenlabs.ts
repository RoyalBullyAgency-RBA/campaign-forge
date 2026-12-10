// ElevenLabs, as the app's door (src/server/services/elevenlabs.ts) calls it: the agency
// account's voices, listed a page at a time (GET /v2/voices) or one by its id (GET /v1/voices/:id),
// each voice's preview, which the browser plays from the address the voice names, and text read
// aloud in one of the account's voices with a model (POST /v1/text-to-speech/:voice_id). The
// account's plan and how many of its voice slots are used (GET /v1/user/subscription), and a voice
// cloned from recordings (POST /v1/voices/add), which takes a slot and has no preview until
// ElevenLabs makes one. The fake reads WAV recordings only, and refuses any other file as
// ElevenLabs refuses one it can't read. Every call but a preview needs the key the app was started
// with. A voice the account doesn't hold is answered as ElevenLabs answers it: 400 when it's read,
// 404 when a line is read aloud in it. Nothing here is billed or leaves this machine.
//
// A journey says which voices the account holds with `holds()`, asks which previews the browser
// played with `previewsPlayed()`, what the app had read aloud with `spoken()`, and which voices it
// had cloned with `cloned()`. `verifiesClones()` has ElevenLabs want to verify each clone before
// it can be used, as it does some. Until a journey says, the account holds a few of ElevenLabs' own
// stock voices, so `node scripts/dev.ts` has some to pick.
import { randomUUID } from "node:crypto";
import { createServer, type IncomingMessage, type ServerResponse } from "node:http";
import { buffer, text } from "node:stream/consumers";
import { z } from "zod";

import type { Fake } from "../support/fakes.ts";

/** The key the app is started with. Any other is refused, as ElevenLabs refuses a wrong one. */
const KEY = "fake-elevenlabs-key";

/** What ElevenLabs says a voice is: its own stock voice, designed, cloned, or from its library. */
export type Category = "premade" | "generated" | "cloned" | "professional";

/** A voice in the account, as a journey gives it. Its preview is served by the fake. */
export type FakeVoice = {
  voice_id: string;
  name: string;
  category: Category;
  labels?: Record<string, string>;
  description?: string | null;
  /** Whether ElevenLabs has a preview of it. Every voice does but a clone just made. */
  preview?: boolean;
  /** Whether ElevenLabs wants to verify it before it can be used. Only a clone may. */
  needsVerification?: boolean;
};

/** The account's plan: its name, and how many voices beyond ElevenLabs' own it can hold. */
const PLAN = { tier: "creator", voiceLimit: 30 };

/** ElevenLabs' own stock voices, which every account holds. */
const STOCK: FakeVoice[] = [
  {
    voice_id: "cjVigY5qzO86Huf0OWal",
    name: "Eric - Smooth, Trustworthy",
    category: "premade",
    labels: { accent: "american", gender: "male", age: "middle_aged" },
  },
  {
    voice_id: "EXAVITQu4vr4xnSDxMaL",
    name: "Sarah - Mature, Reassuring, Confident",
    category: "premade",
    labels: { accent: "american", gender: "female", age: "young" },
  },
  {
    voice_id: "N2lVS1w4EtoT3dr4eOWO",
    name: "Callum - Husky Trickster",
    category: "premade",
    labels: { accent: "american", gender: "male", age: "middle_aged" },
  },
];

/** Text the app had read aloud: in which voice, with which model, and the words. */
export type Spoken = { voice: string; model: string; text: string };

/** A voice the app had cloned: its id and name, the recordings' names, and whether noise was removed. */
export type Clone = {
  voice_id: string;
  name: string;
  files: string[];
  removeBackgroundNoise: boolean;
};

/** The account as it is now, changed only by a journey's or the app's call. */
const account: {
  voices: FakeVoice[];
  played: string[];
  spoken: Spoken[];
  cloned: Clone[];
  /** Whether ElevenLabs wants to verify each clone it makes before it can be used. */
  verifiesClones: boolean;
} = {
  voices: STOCK,
  played: [],
  spoken: [],
  cloned: [],
  verifiesClones: false,
};

/** The voice slots taken: every voice but ElevenLabs' own stock ones takes one. */
const slotsUsed = () => account.voices.filter((voice) => voice.category !== "premade").length;

/** A third of a second of a quiet tone, as a WAV: what every preview plays. */
function tone(): Buffer {
  const rate = 8000;
  const samples = Math.round(rate / 3);
  const wav = Buffer.alloc(44 + samples);
  wav.write("RIFF", 0, "ascii");
  wav.writeUInt32LE(36 + samples, 4);
  wav.write("WAVEfmt ", 8, "ascii");
  wav.writeUInt32LE(16, 16);
  wav.writeUInt16LE(1, 20); // PCM
  wav.writeUInt16LE(1, 22); // mono
  wav.writeUInt32LE(rate, 24);
  wav.writeUInt32LE(rate, 28);
  wav.writeUInt16LE(1, 32);
  wav.writeUInt16LE(8, 34); // bits per sample
  wav.write("data", 36, "ascii");
  wav.writeUInt32LE(samples, 40);
  for (let at = 0; at < samples; at += 1) {
    wav.writeUInt8(128 + Math.round(20 * Math.sin((2 * Math.PI * 440 * at) / rate)), 44 + at);
  }
  return wav;
}

const PREVIEW = tone();

/** What ElevenLabs is asked to read aloud. */
const SPEECH = z.object({ text: z.string().min(1), model_id: z.string().min(1) });

/** A voice as ElevenLabs answers with it, its preview at this fake's own address. */
const asAnswered = (voice: FakeVoice, here: string) => ({
  voice_id: voice.voice_id,
  name: voice.name,
  category: voice.category,
  labels: voice.labels ?? {},
  description: voice.description ?? null,
  preview_url: voice.preview === false ? null : `${here}/previews/${voice.voice_id}.wav`,
  voice_verification: {
    requires_verification: voice.needsVerification === true,
    is_verified: false,
    verification_failures: [],
    verification_attempts_count: 0,
    language: null,
    verification_attempts: null,
  },
});

/** What ElevenLabs says of a voice it doesn't hold. */
const noSuchVoice = (id: string) => ({
  detail: {
    type: "not_found",
    code: "voice_not_found",
    message: `A voice with ID '${id}' was not found.`,
    status: "voice_not_found",
    request_id: randomUUID(),
  },
});

/** What ElevenLabs says when it refuses a call: 400, with why. */
const refuse = (response: ServerResponse, status: string, message: string) =>
  json(response, 400, { detail: { status, message } });

/** Whether these bytes are a WAV recording, the only kind the fake reads. */
const isWav = (bytes: Buffer) =>
  bytes.length > 44 &&
  bytes.toString("ascii", 0, 4) === "RIFF" &&
  bytes.toString("ascii", 8, 12) === "WAVE";

/** A voice cloned from the recordings sent, added to the account with no preview yet. */
async function clone(request: IncomingMessage, response: ServerResponse) {
  const form = await new Request("http://fake/v1/voices/add", {
    method: "POST",
    headers: { "content-type": request.headers["content-type"] ?? "" },
    body: await buffer(request),
  }).formData();
  const name = form.get("name");
  const files = form.getAll("files").filter((file) => file instanceof File);
  if (typeof name !== "string" || name.trim() === "") {
    json(response, 422, { detail: [{ loc: ["body", "name"], msg: "Field required" }] });
    return;
  }
  if (files.length === 0) {
    json(response, 422, { detail: [{ loc: ["body", "files"], msg: "Field required" }] });
    return;
  }
  for (const file of files) {
    if (!isWav(Buffer.from(await file.arrayBuffer()))) {
      refuse(response, "invalid_audio", `${file.name} couldn't be read as audio.`);
      return;
    }
  }
  if (slotsUsed() >= PLAN.voiceLimit) {
    refuse(
      response,
      "voice_limit_reached",
      `You have reached your maximum amount of custom voices (${PLAN.voiceLimit}).`,
    );
    return;
  }
  const voice_id = randomUUID().replaceAll("-", "").slice(0, 20);
  const description = form.get("description");
  account.voices = [
    ...account.voices,
    {
      voice_id,
      name: name.trim(),
      category: "cloned",
      description: typeof description === "string" ? description : null,
      preview: false,
      needsVerification: account.verifiesClones,
    },
  ];
  account.cloned.push({
    voice_id,
    name: name.trim(),
    files: files.map((file) => file.name),
    removeBackgroundNoise: form.get("remove_background_noise") === "true",
  });
  json(response, 200, { voice_id, requires_verification: account.verifiesClones });
}

function json(response: ServerResponse, status: number, body: unknown) {
  response.writeHead(status, { "content-type": "application/json" });
  response.end(JSON.stringify(body));
}

async function answer(request: IncomingMessage, response: ServerResponse) {
  const here = `http://${request.headers.host ?? "127.0.0.1"}`;
  const url = new URL(request.url ?? "/", here);

  const preview = /^\/previews\/([^/]+)\.wav$/.exec(url.pathname)?.[1];
  if (request.method === "GET" && preview !== undefined) {
    if (!account.voices.some((voice) => voice.voice_id === preview && voice.preview !== false)) {
      response.writeHead(404).end();
      return;
    }
    // A browser may ask for one preview more than once as it plays it.
    if (!account.played.includes(preview)) account.played.push(preview);
    response.writeHead(200, { "content-type": "audio/wav", "content-length": PREVIEW.length });
    response.end(PREVIEW);
    return;
  }

  if (request.headers["xi-api-key"] !== KEY) {
    json(response, 401, { detail: { status: "invalid_api_key", message: "Invalid API key" } });
    return;
  }

  if (request.method === "GET" && url.pathname === "/v1/user/subscription") {
    json(response, 200, {
      tier: PLAN.tier,
      status: "active",
      voice_limit: PLAN.voiceLimit,
      voice_slots_used: slotsUsed(),
      can_use_instant_voice_cloning: true,
    });
    return;
  }

  if (request.method === "POST" && url.pathname === "/v1/voices/add") {
    await clone(request, response);
    return;
  }

  if (request.method === "GET" && url.pathname === "/v2/voices") {
    const size = Math.min(Number(url.searchParams.get("page_size") ?? "10"), 100);
    const from = Number(url.searchParams.get("next_page_token") ?? "0");
    const page = account.voices.slice(from, from + size);
    const next = from + page.length;
    const more = next < account.voices.length;
    json(response, 200, {
      voices: page.map((voice) => asAnswered(voice, here)),
      has_more: more,
      total_count: account.voices.length,
      next_page_token: more ? String(next) : null,
    });
    return;
  }

  const one = /^\/v1\/voices\/([^/]+)$/.exec(url.pathname)?.[1];
  if (request.method === "GET" && one !== undefined) {
    const voice = account.voices.find((each) => each.voice_id === one);
    if (!voice) {
      // ElevenLabs answers a read of a voice it doesn't hold with 400, not 404.
      json(response, 400, noSuchVoice(one));
      return;
    }
    json(response, 200, asAnswered(voice, here));
    return;
  }

  const speaker = /^\/v1\/text-to-speech\/([^/]+)$/.exec(url.pathname)?.[1];
  if (request.method === "POST" && speaker !== undefined) {
    if (!account.voices.some((voice) => voice.voice_id === speaker)) {
      json(response, 404, {
        detail: {
          status: "voice_not_found",
          message: `A voice with the voice_id ${speaker} was not found.`,
        },
      });
      return;
    }
    const asked = SPEECH.safeParse(JSON.parse(await text(request)));
    if (!asked.success) {
      json(response, 422, { detail: { status: "invalid_request", message: asked.error.message } });
      return;
    }
    account.spoken.push({ voice: speaker, model: asked.data.model_id, text: asked.data.text });
    response.writeHead(200, { "content-type": "audio/wav", "content-length": PREVIEW.length });
    response.end(PREVIEW);
    return;
  }

  json(response, 404, { detail: { status: "not_found", message: "Not found" } });
}

/** The fake, and what a journey asks of it. */
type ElevenLabs = Fake & {
  holds: (voices: FakeVoice[]) => void;
  previewsPlayed: () => string[];
  spoken: () => Spoken[];
  cloned: () => Clone[];
  verifiesClones: () => void;
};

export const elevenLabs: ElevenLabs = {
  name: "ELEVENLABS",
  serve: async (port: number) => {
    const server = createServer((request, response) => {
      answer(request, response).catch((error: unknown) => {
        json(response, 500, { detail: { status: "fake_failed", message: String(error) } });
      });
    });
    await new Promise<void>((listening) => server.listen(port, "127.0.0.1", listening));
    return {
      close: () =>
        new Promise<void>((closed) => {
          server.closeAllConnections();
          server.close(() => closed());
        }),
    };
  },
  settings: (url: string) => ({ ELEVENLABS_URL: url, ELEVENLABS_API_KEY: KEY }),

  /**
   * The account holds these voices, in this order, and no others. No preview has been played and
   * nothing has been read aloud or cloned.
   */
  holds(voices: FakeVoice[]): void {
    account.voices = voices;
    account.played = [];
    account.spoken = [];
    account.cloned = [];
    account.verifiesClones = false;
  },

  /** Each voice whose preview the browser played since the account was last given its voices. */
  previewsPlayed(): string[] {
    return [...account.played];
  },

  /** What the app had read aloud since the account was last given its voices, in order. */
  spoken(): Spoken[] {
    return [...account.spoken];
  },

  /** The voices the app had cloned since the account was last given its voices, in order. */
  cloned(): Clone[] {
    return [...account.cloned];
  },

  /**
   * ElevenLabs wants to verify each voice cloned from now on before it can be used: it's in the
   * account, and says so, until the account is next given its voices.
   */
  verifiesClones(): void {
    account.verifiesClones = true;
  },
};
