// PROTOTYPE, throwaway. A reel: five steps, one on screen at a time. Every "model" here is a timer and a placeholder;
// nothing calls an API or spends credits. The log says what the real app would have sent.
import { newId, type Client, type Photo } from "./data";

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

export function mentionedIn(prompt: Prompt, c: Client): Mentionable[] {
  const out: Mentionable[] = [];
  for (const p of prompt) {
    if (p.t !== "mention") continue;
    const m = findMention(c, p.kind, p.id);
    if (m && !out.some((x) => x.kind === m.kind && x.id === m.id)) out.push(m);
  }
  return out;
}

// ---- Image models (starting frame) ----
// From Leonardo's model docs (research note reel-models-and-providers.md, 28 Nov). Photos go in as one ordered list:
// no model has a "this is a person / this is an object" field, so the prompt says which photo is which.
// promptLimit null: Leonardo doesn't publish one for that model.
export type ImageModelId = "nano-banana-pro" | "gpt-image" | "flux";
export type ImageModel = { id: ImageModelId; name: string; host: string; refLimit: number; promptLimit: number | null; note: string };
export const IMAGE_MODELS: ImageModel[] = [
  { id: "nano-banana-pro", name: "Nano Banana Pro", host: "Leonardo", refLimit: 6, promptLimit: null, note: "What Smart uses today. Each photo has a strength (low, mid, high)." },
  { id: "gpt-image", name: "GPT Image 2.6", host: "Leonardo", refLimit: 16, promptLimit: 9999, note: "Most photos, sent in order; no per-photo strength." },
  { id: "flux", name: "FLUX.1 Kontext Pro", host: "Leonardo", refLimit: 4, promptLimit: 9999, note: "Fewest photos; each has a strength and an order." },
];
export const imageModel = (id: ImageModelId) => IMAGE_MODELS.find((m) => m.id === id) ?? IMAGE_MODELS[0];

// ---- Video models ----
// Lengths, sizes and prompt limits are Leonardo's docs (28 Nov). Leonardo doesn't publish API prices (its calculator needs
// a login), so `usdPerSec` is the public fal.ai list price at 720p, as a guide to which costs more. Sorted most to least.
// Kling 4.0 takes a starting frame OR up to 10 photos: Leonardo's docs don't say both work together.
export type VideoModelId = "kling-4" | "kling-o3" | "seedance-2" | "seedance-2.5" | "wan-3";
export type VideoModel = { id: VideoModelId; name: string; resolutions: string[]; minSeconds: number; maxSeconds: number; promptLimit: number; usdPerSec: number; audio: boolean; note: string };
export const VIDEO_MODELS: VideoModel[] = [
  { id: "seedance-2.5", name: "Seedance 2.5", resolutions: ["480p", "720p", "1080p"], minSeconds: 4, maxSeconds: 30, promptLimit: 9999, usdPerSec: 0.462, audio: true, note: "Most expensive." },
  { id: "seedance-2", name: "Seedance 2.0", resolutions: ["480p", "720p", "1080p"], minSeconds: 4, maxSeconds: 15, promptLimit: 5000, usdPerSec: 0.302, audio: false, note: "Cheap 480p tests." },
  { id: "kling-4", name: "Kling 4.0", resolutions: ["720p", "1080p"], minSeconds: 3, maxSeconds: 30, promptLimit: 2500, usdPerSec: 0.157, audio: true, note: "Up to 30 s in one clip." },
  { id: "wan-3", name: "Wan 3.0", resolutions: ["480p", "720p", "1080p"], minSeconds: 2, maxSeconds: 30, promptLimit: 5000, usdPerSec: 0.1, audio: true, note: "Cheapest full-length clip." },
  { id: "kling-o3", name: "Kling O3", resolutions: ["720p", "1080p"], minSeconds: 3, maxSeconds: 15, promptLimit: 2500, usdPerSec: 0.084, audio: true, note: "Short clips only." },
];
export const DEFAULT_VIDEO_MODEL: VideoModelId = "kling-4";
export const videoModel = (id: VideoModelId) => VIDEO_MODELS.find((m) => m.id === id) ?? VIDEO_MODELS[0];
// Flying Cow's posted reels run 12–25 s (research, 28 Nov).
export const POSTED_RANGE = "12–25 s";

