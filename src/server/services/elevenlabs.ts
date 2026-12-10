// The one door to ElevenLabs: the agency account's voices, every one of them or one by its id, a
// line read aloud in one of them, the account's plan and its voice slots, and a voice cloned from
// recordings. Reading voices costs no credits; reading a line aloud costs a credit a character; a
// clone takes one of the plan's voice slots, and may need verifying in ElevenLabs before it can be
// used. Tests and `node scripts/dev.ts` send it to the fake in tests/fakes/elevenlabs.ts.
import { z } from "zod";

import type { Slots } from "@/lib/clones";
import { failure, success, type Result } from "@/lib/result";
import { aboutOf, kindOf, type Voice } from "@/lib/voices";

import { elevenLabsEnv } from "../env";

/** How long ElevenLabs has to answer one call. */
const WAIT_MS = 20_000;

/** How long ElevenLabs has to take recordings and clone a voice from them. */
const CLONE_WAIT_MS = 120_000;

/** The most voices ElevenLabs lists in one answer. */
const PAGE_SIZE = 100;

/** The most answers a list is read over: far more voices than any plan holds. */
const PAGES = 50;

/** ElevenLabs' id for a voice, as the database holds one: letters and digits. */
export const VOICE_ID = z.string().regex(/^[A-Za-z0-9_-]{1,100}$/);

const VOICE = z.object({
  voice_id: VOICE_ID,
  name: z.string(),
  category: z.string().nullish(),
  labels: z.record(z.string(), z.string()).nullish().catch(null),
  description: z.string().nullish(),
  preview_url: z.url().nullish().catch(null),
  voice_verification: z
    .object({ requires_verification: z.boolean(), is_verified: z.boolean() })
    .nullish()
    .catch(null),
});

const PAGE = z.object({
  voices: z.array(VOICE),
  has_more: z.boolean(),
  next_page_token: z.string().nullish(),
});

const asVoice = (voice: z.infer<typeof VOICE>): Voice => ({
  id: voice.voice_id,
  name: voice.name.trim() || voice.voice_id,
  kind: kindOf(voice.category ?? ""),
  about: aboutOf(voice.labels ?? {}, voice.description ?? null),
  preview: voice.preview_url ?? null,
  needsVerification:
    voice.voice_verification?.requires_verification === true &&
    !voice.voice_verification.is_verified,
});

/** Why ElevenLabs refused a call, as its code and status say it: "voice_not_found". */
const REFUSAL_CODE = z.object({
  detail: z.object({ code: z.string().nullish(), status: z.string().nullish() }),
});

/**
 * Whether ElevenLabs' answer says the account holds no voice with the id asked for. It answers a
 * voice read for a missing one with 400 and `voice_not_found`, and other calls with 404.
 */
export function saysNoSuchVoice(status: number, said: string): boolean {
  if (status === 404) return true;
  if (status !== 400) return false;
  const read = REFUSAL_CODE.safeParse(safeJson(said));
  return (
    read.success &&
    (read.data.detail.code === "voice_not_found" || read.data.detail.status === "voice_not_found")
  );
}

/** ElevenLabs' answer to a GET, or null when it says there's no such voice. Throws on any other failure. */
async function get(path: string, query: Record<string, string> = {}): Promise<unknown> {
  const { ELEVENLABS_URL, ELEVENLABS_API_KEY } = elevenLabsEnv();
  const url = new URL(path, ELEVENLABS_URL);
  for (const [name, value] of Object.entries(query)) url.searchParams.set(name, value);
  const answer = await fetch(url, {
    headers: { "xi-api-key": ELEVENLABS_API_KEY, accept: "application/json" },
    signal: AbortSignal.timeout(WAIT_MS),
  });
  if (answer.ok) return answer.json();
  const said = await answer.text();
  if (saysNoSuchVoice(answer.status, said)) return null;
  throw new Error(`ElevenLabs answered ${answer.status}: ${said.slice(0, 200)}`);
}

/** Every voice in the agency's account, in ElevenLabs' order. */
export async function accountVoices(): Promise<Voice[]> {
  const voices: Voice[] = [];
  let token: string | null = null;
  for (let page = 0; page < PAGES; page += 1) {
    const query: Record<string, string> = { page_size: String(PAGE_SIZE) };
    if (token !== null) query["next_page_token"] = token;
    const read = PAGE.parse(await get("/v2/voices", query));
    voices.push(...read.voices.map(asVoice));
    if (!read.has_more || !read.next_page_token) return voices;
    token = read.next_page_token;
  }
  throw new Error(`ElevenLabs listed more than ${PAGES * PAGE_SIZE} voices.`);
}

/** One voice in the agency's account, or null when it holds no voice with this id. */
export async function voiceOf(id: string): Promise<Voice | null> {
  const read = await get(`/v1/voices/${encodeURIComponent(VOICE_ID.parse(id))}`);
  return read === null ? null : asVoice(VOICE.parse(read));
}

