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
// Every video model on Leonardo's API that makes sound, from GET /api/rest/v2/models on 3 Dec 2026 (21 of them).
// Only models with sound are offered, so a clip can never come back silent. Lengths and 9:16 sizes are the API's own
// limits; `sizesListed: false` means the model takes any width and height, so 720p and 1080p are offered.
// Leonardo publishes no per-second price for most of them; the real cost comes back with each generation.
export type VideoModelId = string;
export type VideoModel = { id: VideoModelId; name: string; minSeconds: number; maxSeconds: number; resolutions: string[]; sizesListed: boolean; refLimit: number; endFrame: boolean };
export const VIDEO_MODELS: VideoModel[] = [
  { id: "808b0a41", name: "Veo 3.1", minSeconds: 4, maxSeconds: 8, resolutions: ["720p", "1080p", "4K"], sizesListed: true, refLimit: 3, endFrame: true },
  { id: "13693a6c", name: "Veo 3.1 Fast", minSeconds: 4, maxSeconds: 8, resolutions: ["720p", "1080p", "4K"], sizesListed: true, refLimit: 0, endFrame: true },
  { id: "b95f40a4", name: "Veo 3.1 Lite", minSeconds: 4, maxSeconds: 8, resolutions: ["720p", "1080p"], sizesListed: true, refLimit: 0, endFrame: true },
  { id: "de8e0850", name: "Kling 2.6", minSeconds: 5, maxSeconds: 10, resolutions: ["1080p"], sizesListed: true, refLimit: 0, endFrame: false },
  { id: "6c904469", name: "Kling Video 3.0", minSeconds: 3, maxSeconds: 15, resolutions: ["720p", "1080p", "4K"], sizesListed: true, refLimit: 0, endFrame: true },
  { id: "b49a5ad1", name: "Kling 3.0 Turbo", minSeconds: 3, maxSeconds: 15, resolutions: ["720p", "1080p"], sizesListed: true, refLimit: 0, endFrame: false },
  { id: "0d5109cf", name: "Kling Video O3 Omni", minSeconds: 3, maxSeconds: 15, resolutions: ["720p", "1080p"], sizesListed: false, refLimit: 7, endFrame: true },
  { id: "4ca0a8dc", name: "Kling 4.0", minSeconds: 3, maxSeconds: 30, resolutions: ["720p", "1080p"], sizesListed: true, refLimit: 10, endFrame: true },
  { id: "d30c33b2", name: "Seedance 2.0", minSeconds: 4, maxSeconds: 15, resolutions: ["720p", "1080p"], sizesListed: false, refLimit: 4, endFrame: true },
  { id: "696cdf87", name: "Seedance 2.0 Fast", minSeconds: 4, maxSeconds: 15, resolutions: ["720p", "1080p"], sizesListed: false, refLimit: 4, endFrame: true },
  { id: "43dc2a43", name: "Seedance 2.0 Mini", minSeconds: 4, maxSeconds: 15, resolutions: ["720p", "1080p"], sizesListed: false, refLimit: 4, endFrame: true },
  { id: "3d498933", name: "Seedance 2.5", minSeconds: 4, maxSeconds: 30, resolutions: ["720p", "1080p"], sizesListed: false, refLimit: 30, endFrame: true },
  { id: "c8c345c5", name: "Seedance 2.5 Flash", minSeconds: 4, maxSeconds: 30, resolutions: ["720p", "1080p"], sizesListed: false, refLimit: 10, endFrame: true },
  { id: "076ddec5", name: "Wan 3.0", minSeconds: 2, maxSeconds: 30, resolutions: ["480p", "720p", "1080p"], sizesListed: true, refLimit: 10, endFrame: true },
  { id: "99a998e6", name: "Gemini Omni 1.1 Flash", minSeconds: 3, maxSeconds: 10, resolutions: ["360p", "720p", "1080p", "4K"], sizesListed: true, refLimit: 10, endFrame: true },
  { id: "2bec8cd2", name: "MiniMax H3", minSeconds: 5, maxSeconds: 15, resolutions: ["480p", "768p", "2K", "4K"], sizesListed: true, refLimit: 9, endFrame: true },
  { id: "27f85ac8", name: "FLUX 3 Video", minSeconds: 5, maxSeconds: 20, resolutions: ["720p", "1080p"], sizesListed: true, refLimit: 0, endFrame: true },
  { id: "938ebb92", name: "LTX-2.3 Pro", minSeconds: 6, maxSeconds: 10, resolutions: ["720p", "1080p"], sizesListed: false, refLimit: 0, endFrame: true },
  { id: "0eba7ca6", name: "LTX-2.3 Fast", minSeconds: 6, maxSeconds: 20, resolutions: ["720p", "1080p"], sizesListed: false, refLimit: 0, endFrame: true },
  { id: "42b91c37", name: "Happy Horse 1.1", minSeconds: 3, maxSeconds: 15, resolutions: ["720p", "1080p"], sizesListed: false, refLimit: 9, endFrame: false },
  { id: "f519fbe9", name: "Grok Imagine 1.5", minSeconds: 3, maxSeconds: 15, resolutions: ["544p", "720p", "1072p"], sizesListed: true, refLimit: 0, endFrame: false },
];
// Michael: start on the cheapest model that does the job, at the smallest size. Wan 3.0 at 480p.
export const DEFAULT_VIDEO_MODEL: VideoModelId = "076ddec5";
export const videoModel = (id: VideoModelId) => VIDEO_MODELS.find((m) => m.id === id) ?? VIDEO_MODELS.find((m) => m.id === DEFAULT_VIDEO_MODEL)!;
// Flying Cow's posted reels run 12–25 s (research, 28 Nov).
export const POSTED_RANGE = "12–25 s";