// ---- Sound: how the reel's voice is made ----
// talking: the video model speaks the script on camera (audio on), then Voice converts that speech to the speaker's
// cloned voice (ElevenLabs Voice Changer), so the lips stay matched. voiceover: silent video, the script read separately.
export type Sound = "talking" | "voiceover";
export const SOUNDS: Record<Sound, { name: string; blurb: string }> = {
  talking: { name: "Talking on camera", blurb: "Someone on screen says the script." },
  voiceover: { name: "Voice-over", blurb: "The script plays over the video." },
};
export const audioModels = () => VIDEO_MODELS.filter((m) => m.audio);

// ---- Reel kind ----
// From 52 of Flying Cow's posted reels (research note reels-template-sample.md, 28 Nov). Only the two kinds Smart makes
// with AI today. The kind decides who is on camera, whose voice it is, the hook style, and the layout in Finish.
export type ReelKind = "presenter" | "mascot";
export type KindSpec = { name: string; blurb: string; hook: string; logo: string | null; badge: string | null; endCard: string; endSeconds: number; evidence: string };
export const REEL_KINDS: Record<ReelKind, KindSpec> = {
  presenter: {
    name: "Presenter",
    blurb: "A person from the Profile explains on camera. A homeowner can open it.",
    hook: "Title box, top, 0–4 s",
    logo: "Top right, from 5 s",
    badge: "Bottom right, from 5 s",
    endCard: "Contact card, still",
    endSeconds: 2,
    evidence: "Flying Cow's November presenter reels: hook title 4 of 4, logo and “Give Us a Call” badge 3 of 4, contact end card 3 of 4.",
  },
  mascot: {
    name: "Mascot",
    blurb: "The brand's cartoon mascot talks to the camera, in its own voice.",
    hook: "Speech bubble from the mascot, 0–2 s",
    logo: null,
    badge: null,
    endCard: "Mascot card, animated",
    endSeconds: 3,
    evidence: "Flying Cow's recent mascot reels: no logo or badge during the reel 3 of 3, animated mascot end card 3 of 3.",
  },
};
export const mascotOf = (c: Client) => c.objects.find((o) => o.mascot) ?? null;

// ---- Steps ----

export type StepKey = "words" | "frame" | "video" | "voice" | "finish";
export const STEPS: { key: StepKey; title: string; short: string }[] = [
  { key: "words", title: "Words", short: "Words" },
  { key: "frame", title: "Starting frame", short: "Frame" },
  { key: "video", title: "Video", short: "Video" },
  { key: "voice", title: "Voice", short: "Voice" },
  { key: "finish", title: "Finish", short: "Finish" },
];
export const STEP_KEYS = STEPS.map((s) => s.key);
export const stepIndex = (k: StepKey) => STEP_KEYS.indexOf(k);

// Things a later step is made from. Each has a fingerprint taken from what was last *accepted* upstream.
export type Dep = "kind" | "sound" | "topic" | "hook" | "script" | "frame" | "video" | "voice";
export const DEP_LABEL: Record<Dep, string> = { kind: "Reel kind", sound: "Sound", topic: "Topic", hook: "Hook text", script: "Script", frame: "Starting frame", video: "Video", voice: "Voice-over" };
export const DEP_FROM: Record<Dep, StepKey> = { kind: "words", sound: "words", topic: "words", hook: "words", script: "words", frame: "frame", video: "video", voice: "voice" };
// What each step is made from. topic → hook, script, caption is inside step 1 (see `wordsStale`).
// Talking on camera: the video speaks the script, and the voice is converted from the video's speech.
// Voice-over: the video is silent, and the voice is read from the script.
export function depsOf(r: Reel, k: StepKey): Dep[] {
  const talking = r.words.sound === "talking";
  switch (k) {
    case "words":
    case "frame":
      return [];
    case "video":
      return talking ? ["frame", "sound", "script"] : ["frame", "sound"];
    case "voice":
      return talking ? ["sound", "video"] : ["sound", "script"];
    case "finish":
      return ["hook", "video", "voice"];
  }
}

// A step's run state. `made`: version of the latest output (0: nothing made). `madeWith`: the step's own values
// it was made from. `madeBasis`: the upstream fingerprints it was made from.
// `accepted`: what "Looks good" or "Save" last took: the values, the output version, and the basis.
export type Accepted = { values: string; made: number; basis: Partial<Record<Dep, string>> };
export type StepRun = { working: boolean; made: number; notes: string[]; madeWith?: string; madeBasis?: Partial<Record<Dep, string>>; accepted: Accepted | null };

export type Words = { kind: ReelKind; sound: Sound; topic: string; hook: string; script: string; caption: string };

