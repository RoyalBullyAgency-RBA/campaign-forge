// PROTOTYPE, throwaway. A reel: seven steps, each kept or steered before the next one opens.
// Every "model" here is a timer. The log says what the real app would have sent.
import { newId, type Client } from "./data";

// ---- Prompts with mentions ----
// A prompt is a list of parts, never a string. A mention stores only what it points at; its label is looked up
// each time it's shown, so renaming a person relabels it, and deleting one leaves it marked missing.
// `name` is the label it had when last seen, shown only once the person or object is gone.
export type MentionKind = "person" | "object";
export type Part = { t: "text"; text: string } | { t: "mention"; kind: MentionKind; id: string; name: string };
export type Prompt = Part[];

export type Mentionable = { kind: MentionKind; id: string; name: string; photos: { id: string; name: string; previewUrl?: string }[] };

export function mentionables(c: Client): Mentionable[] {
  return [
    ...c.people.map((p) => ({ kind: "person" as const, id: p.id, name: p.name, photos: p.photos })),
    ...c.objects.map((o) => ({ kind: "object" as const, id: o.id, name: o.name, photos: o.photos })),
  ];
}

export const findMention = (c: Client, kind: MentionKind, id: string) => mentionables(c).find((m) => m.kind === kind && m.id === id);

// What the model gets: the prose, with each mention replaced by the current name.
// An object reads as "the roof cricket"; a person by name.
export function proseOf(prompt: Prompt, c: Client) {
  return prompt
    .map((p) => {
      if (p.t === "text") return p.text;
      const m = findMention(c, p.kind, p.id);
      if (!m) return `[missing: ${p.name}]`;
      return p.kind === "object" ? m.name.toLowerCase() : m.name;
    })
    .join("")
    .replace(/\s+/g, " ")
    .trim();
}

export const missingIn = (prompt: Prompt, c: Client) => prompt.filter((p): p is Extract<Part, { t: "mention" }> => p.t === "mention" && !findMention(c, p.kind, p.id));

// The distinct people and objects a prompt mentions, in the order they first appear.
export function mentionedIn(prompt: Prompt, c: Client): Mentionable[] {
  const out: Mentionable[] = [];
  for (const p of prompt) {
    if (p.t !== "mention") continue;
    const m = findMention(c, p.kind, p.id);
    if (m && !out.some((x) => x.kind === m.kind && x.id === m.id)) out.push(m);
  }
  return out;
}

// ---- Models ----

export const IMAGE_MODEL = { name: "Nano Banana Pro", host: "Leonardo", refLimit: 6 };

export type VideoModelId = "kling-4" | "kling-3" | "kling-o3" | "seedance-2";
export type VideoModel = { id: VideoModelId; name: string; resolutions: string[]; maxSeconds: number; note: string };
export const VIDEO_MODELS: VideoModel[] = [
  { id: "kling-4", name: "Kling 4.0", resolutions: ["720p", "1080p"], maxSeconds: 30, note: "What Smart uses today. Up to 30 s. It also takes up to 10 reference photos, but Leonardo's docs don't say they combine with a starting frame, so photos stay in step 3 until that's tested." },
  { id: "kling-3", name: "Kling 3.0", resolutions: ["720p", "1080p"], maxSeconds: 15, note: "Starting frame only. Kling can't combine reference images with a starting frame." },
  { id: "kling-o3", name: "Kling O3", resolutions: ["720p", "1080p"], maxSeconds: 15, note: "Starting frame only. Kling can't combine reference images with a starting frame." },
  { id: "seedance-2", name: "Seedance 2.0", resolutions: ["480p", "720p", "1080p"], maxSeconds: 15, note: "Goes down to 480p, so it's the cheap way to test a motion prompt." },
];
export const videoModel = (id: VideoModelId) => VIDEO_MODELS.find((m) => m.id === id) ?? VIDEO_MODELS[0];
export const MIN_SECONDS = 3;
// Flying Cow's posted reels run 12–25 s (research, 28 Nov).
export const POSTED_RANGE = "12–25 s";

// ---- Steps ----

export type StepKey = "topic" | "script" | "frame" | "video" | "voice" | "overlay";
export const STEPS: { key: StepKey | "finished"; title: string }[] = [
  { key: "topic", title: "Topic" },
  { key: "script", title: "Script and caption" },
  { key: "frame", title: "Starting frame" },
  { key: "video", title: "Video" },
  { key: "voice", title: "Voice" },
  { key: "overlay", title: "Hook, logo, phone and end card" },
  { key: "finished", title: "Finished" },
];