// ---- Clips ----
// A reel is an ordered list of clips; a one-shot reel is a list of one. Each clip is what we see and what's said.
// Every clip starts from the reel's starting frame. What's said is a list of lines, each one *who says it* plus
// *the words*. A speaker can only be a person from the Profile, and every person has a voice, so a line can't be
// left without one and nothing ever guesses whose voice it is. Objects have no voice, so they can't be picked.
// No lines means nobody speaks: the clip keeps the model's own sound. Lines take turns, never overlap.
// Each take is the model's clip with each line's speech converted into its speaker's voice.
export type Line = { id: string; speakerId: string; words: string };
export type Clip = {
  id: string;
  // A short name made from what we see by a small, cheap model (like a chat app titling a thread), so a clip
  // keeps its name when it moves. `namedFrom`: the prose it was named from. Typing a name by hand stops renaming.
  name: string;
  namedFrom?: string;
  nameByHand?: boolean;
  see: Prompt;
  lines: Line[];
  seconds: number;
  takes: number;
  working: boolean;
  // What the latest take was made from: the clip's values, and the starting frame version.
  madeWith?: string;
  madeFrame?: string;
};
const linesValue = (k: Clip) => k.lines.map((l) => [l.speakerId, l.words.trim()]);
export const clipValues = (r: Reel, k: Clip) => JSON.stringify([k.see, linesValue(k), k.seconds, r.video.model, r.video.resolution]);
export const spoken = (k: Clip) => k.lines.filter((l) => l.words.trim());
export const speakersOf = (c: Client, k: Clip) => [...new Set(spoken(k).map((l) => l.speakerId))].map((id) => c.people.find((p) => p.id === id)).filter((p): p is Client["people"][number] => !!p);
export type ClipState = "empty" | "working" | "made" | "changed" | "stale";
export function clipState(r: Reel, k: Clip): ClipState {
  if (k.working) return "working";
  if (!k.takes) return "empty";
  if (k.madeFrame !== fingerprint(r, "frame")) return "stale";
  if (k.madeWith !== clipValues(r, k)) return "changed";
  return "made";
}
export const reelSeconds = (r: Reel) => r.video.clips.reduce((a, k) => a + k.seconds, 0);
// Each line at about 2.6 words a second, plus a short pause around each turn.
export const linesSeconds = (lines: Line[]) => {
  const said = lines.filter((l) => l.words.trim());
  return said.length ? said.reduce((a, l) => a + readSeconds(l.words), 0) + said.length : 0;
};
export const newLine = (speakerId: string, words = ""): Line => ({ id: newId("line"), speakerId, words });
export function newClip(r: Reel, lines: Line[] = [], see: Prompt = [], name = ""): Clip {
  const m = videoModel(r.video.model);
  return { id: newId("clip"), name, see, lines, seconds: Math.max(m.minSeconds, Math.min(m.maxSeconds, linesSeconds(lines) || 5)), takes: 0, working: false };
}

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
// A mascot that talks is a person in the Profile (it has a voice), with "Mascot" as its role.
export const mascotOf = (c: Client) => c.people.find((p) => /mascot/i.test(p.title)) ?? null;