export type Reel = {
  id: string;
  clientId: string;
  createdAt: string;
  updatedAt: string;
  steps: Record<StepKey, StepRun>;
  words: Words;
  // The topic the hook, script and caption were last written from (by the writer, or accepted as they are).
  writtenFrom: string | null;
  // The kind of reel they were last written for.
  writtenKind: ReelKind | null;
  // checked: photo ids that will be sent. seen: photo ids already offered once, so new mentions get added and old ones aren't re-added.
  frame: { prompt: Prompt; imageModel: ImageModelId; checked: string[]; seen: string[]; uploads: Photo[] };
  video: { prompt: Prompt; model: VideoModelId; resolution: string; seconds: number };
  voice: { personId: string | null };
  finish: { phoneId: string | null };
};

// ---- Each step's own values, as compared by value ----

export function valuesOf(r: Reel, k: StepKey): string {
  switch (k) {
    case "words":
      return JSON.stringify(r.words);
    case "frame":
      return JSON.stringify([r.frame.prompt, r.frame.imageModel, [...r.frame.checked].sort()]);
    case "video":
      return JSON.stringify([r.video.prompt, r.video.model, r.video.resolution, r.video.seconds]);
    case "voice":
      return JSON.stringify(r.voice);
    case "finish":
      return JSON.stringify(r.finish);
  }
}

// Put a step's values back to an earlier snapshot (Discard).
export function restoreValues(r: Reel, k: StepKey, snapshot: string): Reel {
  const v = JSON.parse(snapshot);
  switch (k) {
    case "words":
      return { ...r, words: v };
    case "frame":
      return { ...r, frame: { ...r.frame, prompt: v[0], imageModel: v[1], checked: v[2] } };
    case "video":
      return { ...r, video: { ...r.video, prompt: v[0], model: v[1], resolution: v[2], seconds: v[3] } };
    case "voice":
      return { ...r, voice: v };
    case "finish":
      return { ...r, finish: v };
  }
}

// The current accepted fingerprint of one upstream thing.
export function fingerprint(r: Reel, d: Dep): string {
  const acc = r.steps[DEP_FROM[d]].accepted;
  if (!acc) return "";
  if (d === "kind" || d === "sound" || d === "topic" || d === "hook" || d === "script") return (JSON.parse(acc.values) as Words)[d];
  return `v${acc.made}`;
}
export const basisNow = (r: Reel, k: StepKey) => Object.fromEntries(depsOf(r, k).map((d) => [d, fingerprint(r, d)])) as Partial<Record<Dep, string>>;

// Which upstream changes happened after this step's latest output was made (Finish: after it was last accepted).
export function staleCauses(r: Reel, k: StepKey, basis = r.steps[k].madeBasis): Dep[] {
  if (!basis) return [];
  return depsOf(r, k).filter((d) => basis[d] !== undefined && basis[d] !== fingerprint(r, d));
}

// Inside step 1: hook, script and caption written from an earlier topic.
export const topicMoved = (r: Reel) => r.writtenFrom !== null && r.writtenFrom.trim() !== r.words.topic.trim();
export const kindMoved = (r: Reel) => r.writtenKind !== null && r.writtenKind !== r.words.kind;
// Words are typed by hand now, so nothing in them is made from anything else.
export const wordsStale = (_r: Reel) => false;

// Values differ from the last accepted ones (or the output was regenerated since).
export function isDirty(r: Reel, k: StepKey) {
  const s = r.steps[k];
  if (!s.accepted) return false;
  return s.accepted.values !== valuesOf(r, k) || s.accepted.made !== s.made;
}

// The latest output was made from the current values.
export const madeFromCurrent = (r: Reel, k: StepKey) => r.steps[k].made > 0 && r.steps[k].madeWith === valuesOf(r, k);

export type View = "locked" | "todo" | "working" | "review" | "done" | "stale";

export const reached = (r: Reel, k: StepKey) => STEP_KEYS.slice(0, stepIndex(k)).every((x) => r.steps[x].accepted);

export function viewOf(r: Reel, k: StepKey): View {
  const s = r.steps[k];
  if (!reached(r, k)) return "locked";
  if (s.working) return "working";
  if (staleCauses(r, k).length > 0 || (k === "words" && wordsStale(r))) return "stale";
  if (s.accepted && !isDirty(r, k)) return "done";
  if (s.made > 0 || s.accepted) return "review";
  return "todo";
}

export const isFinished = (r: Reel) => STEP_KEYS.every((k) => viewOf(r, k) === "done");

