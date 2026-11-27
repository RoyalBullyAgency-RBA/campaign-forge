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
// Limits are placeholders until the image-model research lands: every number here shows a "TBD: research" tag.
export type ImageModelId = "nano-banana-pro" | "gpt-image" | "flux";
export type ImageModel = { id: ImageModelId; name: string; host: string; refLimit: number; promptLimit: number; note: string };
export const IMAGE_MODELS: ImageModel[] = [
  { id: "nano-banana-pro", name: "Nano Banana Pro", host: "Leonardo", refLimit: 6, promptLimit: 1500, note: "What Smart uses today. Good at keeping a person's face from their photos." },
  { id: "gpt-image", name: "GPT Image", host: "Leonardo", refLimit: 10, promptLimit: 4000, note: "Follows long prompts closely; faces drift more." },
  { id: "flux", name: "Flux", host: "Leonardo", refLimit: 4, promptLimit: 1000, note: "Most photographic look; fewest reference photos." },
];
export const imageModel = (id: ImageModelId) => IMAGE_MODELS.find((m) => m.id === id) ?? IMAGE_MODELS[0];

// ---- Video models ----
// From reelData's earlier list and the Leonardo research note (28 Nov). Lengths and sizes for Kling 4.0, Kling O3,
// Seedance 2.5 and Wan 3.0 are from Leonardo's docs; prices are placeholders, relative only.
export type VideoModelId = "kling-4" | "kling-3" | "kling-o3" | "seedance-2" | "seedance-2.5" | "wan-3";
export type VideoModel = { id: VideoModelId; name: string; resolutions: string[]; minSeconds: number; maxSeconds: number; price: number; note: string };
export const VIDEO_MODELS: VideoModel[] = [
  { id: "kling-4", name: "Kling 4.0", resolutions: ["720p", "1080p"], minSeconds: 3, maxSeconds: 30, price: 5, note: "What Smart uses today. Best people and hands." },
  { id: "kling-o3", name: "Kling O3", resolutions: ["720p", "1080p"], minSeconds: 3, maxSeconds: 15, price: 4, note: "Strong motion; can also edit an existing clip." },
  { id: "seedance-2.5", name: "Seedance 2.5", resolutions: ["480p", "720p", "1080p"], minSeconds: 4, maxSeconds: 30, price: 3, note: "Takes audio references; might lip-sync to the voice. Untested." },
  { id: "kling-3", name: "Kling 3.0", resolutions: ["720p", "1080p"], minSeconds: 3, maxSeconds: 15, price: 3, note: "Older Kling; fine for B-roll without people." },
  { id: "wan-3", name: "Wan 3.0", resolutions: ["720p", "1080p"], minSeconds: 2, maxSeconds: 30, price: 2, note: "Cheaper; takes audio references. Untested." },
  { id: "seedance-2", name: "Seedance 2.0", resolutions: ["480p", "720p", "1080p"], minSeconds: 3, maxSeconds: 15, price: 1, note: "Cheapest; 480p is a quick way to test a motion prompt." },
];
export const DEFAULT_VIDEO_MODEL: VideoModelId = "kling-4";
export const videoModel = (id: VideoModelId) => VIDEO_MODELS.find((m) => m.id === id) ?? VIDEO_MODELS[0];
// Flying Cow's posted reels run 12–25 s (research, 28 Nov).
export const POSTED_RANGE = "12–25 s";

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
export type Dep = "topic" | "hook" | "script" | "frame" | "video" | "voice";
export const DEP_LABEL: Record<Dep, string> = { topic: "Topic", hook: "Hook text", script: "Script", frame: "Starting frame", video: "Video", voice: "Voice-over" };
export const DEP_FROM: Record<Dep, StepKey> = { topic: "words", hook: "words", script: "words", frame: "frame", video: "video", voice: "voice" };
// What each step is made from. topic → hook, script, caption is inside step 1 (see `wordsStale`).
export const DEPS: Record<StepKey, Dep[]> = { words: [], frame: [], video: ["frame"], voice: ["script"], finish: ["hook", "video", "voice"] };

// A step's run state. `made`: version of the latest output (0: nothing made). `madeWith`: the step's own values
// it was made from. `madeBasis`: the upstream fingerprints it was made from.
// `accepted`: what "Looks good" or "Save" last took: the values, the output version, and the basis.
export type Accepted = { values: string; made: number; basis: Partial<Record<Dep, string>> };
export type StepRun = { working: boolean; made: number; notes: string[]; madeWith?: string; madeBasis?: Partial<Record<Dep, string>>; accepted: Accepted | null };

export type Words = { topic: string; hook: string; script: string; caption: string };

export type Reel = {
  id: string;
  clientId: string;
  createdAt: string;
  updatedAt: string;
  steps: Record<StepKey, StepRun>;
  words: Words;
  // The topic the hook, script and caption were last written from (by the writer, or accepted as they are).
  writtenFrom: string | null;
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
  if (d === "topic" || d === "hook" || d === "script") return (JSON.parse(acc.values) as Words)[d];
  return `v${acc.made}`;
}
export const basisNow = (r: Reel, k: StepKey) => Object.fromEntries(DEPS[k].map((d) => [d, fingerprint(r, d)])) as Partial<Record<Dep, string>>;

// Which upstream changes happened after this step's latest output was made (Finish: after it was last accepted).
export function staleCauses(r: Reel, k: StepKey, basis = r.steps[k].madeBasis): Dep[] {
  if (!basis) return [];
  return DEPS[k].filter((d) => basis[d] !== undefined && basis[d] !== fingerprint(r, d));
}

// Inside step 1: hook, script and caption written from an earlier topic.
export const wordsStale = (r: Reel) => r.writtenFrom !== null && r.writtenFrom.trim() !== r.words.topic.trim() && !!(r.words.script || r.words.caption || r.words.hook);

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
    words: { topic: "", hook: "", script: "", caption: "" },
    writtenFrom: null,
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

export function mockWords(c: Client, topic: string, version: number, note?: string): Omit<Words, "topic"> {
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
    words: { topic, ...mockWords(c, topic, 1) },
    writtenFrom: topic,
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
    words: { topic: topic2, ...mockWords(c, topic2, 0) },
    writtenFrom: topic2,
    frame: { prompt: [m("person", "p-dale", "Dale Whitaker"), t(" on a ladder holding a dented shingle up to the camera, the "), m("object", "o-truck", "Company truck"), t(" parked below.")], imageModel: "nano-banana-pro", checked: [], seen: [], uploads: [] },
    video: { prompt: [t("Handheld, "), m("person", "p-dale", "Dale Whitaker"), t(" turns the shingle so the dents catch the light.")], model: "kling-4", resolution: "1080p", seconds: 18 },
    voice: { personId: "p-dale" },
  };
  const done = acceptAll(syncChecked(base2, c), STEP_KEYS, { words: 1, frame: 1, video: 3, voice: 1, finish: 1 }, { video: ["Less camera shake", "Slower"] });
  return [partWay, done];
}