// draft: nothing made yet. working: a model is on it. review: made, waiting to be kept or steered. kept: done.
// stale: made from an earlier version of a step before it, which someone reopened.
export type StepState = { status: "draft" | "working" | "review" | "kept"; version: number; stale?: boolean; notes: string[] };

export type Reel = {
  id: string;
  clientId: string;
  createdAt: string;
  updatedAt: string;
  steps: Record<StepKey, StepState>;
  topic: string;
  script: string;
  caption: string;
  // omitted: photos someone took out of the reference slots. `sent` is what the last run actually sent.
  frame: { prompt: Prompt; omitted: string[]; sent?: { prose: string; photos: string[] } };
  video: { prompt: Prompt; model: VideoModelId; resolution: string; seconds: number; sent?: { prose: string; key: string } };
  voice: { personId: string | null };
  // `applied`: the settings the last render used, to tell when they've changed since.
  // hookText: the title on screen for the first 3 s. Empty means the topic.
  overlay: { hookText: string; logoId: string | null; phoneId: string | null; endCard: boolean; endCardText: string; applied?: string };
};

export const STEP_KEYS: StepKey[] = ["topic", "script", "frame", "video", "voice", "overlay"];

// A step is waiting while any step before it isn't kept.
export function isWaiting(r: Reel, key: StepKey | "finished") {
  const i = key === "finished" ? STEP_KEYS.length : STEP_KEYS.indexOf(key);
  return STEP_KEYS.slice(0, i).some((k) => r.steps[k].status !== "kept");
}

export const isFinished = (r: Reel) => STEP_KEYS.every((k) => r.steps[k].status === "kept");

// The first step that isn't kept: where the reel is.
export function currentStep(r: Reel): number {
  const i = STEP_KEYS.findIndex((k) => r.steps[k].status !== "kept");
  return i === -1 ? STEP_KEYS.length : i;
}

export const reelTitle = (r: Reel) => r.topic.trim() || "Untitled reel";

const fresh = (): StepState => ({ status: "draft", version: 0, notes: [] });

export function newReel(c: Client): Reel {
  const now = new Date().toISOString();
  return {
    id: newId("reel"),
    clientId: c.id,
    createdAt: now,
    updatedAt: now,
    steps: { topic: fresh(), script: fresh(), frame: fresh(), video: fresh(), voice: fresh(), overlay: fresh() },
    topic: "",
    script: "",
    caption: "",
    frame: { prompt: [], omitted: [] },
    video: { prompt: [], model: "seedance-2", resolution: "480p", seconds: 15 },
    voice: { personId: c.people.find((p) => p.voiceId)?.id ?? null },
    overlay: { hookText: "", logoId: c.brand.logos[0]?.id ?? null, phoneId: c.business.phones[0]?.id ?? null, endCard: true, endCardText: c.business.offers[0]?.value ?? c.brand.tagline[0]?.value ?? "" },
  };
}

// The image model's reference slots: each mentioned person's or object's photos, taken in turns so everyone mentioned
// gets a slot before anyone gets a second, minus the ones left out, up to the model's limit.
export type Slot = { photo: Mentionable["photos"][number]; owner: Mentionable; state: "sent" | "left out" | "no room" };
export function referenceSlots(prompt: Prompt, c: Client, omitted: string[], limit = IMAGE_MODEL.refLimit): Slot[] {
  const owners = mentionedIn(prompt, c);
  const ranked: { photo: Mentionable["photos"][number]; owner: Mentionable }[] = [];
  const most = Math.max(0, ...owners.map((o) => o.photos.length));
  for (let i = 0; i < most; i++) for (const o of owners) if (o.photos[i]) ranked.push({ photo: o.photos[i], owner: o });
  let used = 0;
  const slots = ranked.map((x): Slot => {
    if (omitted.includes(x.photo.id)) return { ...x, state: "left out" };
    if (used >= limit) return { ...x, state: "no room" };
    used++;
    return { ...x, state: "sent" };
  });
  // Show them grouped by who they belong to.
  return owners.flatMap((o) => slots.filter((s) => s.owner === o));
}

// ---- Mock script writer ----