// Where the reel is: the first step that isn't done.
export function currentStep(r: Reel): StepKey {
  return STEP_KEYS.find((k) => viewOf(r, k) !== "done") ?? "finish";
}

export const reelTitle = (r: Reel) => r.words.topic.trim() || "Untitled reel";

const run = (): StepRun => ({ working: false, made: 0, notes: [], accepted: null });

// The phone the badge uses unless someone picks another: the tracking line, if the Profile labels one.
export const defaultPhoneId = (c: Client) => (c.business.phones.find((p) => /tracking/i.test(p.label ?? "")) ?? c.business.phones[0])?.id ?? null;

export function newReel(c: Client): Reel {
  const now = new Date().toISOString();
  return {
    id: newId("reel"),
    clientId: c.id,
    createdAt: now,
    updatedAt: now,
    steps: { words: run(), frame: run(), video: run(), voice: run(), finish: run() },
    words: { kind: "presenter", sound: "talking", topic: "", hook: "", script: "", caption: "" },
    writtenFrom: null,
    writtenKind: null,
    frame: { prompt: [], imageModel: "nano-banana-pro", checked: [], seen: [], uploads: [] },
    video: { prompt: [], model: DEFAULT_VIDEO_MODEL, resolution: "720p", seconds: 15 },
    voice: { personId: c.people.find((p) => p.voiceId)?.id ?? null },
    finish: { phoneId: defaultPhoneId(c) },
  };
}

// ---- Reference photos for the starting frame ----

export type RefPhoto = { photo: Photo; owner: string };

// Every photo the prompt can send, grouped by who it belongs to, then any uploaded for this reel only.
export function availablePhotos(r: Reel, c: Client): RefPhoto[] {
  return [...mentionedIn(r.frame.prompt, c).flatMap((m) => m.photos.map((photo) => ({ photo, owner: m.name }))), ...r.frame.uploads.map((photo) => ({ photo, owner: "Uploaded for this reel" }))];
}

// After the prompt changes: photos of newly mentioned people and objects are ticked while there's room,
// taken in turns so everyone new gets one before anyone gets a second. Photos no longer mentioned drop out.
export function syncChecked(r: Reel, c: Client): Reel {
  const limit = imageModel(r.frame.imageModel).refLimit;
  const owners = mentionedIn(r.frame.prompt, c);
  const availIds = new Set(availablePhotos(r, c).map((p) => p.photo.id));
  const checked = r.frame.checked.filter((id) => availIds.has(id));
  const seen = new Set(r.frame.seen);
  const fresh: string[] = [];
  const most = Math.max(0, ...owners.map((o) => o.photos.length));
  for (let i = 0; i < most; i++) for (const o of owners) if (o.photos[i] && !seen.has(o.photos[i].id)) fresh.push(o.photos[i].id);
  for (const id of fresh) if (checked.length < limit) checked.push(id);
  return { ...r, frame: { ...r.frame, checked, seen: [...new Set([...r.frame.seen, ...fresh])] } };
}

// ---- Mock writer ----

export function mockWords(c: Client, topic: string, version: number, note?: string, kind: ReelKind = "presenter"): Omit<Words, "topic" | "kind" | "sound"> {
  const biz = c.business.nameInContent[0]?.value || c.name;
  const t = topic.trim().replace(/[.?!]$/, "");
  const hooks = [`Does your roof have this?`, `${t}?`, `Most roofs fail right here.`];
  const openers = [
    `Here's something most homeowners never notice: ${t.toLowerCase()}.`,
    `Quick one. ${t}. Ten seconds, and you'll know more than most.`,
    `If you've ever wondered about ${t.toLowerCase()}, this is for you.`,
  ];
  const short = note && /short|tight|cut/i.test(note);
  const body = short ? "We check it on every job, free." : "It's easy to miss, and it's why a lot of roofs leak early. We check it on every job, free.";
  const city = c.business.cities[0]?.value ?? "local";
  if (kind === "mascot") {
    const mascot = mascotOf(c)?.name.split(" ")[0] ?? "Your mascot";
    return {
      hook: [`Can you spot this from the ground?`, `${t}?`, `Psst. Look up there.`][version % 3],
      script: `Hi, I'm ${mascot}! ${openers[version % openers.length]} ${short ? "Don't wait." : "Please don't wait on this one."} Call ${biz}, okay? They'll check it for free.`,
      caption: `${t}. ${mascot} says don't wait. Free inspection from ${biz} in ${city}. #${biz.replace(/\s+/g, "")} #RoofRepair #${city.replace(/\s+/g, "")}Roofing`,
    };
  }
  return {
    hook: hooks[version % hooks.length],
    script: `${openers[version % openers.length]} ${body} Call ${biz}. Let us inspect yours.`,
    caption: `${t}. Free inspection from ${biz} in ${city}. Comment ROOF and we'll DM you. #${biz.replace(/\s+/g, "")} #RoofRepair #${city.replace(/\s+/g, "")}Roofing #homeowner`,
  };
}