// ---- Steps ----

// There is no Voice step: each clip's take already comes back in its speakers' voices.
export type StepKey = "words" | "frame" | "video" | "finish";
export const STEPS: { key: StepKey; title: string; short: string }[] = [
  { key: "words", title: "Words", short: "Words" },
  { key: "frame", title: "Starting frame", short: "Frame" },
  { key: "video", title: "Video", short: "Video" },
  { key: "finish", title: "Finish", short: "Finish" },
];
export const STEP_KEYS = STEPS.map((s) => s.key);
export const stepIndex = (k: StepKey) => STEP_KEYS.indexOf(k);

// Things a later step is made from. Each has a fingerprint taken from what was last *accepted* upstream.
export type Dep = "kind" | "topic" | "hook" | "frame" | "video";
export const DEP_LABEL: Record<Dep, string> = { kind: "Reel kind", topic: "Topic", hook: "Hook text", frame: "Starting frame", video: "Video" };
export const DEP_FROM: Record<Dep, StepKey> = { kind: "words", topic: "words", hook: "words", frame: "frame", video: "video" };
// What each step is made from. topic → hook, script, caption is inside step 1 (see `wordsStale`).
// Each clip speaks its own line, and the voice is converted from the clips' speech.
export function depsOf(_r: Reel, k: StepKey): Dep[] {
  switch (k) {
    case "words":
    case "frame":
      return [];
    case "video":
      return ["frame"];
    case "finish":
      return ["hook", "video"];
  }
}

// A step's run state. `made`: version of the latest output (0: nothing made). `madeWith`: the step's own values
// it was made from. `madeBasis`: the upstream fingerprints it was made from.
// `accepted`: what "Looks good" or "Save" last took: the values, the output version, and the basis.
export type Accepted = { values: string; made: number; basis: Partial<Record<Dep, string>> };
export type StepRun = { working: boolean; made: number; notes: string[]; madeWith?: string; madeBasis?: Partial<Record<Dep, string>>; accepted: Accepted | null };

export type FrameSource = "generate" | "image";

export type Words = { kind: ReelKind; topic: string; hook: string; caption: string };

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
  // The starting frame is either generated (prompt, image model, reference photos) or an image used as it is:
  // any photo from the Profile, or one uploaded for this reel, cropped to 9:16. Using an image costs nothing.
  frame: { source: FrameSource; prompt: Prompt; imageModel: ImageModelId; checked: string[]; seen: string[]; uploads: Photo[]; imageId: string | null };
  video: { model: VideoModelId; resolution: string; clips: Clip[] };
  // Optional parts of the finished reel. Captions, logo and loudness are always on.
  finish: { phoneId: string | null; startCard: boolean; endCard: boolean; music: string };
};

// ---- Each step's own values, as compared by value ----

export function valuesOf(r: Reel, k: StepKey): string {
  switch (k) {
    case "words":
      return JSON.stringify(r.words);
    case "frame":
      return r.frame.source === "image" ? JSON.stringify(["image", r.frame.imageId]) : JSON.stringify(["generate", r.frame.prompt, r.frame.imageModel, [...r.frame.checked].sort()]);
    case "video":
      return JSON.stringify([r.video.model, r.video.resolution, r.video.clips.map((k) => [k.id, k.see, linesValue(k), k.seconds])]);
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
      return v[0] === "image" ? { ...r, frame: { ...r.frame, source: "image", imageId: v[1] } } : { ...r, frame: { ...r.frame, source: "generate", prompt: v[1], imageModel: v[2], checked: v[3] } };
    case "video":
      return {
        ...r,
        video: {
          model: v[0],
          resolution: v[1],
          clips: (v[2] as [string, Prompt, [string, string][], number][]).map(([id, see, lines, seconds]) => {
            const was = r.video.clips.find((k) => k.id === id);
            return { ...(was ?? { id, name: "", takes: 0, working: false }), see, lines: lines.map(([speakerId, words], i) => ({ id: was?.lines[i]?.id ?? newId("line"), speakerId, words })), seconds };
          }),
        },
      };
    case "finish":
      return { ...r, finish: v };
  }
}

