// The only code that talks to ElevenLabs. It holds the API key, so it runs on the server only.
import { z } from "zod";

import type { CloneResult, Plan, Voice, VoiceKind } from "@/domain/voices";

import { serverEnv } from "./env";

const voiceSchema = z.object({
  voice_id: z.string(),
  name: z.string(),
  category: z.string(),
  labels: z.record(z.string(), z.string()).nullish(),
  description: z.string().nullish(),
  preview_url: z.string().nullish(),
  voice_verification: z
    .object({ requires_verification: z.boolean(), is_verified: z.boolean() })
    .nullish(),
});

const voicesPage = z.object({
  voices: z.array(voiceSchema),
  has_more: z.boolean(),
  next_page_token: z.string().nullish(),
});

const subscription = z.object({
  tier: z.string(),
  voice_slots_used: z.number(),
  voice_limit: z.number(),
  can_use_instant_voice_cloning: z.boolean(),
});

const added = z.object({ voice_id: z.string(), requires_verification: z.boolean() });

const errorBody = z.object({
  detail: z.union([z.object({ status: z.string().optional(), message: z.string() }), z.string()]),
});

/** ElevenLabs' category, in the app's words. Anything shared from the Voice Library is "library". */
function kindOf(category: string): VoiceKind {
  switch (category) {
    case "cloned":
      return "cloned";
    case "premade":
      return "default";
    case "generated":
      return "designed";
    default:
      return "library";
  }
}

const capitalize = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

export function toVoice(v: z.infer<typeof voiceSchema>): Voice {
  const labels = v.labels ?? {};
  const traits = [labels["accent"], labels["gender"], labels["age"]].filter(Boolean).join(", ");
  return {
    id: v.voice_id,
    name: v.name,
    kind: kindOf(v.category),
    traits: capitalize(traits),
    description: v.description ?? null,
    previewUrl: v.preview_url ?? null,
    needsVerification:
      (v.voice_verification?.requires_verification ?? false) &&
      !(v.voice_verification?.is_verified ?? false),
  };
}

async function call(path: string, init: RequestInit = {}): Promise<Response> {
  const env = serverEnv();
  const res = await fetch(new URL(path, env.ELEVENLABS_BASE_URL), {
    ...init,
    headers: { "xi-api-key": env.ELEVENLABS_API_KEY, ...init.headers },
  });
  if (!res.ok) throw new ElevenLabsError(res.status, await res.text());
  return res;
}

export class ElevenLabsError extends Error {
  readonly reason: string;
  readonly code: string | undefined;
  constructor(
    readonly status: number,
    body: string,
  ) {
    const parsed = errorBody.safeParse(safeJson(body));
    const detail = parsed.success ? parsed.data.detail : undefined;
    const reason =
      typeof detail === "string" ? detail : (detail?.message ?? `ElevenLabs answered ${status}`);
    super(reason);
    this.reason = reason;
    this.code = typeof detail === "object" ? detail.status : undefined;
  }
}

function safeJson(text: string): unknown {
  try {
    return JSON.parse(text);
  } catch {
    return null;
  }
}

export async function listVoices(): Promise<Voice[]> {
  const voices: Voice[] = [];
  let token: string | null = null;
  do {
    const query = new URLSearchParams({ page_size: "100" });
    if (token) query.set("next_page_token", token);
    const page = voicesPage.parse(await (await call(`/v2/voices?${query.toString()}`)).json());
    voices.push(...page.voices.map(toVoice));
    token = page.has_more ? (page.next_page_token ?? null) : null;
  } while (token);
  return voices;
}

export async function getPlan(): Promise<Plan> {
  const s = subscription.parse(await (await call("/v1/user/subscription")).json());
  return {
    tier: capitalize(s.tier),
    slotsUsed: s.voice_slots_used,
    slotLimit: s.voice_limit,
    canClone: s.can_use_instant_voice_cloning,
  };
}

/** Instant voice cloning. The recordings go to ElevenLabs; nothing here keeps them. */
export async function cloneVoice(
  name: string,
  files: File[],
  removeBackgroundNoise: boolean,
): Promise<CloneResult> {
  const form = new FormData();
  form.set("name", name);
  form.set("remove_background_noise", String(removeBackgroundNoise));
  for (const f of files) form.append("files", f, f.name);
  try {
    const res = added.parse(
      await (await call("/v1/voices/add", { method: "POST", body: form })).json(),
    );
    return res.requires_verification
      ? { kind: "needs_verification", voiceId: res.voice_id }
      : { kind: "cloned", voiceId: res.voice_id };
  } catch (error) {
    // ElevenLabs refuses some recordings, such as one too close to a protected library voice.
    if (error instanceof ElevenLabsError && error.status >= 400 && error.status < 500) {
      return { kind: "refused", reason: error.reason };
    }
    throw error;
  }
}

const escapeXml = (s: string) => s.replace(/[<>&"']/g, (c) => `&#${c.charCodeAt(0)};`);

/**
 * A short clip of `text` in `voiceId`, as MP3 bytes. With `ipa`, the name inside the line is
 * said from its phonetic spelling. Uses a few ElevenLabs credits.
 */
export async function speak(
  voiceId: string,
  line: { text: string; name: string; ipa: string | null },
): Promise<ArrayBuffer> {
  const ipa = line.ipa?.trim().replace(/^\/|\/$/g, "");
  const text =
    ipa && line.text.includes(line.name)
      ? line.text
          .split(line.name)
          .map(escapeXml)
          .join(`<phoneme alphabet="ipa" ph="${escapeXml(ipa)}">${escapeXml(line.name)}</phoneme>`)
      : line.text;
  const res = await call(
    `/v1/text-to-speech/${encodeURIComponent(voiceId)}?output_format=mp3_44100_64`,
    {
      method: "POST",
      headers: { "content-type": "application/json", accept: "audio/mpeg" },
      // eleven_flash_v2 reads IPA phoneme tags; it's also the cheapest model.
      body: JSON.stringify({ text, model_id: "eleven_flash_v2" }),
    },
  );
  return res.arrayBuffer();
}