/** The longest line read aloud: a few words, so a mistake can't spend many credits. */
export const SPOKEN_LENGTH = 200;

/** A recording ElevenLabs made: its bytes, and their type, such as audio/mpeg. */
export type Recording = { type: string; bytes: ArrayBuffer };

/**
 * The line read aloud in this voice with this model, or null when the account holds no voice with
 * this id. Throws on any other failure.
 */
export async function speech(
  voice: string,
  model: string,
  text: string,
): Promise<Recording | null> {
  if (text.length > SPOKEN_LENGTH) {
    throw new Error(`A line read aloud is at most ${SPOKEN_LENGTH} characters.`);
  }
  const { ELEVENLABS_URL, ELEVENLABS_API_KEY } = elevenLabsEnv();
  const url = new URL(
    `/v1/text-to-speech/${encodeURIComponent(VOICE_ID.parse(voice))}`,
    ELEVENLABS_URL,
  );
  url.searchParams.set("output_format", "mp3_44100_128");
  const answer = await fetch(url, {
    method: "POST",
    headers: {
      "xi-api-key": ELEVENLABS_API_KEY,
      "content-type": "application/json",
      accept: "audio/mpeg",
    },
    body: JSON.stringify({ text, model_id: model }),
    signal: AbortSignal.timeout(WAIT_MS),
  });
  if (answer.status === 404) return null;
  if (!answer.ok) {
    const said = await answer.text();
    throw new Error(`ElevenLabs answered ${answer.status}: ${said.slice(0, 200)}`);
  }
  const type = answer.headers.get("content-type")?.split(";")[0]?.trim() || "audio/mpeg";
  return { type, bytes: await answer.arrayBuffer() };
}

const SUBSCRIPTION = z.object({
  tier: z.string(),
  voice_limit: z.number().int(),
  voice_slots_used: z.number().int().nullish(),
  can_use_instant_voice_cloning: z.boolean(),
});

/** The account's plan, and how many of its voice slots are used. */
export async function voiceSlots(): Promise<Slots> {
  const read = SUBSCRIPTION.parse(await get("/v1/user/subscription"));
  return {
    tier: read.tier,
    limit: read.voice_limit,
    used: read.voice_slots_used ?? null,
    canClone: read.can_use_instant_voice_cloning,
  };
}

/** Why ElevenLabs refused a call, in any of the shapes it answers with. */
const REFUSAL = z.object({
  detail: z.union([
    z.object({ message: z.string() }).transform((detail) => detail.message),
    z.string(),
    z
      .array(z.object({ msg: z.string() }))
      .transform((details) => details.map((detail) => detail.msg).join(" ")),
  ]),
});

/** A voice to clone: its name and description in ElevenLabs, and what it's cloned from. */
export type Cloning = {
  name: string;
  description: string;
  removeNoise: boolean;
  recordings: File[];
};

/** ElevenLabs' answer to a clone: the voice's id, and whether it must verify the voice before use. */
const CLONED = z.object({
  voice_id: VOICE_ID,
  requires_verification: z.boolean().nullish(),
});

/**
 * A voice cloned from recordings, now in the agency's account, or what ElevenLabs said when it
 * refused them. A clone ElevenLabs wants to verify first is in the account, and says it needs
 * verifying: nothing can be read in it until it's verified. Throws on any other failure.
 */
export async function clonedVoice(cloning: Cloning): Promise<Result<Voice>> {
  const { ELEVENLABS_URL, ELEVENLABS_API_KEY } = elevenLabsEnv();
  const form = new FormData();
  form.set("name", cloning.name);
  form.set("description", cloning.description);
  form.set("remove_background_noise", String(cloning.removeNoise));
  for (const recording of cloning.recordings) form.append("files", recording, recording.name);
  const answer = await fetch(new URL("/v1/voices/add", ELEVENLABS_URL), {
    method: "POST",
    headers: { "xi-api-key": ELEVENLABS_API_KEY, accept: "application/json" },
    body: form,
    // Recordings take longer to send and read than a call without them.
    signal: AbortSignal.timeout(CLONE_WAIT_MS),
  });
  if (answer.status === 400 || answer.status === 422) {
    const said = await answer.text();
    const refusal = REFUSAL.safeParse(safeJson(said));
    return failure(refusal.success ? refusal.data.detail : said.slice(0, 200));
  }
  if (!answer.ok) {
    const said = await answer.text();
    throw new Error(`ElevenLabs answered ${answer.status}: ${said.slice(0, 200)}`);
  }
  const made = CLONED.parse(await answer.json());
  const voice = await voiceOf(made.voice_id);
  if (voice === null) throw new Error(`ElevenLabs has no voice ${made.voice_id} it just cloned.`);
  return success({
    ...voice,
    needsVerification: voice.needsVerification || made.requires_verification === true,
  });
}

/** Text as JSON, or null when it isn't any. */
function safeJson(text: string): unknown {
  try {
    return JSON.parse(text);
  } catch {
    return null;
  }
}