// About 2.6 words a second for a voice-over.
export const readSeconds = (text: string) => Math.max(1, Math.round(text.trim().split(/\s+/).filter(Boolean).length / 2.6));

// ---- Seed: one reel part-way through, and one finished ----

const ago = (minutes: number) => new Date(Date.now() - minutes * 60_000).toISOString();
const t = (text: string): Part => ({ t: "text", text });
const m = (kind: MentionKind, id: string, name: string): Part => ({ t: "mention", kind, id, name });

// Mark a step as made and accepted from the reel as it stands, with matching bases: a seed that reads as done.
function acceptAll(r: Reel, keys: StepKey[], versions: Partial<Record<StepKey, number>>, notes: Partial<Record<StepKey, string[]>> = {}): Reel {
  let x = r;
  for (const k of keys) {
    const made = versions[k] ?? 1;
    const basis = basisNow(x, k);
    x = { ...x, steps: { ...x.steps, [k]: { working: false, made, notes: notes[k] ?? [], madeWith: valuesOf(x, k), madeBasis: basis, accepted: { values: valuesOf(x, k), made, basis } } } };
  }
  return x;
}

export function seedReels(clients: Client[]): Reel[] {
  const c = clients.find((x) => x.id === "riverside-roofing");
  if (!c) return [];
  const topic = "What a roof cricket does";
  const base: Reel = {
    ...newReel(c),
    id: "reel-cricket",
    createdAt: ago(60 * 3),
    updatedAt: ago(12),
    words: { kind: "presenter", sound: "talking", topic, ...mockWords(c, topic, 1) },
    writtenFrom: topic,
    writtenKind: "presenter",
    frame: {
      prompt: [t("Close-up on a sunny roof: "), m("person", "p-dale", "Dale Whitaker"), t(" kneels next to the "), m("object", "o-cricket", "Roof cricket"), t(" behind the chimney and points at it, smiling at the camera. Vertical, natural light.")],
      imageModel: "nano-banana-pro",
      checked: [],
      seen: [],
      uploads: [],
    },
    video: {
      prompt: [t("Slow push in on "), m("person", "p-dale", "Dale Whitaker"), t(" as he taps the "), m("object", "o-cricket", "Roof cricket"), t(" twice, then looks up at the camera.")],
      model: DEFAULT_VIDEO_MODEL,
      resolution: "720p",
      seconds: 15,
    },
  };
  let partWay = acceptAll(syncChecked(base, c), ["words"], { words: 2 }, { words: ["Less salesy at the start"] });
  // The frame is made (v2) and waiting for a look.
  partWay = { ...partWay, steps: { ...partWay.steps, frame: { working: false, made: 2, notes: ["Make it golden hour, low sun from the left"], madeWith: valuesOf(partWay, "frame"), madeBasis: {}, accepted: null } } };

  const topic2 = "Three signs of hail damage";
  const base2: Reel = {
    ...newReel(c),
    id: "reel-hail",
    createdAt: ago(60 * 24 * 2),
    updatedAt: ago(60 * 26),
    words: { kind: "presenter", sound: "voiceover", topic: topic2, ...mockWords(c, topic2, 0) },
    writtenFrom: topic2,
    writtenKind: "presenter",
    frame: { prompt: [m("person", "p-dale", "Dale Whitaker"), t(" on a ladder holding a dented shingle up to the camera, the "), m("object", "o-truck", "Company truck"), t(" parked below.")], imageModel: "nano-banana-pro", checked: [], seen: [], uploads: [] },
    video: { prompt: [t("Handheld, "), m("person", "p-dale", "Dale Whitaker"), t(" turns the shingle so the dents catch the light.")], model: "kling-4", resolution: "1080p", seconds: 18 },
    voice: { personId: "p-dale" },
  };
  const done = acceptAll(syncChecked(base2, c), STEP_KEYS, { words: 1, frame: 1, video: 3, voice: 1, finish: 1 }, { video: ["Less camera shake", "Slower"] });
  return [partWay, done];
}