export function mockScript(c: Client, topic: string, version: number, note?: string) {
  const biz = c.business.nameInContent[0]?.value || c.name;
  const phone = c.business.phones[0]?.value ?? "";
  const t = topic.trim().replace(/[.?!]$/, "");
  const openers = [
    `Here's something most homeowners never notice: ${t.toLowerCase()}.`,
    `Quick one. ${t}. Ten seconds, and you'll know more than most.`,
    `If you've ever wondered about ${t.toLowerCase()}, this is for you.`,
  ];
  const opener = openers[version % openers.length];
  const short = note && /short|tight|cut/i.test(note);
  const body = short ? "We check it on every job, free." : "It's easy to miss, and it's why a lot of roofs leak early. We check it on every job, free.";
  return {
    script: `${opener} ${body} Call ${biz}${phone ? ` at ${phone}` : ""}.`,
    caption: `${t}. Free inspection from ${biz}${phone ? `, ${phone}` : ""}. #roofing #homeowner #${(c.business.cities[0]?.value ?? "local").toLowerCase().replace(/\s+/g, "")}`,
  };
}

// About 2.6 words a second for a voice-over.
export const readSeconds = (text: string) => Math.max(1, Math.round(text.trim().split(/\s+/).filter(Boolean).length / 2.6));

// ---- Seed: one reel part-way through, and one finished ----

const ago = (minutes: number) => new Date(Date.now() - minutes * 60_000).toISOString();
const t = (text: string): Part => ({ t: "text", text });
const m = (kind: MentionKind, id: string, name: string): Part => ({ t: "mention", kind, id, name });

export function seedReels(clients: Client[]): Reel[] {
  const c = clients.find((x) => x.id === "riverside-roofing");
  if (!c) return [];
  const topic = "What a roof cricket does";
  const s = mockScript(c, topic, 1);
  const partWay: Reel = {
    ...newReel(c),
    id: "reel-cricket",
    createdAt: ago(60 * 3),
    updatedAt: ago(12),
    topic,
    script: s.script,
    caption: s.caption,
    steps: {
      topic: { status: "kept", version: 1, notes: [] },
      script: { status: "kept", version: 2, notes: ["Less salesy at the start"] },
      frame: { status: "review", version: 2, notes: ["Make it golden hour, low sun from the left"] },
      video: { status: "draft", version: 0, notes: [] },
      voice: { status: "draft", version: 0, notes: [] },
      overlay: { status: "draft", version: 0, notes: [] },
    },
    frame: {
      prompt: [t("Close-up on a sunny roof: "), m("person", "p-dale", "Dale Whitaker"), t(" kneels next to the "), m("object", "o-cricket", "Roof cricket"), t(" behind the chimney and points at it, smiling at the camera. Vertical, natural light.")],
      omitted: [],
    },
    video: {
      prompt: [t("Slow push in on "), m("person", "p-dale", "Dale Whitaker"), t(" as he taps the "), m("object", "o-cricket", "Roof cricket"), t(" twice, then looks up at the camera.")],
      model: "seedance-2",
      resolution: "480p",
      seconds: 15,
    },
  };
  const topic2 = "Three signs of hail damage";
  const s2 = mockScript(c, topic2, 0);
  const done: Reel = {
    ...newReel(c),
    id: "reel-hail",
    createdAt: ago(60 * 24 * 2),
    updatedAt: ago(60 * 26),
    topic: topic2,
    script: s2.script,
    caption: s2.caption,
    steps: {
      topic: { status: "kept", version: 1, notes: [] },
      script: { status: "kept", version: 1, notes: [] },
      frame: { status: "kept", version: 1, notes: [] },
      video: { status: "kept", version: 3, notes: ["Less camera shake", "Slower"] },
      voice: { status: "kept", version: 1, notes: [] },
      overlay: { status: "kept", version: 1, notes: [] },
    },
    frame: { prompt: [m("person", "p-dale", "Dale Whitaker"), t(" on a ladder holding a dented shingle up to the camera, the "), m("object", "o-truck", "Company truck"), t(" parked below.")], omitted: [] },
    video: { prompt: [t("Handheld, "), m("person", "p-dale", "Dale Whitaker"), t(" turns the shingle so the dents catch the light.")], model: "kling-4", resolution: "1080p", seconds: 18 },
    voice: { personId: "p-dale" },
  };
  return [partWay, done];
}