// The current accepted fingerprint of one upstream thing.
export function fingerprint(r: Reel, d: Dep): string {
  const acc = r.steps[DEP_FROM[d]].accepted;
  if (!acc) return "";
  if (d === "kind" || d === "topic" || d === "hook") return (JSON.parse(acc.values) as Words)[d];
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
    steps: { words: run(), frame: run(), video: run(), finish: run() },
    words: { kind: "presenter", topic: "", hook: "", caption: "" },
    writtenFrom: null,
    writtenKind: null,
    frame: { source: "generate", prompt: [], imageModel: "nano-banana-pro", checked: [], seen: [], uploads: [], imageId: null },
    video: { model: DEFAULT_VIDEO_MODEL, resolution: "480p", clips: [{ id: newId("clip"), name: "", see: [], lines: [], seconds: 5, takes: 0, working: false }] },
    finish: { phoneId: defaultPhoneId(c), startCard: false, endCard: true, music: "none" },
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

export function mockWords(c: Client, topic: string, version: number, note?: string, kind: ReelKind = "presenter"): { hook: string; script: string; caption: string } {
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
  // Cities served aren't in the Profile any more: the copy names the place.
  const city = "Springfield";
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

// Stands in for the small model that names a clip: the first phrase of what we see, without filler words.
const FILLER = new Set("a an the and of on at to in then as with up down over its his her their it is are while from by for into twice slowly each both".split(" "));
export function shortName(see: Prompt, c: Client): string {
  const words: string[] = [];
  for (const p of see) {
    if (p.t === "mention") {
      const m = findMention(c, p.kind, p.id);
      const name = m?.name ?? p.name;
      words.push(p.kind === "person" ? name.split(" ")[0] : name.toLowerCase());
      continue;
    }
    const head = p.text.split(/[.,:;]/);
    words.push(...head[0].split(/\s+/).filter((w) => w && !FILLER.has(w.toLowerCase())).map((w) => w.toLowerCase()));
    if (head.length > 1 && words.length) break;
  }
  const out = words.join(" ").split(" ").slice(0, 5).join(" ");
  return out ? out[0].toUpperCase() + out.slice(1) : "";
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
  const words = (topic: string, v: number): Words => {
    const w = mockWords(c, topic, v);
    return { kind: "presenter", topic, hook: w.hook, caption: w.caption };
  };
  const clip = (r: Reel, name: string, see: Prompt, lines: [string, string][], seconds?: number): Clip => {
    const k = newClip(r, lines.map(([who, words]) => newLine(who, words)), see, name);
    return seconds ? { ...k, seconds } : k;
  };
  // Give every clip `takes` takes, made from the clip as it stands and the accepted frame.
  const made = (r: Reel, takes: number[]): Reel => ({
    ...r,
    video: { ...r.video, clips: r.video.clips.map((k, i) => (takes[i] ? { ...k, takes: takes[i], madeWith: clipValues(r, k), madeFrame: fingerprint(r, "frame") } : k)) },
  });

  const topic = "What a roof cricket does";
  let partWay: Reel = {
    ...newReel(c),
    id: "reel-cricket",
    createdAt: ago(60 * 3),
    updatedAt: ago(12),
    words: words(topic, 1),
    writtenFrom: topic,
    writtenKind: "presenter",
    frame: {
      prompt: [t("Close-up on a sunny roof: "), m("person", "p-dale", "Dale Whitaker"), t(" kneels next to the "), m("object", "o-cricket", "Roof cricket"), t(" behind the chimney and points at it, smiling at the camera. Vertical, natural light.")],
      imageModel: "nano-banana-pro",
      checked: [],
      seen: [],
      uploads: [],
      source: "generate",
      imageId: null,
    },
  };
  partWay = {
    ...partWay,
    video: {
      ...partWay.video,
      clips: [
        clip(partWay, "Dale taps the cricket", [m("person", "p-dale", "Dale Whitaker"), t(" taps the "), m("object", "o-cricket", "Roof cricket"), t(" twice and looks up at the camera.")], [["p-dale", "See this little peak behind the chimney? It's called a cricket."]]),
        clip(partWay, "Rain runs off the cricket", [t("Slow push in on the "), m("object", "o-cricket", "Roof cricket"), t(" as rain runs off both sides of it.")], []),
        clip(partWay, "Marisol asks Dale on the porch", [m("person", "p-marisol", "Marisol Vega"), t(" and "), m("person", "p-dale", "Dale Whitaker"), t(" talk on the porch, facing each other, then turn to the camera.")], [
          ["p-marisol", "So what happens if a roof doesn't have one?"],
          ["p-dale", "Water sits there and rots the roof. Call Riverside Roofing."],
        ]),
      ],
    },
  };
  partWay = acceptAll(syncChecked(partWay, c), ["words"], { words: 2 });
  // The frame is made (v2) and waiting for a look.
  partWay = { ...partWay, steps: { ...partWay.steps, frame: { working: false, made: 2, notes: [], madeWith: valuesOf(partWay, "frame"), madeBasis: {}, accepted: null } } };

  const topic2 = "Three signs of hail damage";
  let done: Reel = {
    ...newReel(c),
    id: "reel-hail",
    createdAt: ago(60 * 24 * 2),
    updatedAt: ago(60 * 26),
    words: words(topic2, 0),
    writtenFrom: topic2,
    writtenKind: "presenter",
    frame: { prompt: [m("person", "p-dale", "Dale Whitaker"), t(" on a ladder holding a dented shingle up to the camera, the "), m("object", "o-truck", "Company truck"), t(" parked below.")], imageModel: "nano-banana-pro", checked: [], seen: [], uploads: [], source: "generate", imageId: null },
  };
  done = acceptAll(syncChecked(done, c), ["words", "frame"], { words: 1, frame: 1 });
  done = {
    ...done,
    video: {
      ...done.video,
      resolution: "1080p",
      clips: [
        clip(done, "Dale holds up a dented shingle", [m("person", "p-dale", "Dale Whitaker"), t(" holds the dented shingle up to the camera, handheld.")], [["p-dale", "See these little dents? That's hail, and most people never spot it."]]),
        clip(done, "Thumb over the hail dents", [t("Close-up of a thumb running over the dents in the shingle.")], [["p-dale", "Each one cracks the granules. Water gets in from there."]]),
        clip(done, "Dale climbs down by the truck", [m("person", "p-dale", "Dale Whitaker"), t(" climbs down and smiles, the "), m("object", "o-truck", "Company truck"), t(" behind him.")], [["p-dale", "Call Riverside Roofing. We'll check yours for free."]]),
      ],
    },
  };
  done = made(done, [2, 1, 3]);
  // The seeds were named from what they show, so nothing renames them on first look.
  const named = (r: Reel): Reel => ({ ...r, video: { ...r.video, clips: r.video.clips.map((k) => ({ ...k, namedFrom: proseOf(k.see, c) })) } });
  partWay = named(partWay);
  done = named(done);
  done = acceptAll(done, ["video", "finish"], { video: 6, finish: 1 });
  return [partWay, done];
}

// ---- An image used as the starting frame ----

// Every photo that can be the starting frame as it is: the Profile's people and objects, then this reel's uploads.
export function framePhotos(r: Reel, c: Client): RefPhoto[] {
  return [
    ...mentionables(c).flatMap((m) => m.photos.map((photo) => ({ photo, owner: m.name }))),
    ...r.frame.uploads.map((photo) => ({ photo, owner: "Uploaded for this reel" })),
  ];
}
