// PROTOTYPE, throwaway. A reel: five steps, one on screen at a time. Every "model" here is a timer and a placeholder;
// nothing calls an API or spends credits. The log says what the real app would have sent.
import type { LiveTake } from "./live";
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

// ---- Image models (the cover's picture) ----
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
// Every reel is 720p (Stefan, 4 Dec). A model is offered only if it makes sound, takes a starting frame, has 720p, and
// takes reference photos together with the starting frame, so a clip can @mention someone who isn't in its starting
// picture. Sound and the starting frame hold for every row here. `framesExcludeRefs`: Leonardo's page says reference
// images are "Only available when NO start_frame or end_frame is provided" (Kling O3 Omni, and the Kling 3.0 page).
// Lengths and 9:16 sizes are the API's own limits; `sizesListed: false` means the model takes any width and height.
export const REEL_SIZE = "720p";
export const REEL_PIXELS = "720×1280";
// Leonardo publishes no per-second price for most of them; the real cost comes back with each generation.
export type VideoModelId = string;
export type VideoModel = { id: VideoModelId; name: string; minSeconds: number; maxSeconds: number; resolutions: string[]; sizesListed: boolean; refLimit: number; framesExcludeRefs: boolean; endFrame: boolean };
export const VIDEO_MODELS: VideoModel[] = [
  { id: "808b0a41", name: "Veo 3.1", minSeconds: 4, maxSeconds: 8, resolutions: ["720p", "1080p", "4K"], sizesListed: true, refLimit: 3, framesExcludeRefs: false, endFrame: true },
  { id: "13693a6c", name: "Veo 3.1 Fast", minSeconds: 4, maxSeconds: 8, resolutions: ["720p", "1080p", "4K"], sizesListed: true, refLimit: 0, framesExcludeRefs: false, endFrame: true },
  { id: "b95f40a4", name: "Veo 3.1 Lite", minSeconds: 4, maxSeconds: 8, resolutions: ["720p", "1080p"], sizesListed: true, refLimit: 0, framesExcludeRefs: false, endFrame: true },
  { id: "de8e0850", name: "Kling 2.6", minSeconds: 5, maxSeconds: 10, resolutions: ["1080p"], sizesListed: true, refLimit: 0, framesExcludeRefs: false, endFrame: false },
  { id: "6c904469", name: "Kling Video 3.0", minSeconds: 3, maxSeconds: 15, resolutions: ["720p", "1080p", "4K"], sizesListed: true, refLimit: 0, framesExcludeRefs: true, endFrame: true },
  { id: "b49a5ad1", name: "Kling 3.0 Turbo", minSeconds: 3, maxSeconds: 15, resolutions: ["720p", "1080p"], sizesListed: true, refLimit: 0, framesExcludeRefs: false, endFrame: false },
  { id: "0d5109cf", name: "Kling Video O3 Omni", minSeconds: 3, maxSeconds: 15, resolutions: ["720p", "1080p"], sizesListed: false, refLimit: 7, framesExcludeRefs: true, endFrame: true },
  { id: "4ca0a8dc", name: "Kling 4.0", minSeconds: 3, maxSeconds: 30, resolutions: ["720p", "1080p"], sizesListed: true, refLimit: 10, framesExcludeRefs: false, endFrame: true },
  { id: "d30c33b2", name: "Seedance 2.0", minSeconds: 4, maxSeconds: 15, resolutions: ["720p", "1080p"], sizesListed: false, refLimit: 4, framesExcludeRefs: false, endFrame: true },
  { id: "696cdf87", name: "Seedance 2.0 Fast", minSeconds: 4, maxSeconds: 15, resolutions: ["720p", "1080p"], sizesListed: false, refLimit: 4, framesExcludeRefs: false, endFrame: true },
  { id: "43dc2a43", name: "Seedance 2.0 Mini", minSeconds: 4, maxSeconds: 15, resolutions: ["720p", "1080p"], sizesListed: false, refLimit: 4, framesExcludeRefs: false, endFrame: true },
  { id: "3d498933", name: "Seedance 2.5", minSeconds: 4, maxSeconds: 30, resolutions: ["720p", "1080p"], sizesListed: false, refLimit: 30, framesExcludeRefs: false, endFrame: true },
  { id: "c8c345c5", name: "Seedance 2.5 Flash", minSeconds: 4, maxSeconds: 30, resolutions: ["720p", "1080p"], sizesListed: false, refLimit: 10, framesExcludeRefs: false, endFrame: true },
  { id: "076ddec5", name: "Wan 3.0", minSeconds: 2, maxSeconds: 30, resolutions: ["480p", "720p", "1080p"], sizesListed: true, refLimit: 10, framesExcludeRefs: false, endFrame: true },
  { id: "99a998e6", name: "Gemini Omni 1.1 Flash", minSeconds: 3, maxSeconds: 10, resolutions: ["360p", "720p", "1080p", "4K"], sizesListed: true, refLimit: 10, framesExcludeRefs: false, endFrame: true },
  { id: "2bec8cd2", name: "MiniMax H3", minSeconds: 5, maxSeconds: 15, resolutions: ["480p", "768p", "2K", "4K"], sizesListed: true, refLimit: 9, framesExcludeRefs: false, endFrame: true },
  { id: "27f85ac8", name: "FLUX 3 Video", minSeconds: 5, maxSeconds: 20, resolutions: ["720p", "1080p"], sizesListed: true, refLimit: 0, framesExcludeRefs: false, endFrame: true },
  { id: "938ebb92", name: "LTX-2.3 Pro", minSeconds: 6, maxSeconds: 10, resolutions: ["720p", "1080p"], sizesListed: false, refLimit: 0, framesExcludeRefs: false, endFrame: true },
  { id: "0eba7ca6", name: "LTX-2.3 Fast", minSeconds: 6, maxSeconds: 20, resolutions: ["720p", "1080p"], sizesListed: false, refLimit: 0, framesExcludeRefs: false, endFrame: true },
  { id: "42b91c37", name: "Happy Horse 1.1", minSeconds: 3, maxSeconds: 15, resolutions: ["720p", "1080p"], sizesListed: false, refLimit: 9, framesExcludeRefs: false, endFrame: false },
  { id: "f519fbe9", name: "Grok Imagine 1.5", minSeconds: 3, maxSeconds: 15, resolutions: ["544p", "720p", "1072p"], sizesListed: true, refLimit: 0, framesExcludeRefs: false, endFrame: false },
];
export const OFFERED_VIDEO_MODELS = VIDEO_MODELS.filter((m) => m.resolutions.includes(REEL_SIZE) && m.refLimit > 0 && !m.framesExcludeRefs);
// Stefan, 4 Dec: Kling 4.0 is the default; the team made 134 of its 193 Leonardo videos (6 Nov to 3 Dec) with it.
export const DEFAULT_VIDEO_MODEL: VideoModelId = "4ca0a8dc";
export const videoModel = (id: VideoModelId) => OFFERED_VIDEO_MODELS.find((m) => m.id === id) ?? OFFERED_VIDEO_MODELS.find((m) => m.id === DEFAULT_VIDEO_MODEL)!;
// Flying Cow's posted reels run 12–25 s (research, 28 Nov).
export const POSTED_RANGE = "12–25 s";

// Every video prompt ends with this. Overlays (hook, logo, badge, captions, label) are laid on by code in Finish, so the
// model must draw no text; Kling 4.0's storyboard cuts on its own unless told not to (research, reel-scenes-and-assembly).
export const PROMPT_RULES = "One continuous shot, no cuts. No text, captions or logos on screen.";

// ---- Cover ----
// The reel's first picture, in two layers. The picture: clean, no text, used as it is (a Profile photo or an upload,
// cropped to 9:16, free) or generated (prompt, image model, reference photos). Clip 1 always starts from it.
// The hook: the Words step's hook, designed as its own layer on a transparent background (generated by GPT Image 2.6 on
// Leonardo with `transparency: true` and the picture as a reference, or an uploaded transparent image), dragged where it
// sits. Picture + hook is what people see on the profile and tap. Only the picture goes to the video model.
export type FrameSource = "image" | "generate";
// checked: reference photo ids that will be sent. seen: ids already offered once, so new mentions get added and old ones aren't re-added.
// crop: how an image used as it is sits in the 9:16 frame. x, y: the point it's centred on (0–100). zoom: 1 fills the frame.
export type Crop = { x: number; y: number; zoom: number };
export const NO_CROP: Crop = { x: 50, y: 50, zoom: 1 };
// History: every generated hook look is kept, in order, and each one records the picture it was designed on (the
// picture went to the model as a reference). `current` is the version in use (0 = none yet). pos: the layer's centre,
// in % of the frame; size: its width, in % of the frame (HOOK_SIZE if unset). A hook version belongs to this reel's cover; it isn't shared with other reels.
export type HookVersion = { n: number; look: string; picture: string; url?: string };
export type HookLayer = { source: "generate" | "upload"; look: string; made: number; current: number; versions: HookVersion[]; uploadUrl: string | null; pos: { x: number; y: number }; size?: number | undefined };
export const NEW_HOOK: HookLayer = { source: "generate", look: "", made: 0, current: 0, versions: [], uploadUrl: null, pos: { x: 50, y: 26 } };
// History keeps two kinds of thing, and nothing else: what was generated (always kept, it cost money) and what was in
// use each time the step was saved ("Save" or "Looks good"). Clicking around photos without saving leaves no trace.
// saves: one snapshot per save, newest last: the picture ("image:<id>" or "generated:<v>") and the hook look in use
// (a generated look's number, or an uploaded hook image). generated: how many pictures were generated (versions 1..n).
export type FrameSave = { picture: string; look: number | null; hookUpload: string | null; at: string };
// `generatedUrls` and `generatedIds`: with real calls on, each generated picture version's file and its Leonardo id.
export type Cover = { generatedUrls?: Record<number, string>; generatedIds?: Record<number, string>; source: FrameSource; prompt: Prompt; imageModel: ImageModelId; checked: string[]; seen: string[]; added?: string[]; imageId: string | null; crop: Crop; hook: HookLayer; saves?: FrameSave[]; generated?: number };

// ---- Clips ----
// A reel is an ordered list of clips; a one-shot reel is a list of one. Each clip is what we see and what's said.
// Clip 1 always starts from the cover's picture. Later clips start from it, from where the clip before it ends (its last frame, taken for free), or from an image
// (a Profile photo or an upload). It ends wherever the model ends it, or on an image, when the model takes an end
// frame (Kling 4.0 has `end_frame` on Leonardo; the team used one in 25 of 189 videos). The images a clip uses live on
// the clip, so nothing can point at a picture in another step. Its @mentions send their Profile photos as reference
// photos (`checked`), so someone looks right even if they're not in the starting picture.
// What's said is a list of lines, each one *who says it* plus
// *the words*. A speaker can only be a person from the Profile, and every person has a voice, so a line can't be
// left without one and nothing ever guesses whose voice it is. Objects have no voice, so they can't be picked.
// No lines means nobody speaks: the clip keeps the model's own sound. Lines take turns, never overlap.
// Each take is the model's clip with each line's speech converted into its speaker's voice.
export type Line = { id: string; speakerId: string; words: string };
export type StartPick = { kind: "cover" } | { kind: "previous" } | { kind: "image"; id: string };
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
  start: StartPick;
  // null: wherever the clip ends. "": an image, not picked yet.
  end: string | null;
  checked: string[];
  seen: string[];
  // Reference photos picked by hand, not from an @mention.
  added?: string[];
  takes: number;
  working: boolean;
  // What the latest take was made from: the clip's values, and the pictures it started and ended on (`picksKey`).
  madeWith?: string;
  madeFrame?: string;
  // A take goes through stages, each one kept: the clip is asked for and arrives ("making"), then its voices go on
  // ("voices"; "resume" is the same stage picked up again after the tab was closed, "redo" is it asked for again on a finished take). `startedAt`: when it was asked for.
  stage?: "making" | "voices" | "resume" | "redo";
  startedAt?: number;
  // Why the last try made no take, until the next try.
  failed?: string;
  // The latest take's voices: whose voice each speaker had (`voicesKey`), or that they couldn't be put on.
  voicesOf?: string;
  voicesOff?: boolean;
  // The take in use, when it isn't the latest ("Use this take"), and what each take was made from, so putting an
  // earlier take back is judged by what that take was made from (rule 1: a take is never thrown away).
  inUse?: number;
  madeOf?: Record<number, { with?: string; frame?: string }>;
  // With real calls on: each take's files (by take number), from prototype-live.ts.
  liveTakes?: Record<number, LiveTake>;
};
const linesValue = (k: Clip) => k.lines.map((l) => [l.speakerId, l.words.trim()]);
export const clipValues = (r: Reel, k: Clip) => JSON.stringify([k.see, linesValue(k), k.seconds, r.video.model]);
export const spoken = (k: Clip) => k.lines.filter((l) => l.words.trim());
export const speakersOf = (c: Client, k: Clip) => [...new Set(spoken(k).map((l) => l.speakerId))].map((id) => c.people.find((p) => p.id === id)).filter((p): p is Client["people"][number] => !!p);

// Clips only meet at frames, and each frame has a name: the cover's picture at its version, an image, or the last
// frame of one take of one clip. A take remembers the frame it started on. Whether it's out of date is that frame
// compared with the frame the clip starts on now, however many clips there are and whatever was done to them.
// There is no rule for remaking, moving or deleting a clip: each only changes which frame a clip starts on.
// Clip 1 always starts from the cover's picture, whatever it held before it was moved there.
export const takeInUse = (k: Clip) => k.inUse ?? k.takes;
export const startOf = (r: Reel, k: Clip): StartPick => (r.video.clips[0]?.id === k.id ? { kind: "cover" } : k.start);
// The frame a clip ends on now, or null while nobody can know it.
// An end image that was picked: that image, whichever take is in use and however often the clip is made again.
// "Wherever it ends": the last frame of the take in use, so a new take is a new frame.
export function endFrameOf(r: Reel, k: Clip): string | null {
  if (k.end !== null && videoModel(r.video.model).endFrame) return k.end ? `image:${k.end}` : null;
  return k.takes ? `take:${k.id}@${takeInUse(k)}` : null;
}
// The frame a clip starts on now.
export function startFrameOf(r: Reel, k: Clip): string | null {
  const i = r.video.clips.findIndex((x) => x.id === k.id);
  const st = startOf(r, k);
  if (st.kind === "cover") return `cover@${fingerprint(r, "frame")}`;
  if (st.kind === "image") return `image:${st.id}`;
  return i > 0 ? endFrameOf(r, r.video.clips[i - 1]) : null;
}
export const picksKey = (r: Reel, k: Clip): string => JSON.stringify([startFrameOf(r, k) ?? "none", k.end]);

// Why a clip can't be made yet because of where it starts or ends, if it can't.
export function picksProblem(r: Reel, c: Client, k: Clip): string | null {
  const i = r.video.clips.findIndex((x) => x.id === k.id);
  const ids = new Set(framePhotos(r, c).map((x) => x.photo.id));
  const st = startOf(r, k);
  // It starts where the clip before ends. That frame is known once the clip before has a take, or at once when
  // the clip before ends on a picked image.
  if (st.kind === "previous") {
    const before = r.video.clips[i - 1];
    const pinned = before.end !== null && videoModel(r.video.model).endFrame;
    if (pinned && !before.end) return `Pick the image clip ${i} ends on first: this one starts there.`;
    if (!pinned && before.working) return `Clip ${i} is being made. This one starts where it ends.`;
    if (!pinned && !before.takes) return `Make clip ${i} first: this one starts where it ends.`;
  }
  if (st.kind === "image" && !ids.has(st.id)) return st.id ? "Its starting image is gone. Pick another." : "Pick the image it starts from.";
  if (k.end !== null && !ids.has(k.end)) return k.end ? "Its ending image is gone. Pick another." : "Pick the image it ends on.";
  return null;
}

// Nothing marks a clip. "stale": the frame it starts on, or the image it ends on, isn't the one its take was made
// from. "changed": what we see, what's said, the length or the model isn't. Putting things back makes it fine again.
export type ClipState = "empty" | "working" | "made" | "changed" | "stale";
export function clipState(r: Reel, k: Clip): ClipState {
  if (k.working) return "working";
  if (!k.takes) return "empty";
  if (k.madeFrame !== picksKey(r, k)) return "stale";
  if (k.madeWith !== clipValues(r, k)) return "changed";
  return "made";
}
// Whose voice each speaker in the clip has now. A take's voices remember this, so a voice changed in the Profile shows.
export const voicesKey = (c: Client, k: Clip) => JSON.stringify(speakersOf(c, k).map((p) => [p.id, p.voiceId]));
export const voicesChanged = (c: Client, k: Clip) => k.takes > 0 && !k.voicesOff && k.voicesOf !== undefined && k.voicesOf !== voicesKey(c, k);

// How many clips a new order or a deletion would put out of date: the same comparison of frames, run on the reel as
// it would be. Nothing here knows what a move or a deletion is.
export function staleAfter(r: Reel, clips: Clip[]): Clip[] {
  const after: Reel = { ...r, video: { ...r.video, clips } };
  return clips.filter((x) => clipState(after, x) === "stale" && clipState(r, x) !== "stale");
}
export function chainedAfterMove(r: Reel, from: number, to: number): number {
  const after = [...r.video.clips];
  const [k] = after.splice(from, 1);
  after.splice(to, 0, k);
  return staleAfter(r, after).length;
}
export const reelSeconds = (r: Reel) => r.video.clips.reduce((a, k) => a + k.seconds, 0);
// Each line at about 2.6 words a second, plus a short pause around each turn.
export const linesSeconds = (lines: Line[]) => {
  const said = lines.filter((l) => l.words.trim());
  return said.length ? said.reduce((a, l) => a + readSeconds(l.words), 0) + said.length : 0;
};
export const newLine = (speakerId: string, words = ""): Line => ({ id: newId("line"), speakerId, words });
// A new clip carries on from the clip before it; the first one starts from the cover.
export function newClip(r: Reel, lines: Line[] = [], see: Prompt = [], name = "", start?: StartPick): Clip {
  const m = videoModel(r.video.model);
  const pick: StartPick = start ?? (r.video.clips.length ? { kind: "previous" } : { kind: "cover" });
  return { id: newId("clip"), name, see, lines, seconds: Math.max(m.minSeconds, Math.min(m.maxSeconds, linesSeconds(lines) || 5)), start: pick, end: null, checked: [], seen: [], takes: 0, working: false };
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
// Overlay holds every setting laid on top by code; Finish has none: the result, where each part came from, the download.
export type StepKey = "words" | "frame" | "video" | "overlay" | "finish";
export const STEPS: { key: StepKey; title: string; short: string }[] = [
  { key: "words", title: "Words", short: "Words" },
  { key: "frame", title: "Cover", short: "Cover" },
  { key: "video", title: "Video", short: "Video" },
  { key: "overlay", title: "Overlay", short: "Overlay" },
  { key: "finish", title: "Finish", short: "Finish" },
];
export const STEP_KEYS = STEPS.map((s) => s.key);
export const stepIndex = (k: StepKey) => STEP_KEYS.indexOf(k);

// Things a later step is made from. Each has a fingerprint taken from what was last *accepted* upstream.
export type Dep = "kind" | "topic" | "hook" | "frame" | "video";
export const DEP_LABEL: Record<Dep, string> = { kind: "Reel kind", topic: "Topic", hook: "Hook text", frame: "Cover picture", video: "Video" };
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
    // Overlay and Finish are drawn fresh by code from what's there now, so they are never out of date (rule 1).
    case "overlay":
      return [];
    case "finish":
      return [];
  }
}

// A step's run state. `made`: version of the latest output (0: nothing made). `madeWith`: the step's own values
// it was made from. `madeBasis`: the upstream fingerprints it was made from.
// `accepted`: what "Looks good" or "Save" last took: the values, the output version, and the basis.
export type Accepted = { values: string; made: number; basis: Partial<Record<Dep, string>> };
export type StepRun = { working: boolean; made: number; notes: string[]; madeWith?: string; madeBasis?: Partial<Record<Dep, string>>; accepted: Accepted | null };

export type Music = { name: string; seconds: number; url?: string };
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
  cover: Cover;
  // Images uploaded for this reel only: used as the cover, a clip's start or end, or sent as reference photos.
  uploads: Photo[];
  video: { model: VideoModelId; clips: Clip[] };
  // What's laid on top by code (step 4). Loudness is always evened out.
  // hookSeconds: how long the hook stays on screen; the logo and phone come in when it goes. music: an uploaded track,
  // fitted to the reel's length by code.
  overlay: { phoneId: string | null; hookSeconds: number; hook: boolean; subtitles: boolean; logo: boolean; badge: boolean; endCard: boolean; music: Music | null };
};

// ---- Each step's own values, as compared by value ----

export function valuesOf(r: Reel, k: StepKey): string {
  switch (k) {
    case "words":
      return JSON.stringify(r.words);
    case "frame":
      return r.cover.source === "image" ? JSON.stringify(["image", r.cover.imageId, r.cover.crop]) : JSON.stringify(["generate", r.cover.prompt, r.cover.imageModel, [...r.cover.checked].sort()]);
    case "video":
      return JSON.stringify([r.video.model, r.video.clips.map((k) => [k.id, k.see, linesValue(k), k.seconds, k.start, k.end, [...k.checked].sort()])]);
    case "overlay":
      return JSON.stringify(r.overlay);
    case "finish":
      return "";
  }
}

// Put a step's values back to an earlier snapshot (Discard).
// The reel as saved: what the reels list, the title, "Last edited" and the small player show. A draft is seen only
// inside its own step (rule 2). The clips aren't put back here: their takes are kept as they're made.
export function savedView(r: Reel): Reel {
  let x = r;
  for (const k of ["words", "frame", "overlay"] as const) {
    const acc = r.steps[k].accepted;
    if (acc) x = restoreValues(x, k, acc.values);
  }
  return x;
}

export function restoreValues(r: Reel, k: StepKey, snapshot: string): Reel {
  const v = JSON.parse(snapshot);
  switch (k) {
    case "words":
      return { ...r, words: v };
    case "frame":
      return v[0] === "image" ? { ...r, cover: { ...r.cover, source: "image", imageId: v[1], crop: v[2] } } : { ...r, cover: { ...r.cover, source: "generate", prompt: v[1], imageModel: v[2], checked: v[3] } };
    case "video":
      return {
        ...r,
        video: {
          model: v[0],
          clips: (v[1] as [string, Prompt, [string, string][], number, StartPick, string | null, string[]][]).map(([id, see, lines, seconds, start, end, checked]) => {
            const was = r.video.clips.find((k) => k.id === id);
            return { ...(was ?? { id, name: "", takes: 0, working: false, seen: checked }), see, lines: lines.map(([speakerId, words], i) => ({ id: was?.lines[i]?.id ?? newId("line"), speakerId, words })), seconds, start, end, checked };
          }),
        },
      };
    case "overlay":
      return { ...r, overlay: v };
    case "finish":
      return r;
  }
}

// The current accepted fingerprint of one upstream thing.
export function fingerprint(r: Reel, d: Dep): string {
  const acc = r.steps[DEP_FROM[d]].accepted;
  if (!acc) return "";
  if (d === "kind" || d === "topic" || d === "hook") return (JSON.parse(acc.values) as Words)[d];
  // The cover's fingerprint is its picture alone: the image and its crop, or which generated picture. The hook is laid
  // on top by code and never sent to the video model, so nothing about the hook can mark a clip out of date.
  if (d === "frame") {
    const v = JSON.parse(acc.values) as [string, ...unknown[]];
    return v[0] === "image" ? acc.values : `generated:v${acc.made}`;
  }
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
  // Finish has nothing to make or accept: it's ready once everything before it is.
  if (k === "finish") return "done";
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
    steps: { words: run(), frame: run(), video: run(), overlay: run(), finish: run() },
    words: { kind: "presenter", topic: "", hook: "", caption: "" },
    writtenFrom: null,
    writtenKind: null,
    cover: { source: "image", prompt: [], imageModel: "nano-banana-pro", checked: [], seen: [], imageId: null, crop: NO_CROP, hook: NEW_HOOK },
    uploads: [],
    video: { model: DEFAULT_VIDEO_MODEL, clips: [{ id: newId("clip"), name: "", see: [], lines: [], seconds: 5, start: { kind: "cover" }, end: null, checked: [], seen: [], takes: 0, working: false }] },
    overlay: { phoneId: defaultPhoneId(c), hookSeconds: 4, hook: true, subtitles: false, logo: true, badge: true, endCard: true, music: null },
  };
}

// ---- Reference photos ----
// Photos that tell a model what someone or something looks like. They aren't frames of the video.

export type RefPhoto = { photo: Photo; owner: string };

// Every photo a prompt can send: the photos of everyone and everything it @mentions, then any photo added by hand to
// this set (an upload is offered only where it was added, not in every box).
// `added`: photos picked by hand (any Profile photo or upload), kept even when nobody in the prompt owns them.
export function refChoices(x: { prompt: Prompt; seen: string[]; added?: string[] }, c: Client, uploads: Photo[]): RefPhoto[] {
  const mentioned = mentionedIn(x.prompt, c).flatMap((m) => m.photos.map((photo) => ({ photo, owner: m.name })));
  const have = new Set(mentioned.map((p) => p.photo.id));
  const added = new Set(x.added ?? []);
  const profile = mentionables(c).flatMap((m) => m.photos.map((photo) => ({ photo, owner: m.name }))).filter((p) => added.has(p.photo.id) && !have.has(p.photo.id));
  const ups = uploads.filter((u) => (x.seen.includes(u.id) || added.has(u.id)) && !have.has(u.id)).map((photo) => ({ photo, owner: "Uploaded for this reel" }));
  return [...mentioned, ...profile, ...ups];
}

// After a prompt changes: photos of newly mentioned people and objects are ticked while there's room, taken in turns
// so everyone new gets one before anyone gets a second. Photos no longer offered drop out.
export function syncRefs<T extends { checked: string[]; seen: string[]; added?: string[] }>(x: T, prompt: Prompt, c: Client, uploads: Photo[], limit: number): T {
  const owners = mentionedIn(prompt, c);
  const availIds = new Set(refChoices({ prompt, seen: x.seen, added: x.added }, c, uploads).map((p) => p.photo.id));
  const checked = x.checked.filter((id) => availIds.has(id));
  const seen = new Set(x.seen);
  const fresh: string[] = [];
  const most = Math.max(0, ...owners.map((o) => o.photos.length));
  for (let i = 0; i < most; i++) for (const o of owners) if (o.photos[i] && !seen.has(o.photos[i].id)) fresh.push(o.photos[i].id);
  for (const id of fresh) if (checked.length < limit) checked.push(id);
  return { ...x, checked, seen: [...new Set([...x.seen, ...fresh])] };
}

export const syncChecked = (r: Reel, c: Client): Reel => ({ ...r, cover: syncRefs(r.cover, r.cover.prompt, c, r.uploads, imageModel(r.cover.imageModel).refLimit) });
export const syncClipRefs = (r: Reel, c: Client, clipId: string): Reel => ({
  ...r,
  video: { ...r.video, clips: r.video.clips.map((k) => (k.id === clipId ? syncRefs(k, k.see, c, r.uploads, videoModel(r.video.model).refLimit) : k)) },
});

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

const photoId = (c: Client, name: string) => mentionables(c).flatMap((x) => x.photos).find((p) => p.name === name)?.id ?? null;

export function seedReels(clients: Client[]): Reel[] {
  const c = clients.find((x) => x.id === "riverside-roofing");
  if (!c) return [];
  const words = (topic: string, v: number): Words => {
    const w = mockWords(c, topic, v);
    return { kind: "presenter", topic, hook: w.hook, caption: w.caption };
  };
  const clip = (r: Reel, name: string, see: Prompt, lines: [string, string][], start: StartPick, end: string | null = null): Clip => ({ ...newClip(r, lines.map(([who, words]) => newLine(who, words)), see, name, start), end });
  // Tick each clip's reference photos from its @mentions.
  const refsIn = (r: Reel): Reel => r.video.clips.reduce((x, k) => syncClipRefs(x, c, k.id), r);
  // Give every clip `takes` takes, then record the pictures each take started and ended on.
  const made = (r: Reel, takes: number[]): Reel => {
    const withTakes = { ...r, video: { ...r.video, clips: r.video.clips.map((k, i) => (takes[i] ? { ...k, takes: takes[i], madeWith: clipValues(r, k) } : k)) } };
    return { ...withTakes, video: { ...withTakes.video, clips: withTakes.video.clips.map((k) => (k.takes ? { ...k, madeFrame: picksKey(withTakes, k), voicesOf: voicesKey(c, k) } : k)) } };
  };
  const cover: StartPick = { kind: "cover" };
  const previous: StartPick = { kind: "previous" };

  const topic = "What a roof cricket does";
  let partWay: Reel = {
    ...newReel(c),
    id: "reel-cricket",
    createdAt: ago(60 * 3),
    updatedAt: ago(12),
    words: words(topic, 1),
    writtenFrom: topic,
    writtenKind: "presenter",
    cover: { source: "image", prompt: [], imageModel: "nano-banana-pro", checked: [], seen: [], imageId: photoId(c, "cricket-front.jpg"), crop: { x: 50, y: 40, zoom: 1.2 }, hook: NEW_HOOK },
    uploads: [{ id: "ph-porch", name: "porch-wide.jpg" }],
  };
  partWay = {
    ...partWay,
    video: {
      ...partWay.video,
      clips: [
        clip(partWay, "Dale taps the cricket", [m("person", "p-dale", "Dale Whitaker"), t(" taps the "), m("object", "o-cricket", "Roof cricket"), t(" twice and looks up at the camera.")], [["p-dale", "See this little peak behind the chimney? It's called a cricket."]], cover),
        clip(partWay, "Rain runs off the cricket", [t("Slow push in on the "), m("object", "o-cricket", "Roof cricket"), t(" as rain runs off both sides of it.")], [], previous),
        // A new place, so it starts from an uploaded image; Marisol walks in, so her photos go along as references.
        clip(partWay, "Marisol asks Dale on the porch", [m("person", "p-marisol", "Marisol Vega"), t(" walks up the steps to "), m("person", "p-dale", "Dale Whitaker"), t(" on the porch; they talk facing each other, then turn to the camera.")], [
          ["p-marisol", "So what happens if a roof doesn't have one?"],
          ["p-dale", "Water sits there and rots the roof. Call Riverside Roofing."],
        ], { kind: "image", id: "ph-porch" }),
      ],
    },
  };
  partWay = acceptAll(refsIn(syncChecked(partWay, c)), ["words"], { words: 2 });
  // The cover is picked and waiting for a look.
  partWay = { ...partWay, steps: { ...partWay.steps, frame: { working: false, made: 1, notes: [], madeWith: valuesOf(partWay, "frame"), madeBasis: {}, accepted: null } } };

  const topic2 = "Three signs of hail damage";
  let done: Reel = {
    ...newReel(c),
    id: "reel-hail",
    createdAt: ago(60 * 24 * 2),
    updatedAt: ago(60 * 26),
    words: words(topic2, 0),
    writtenFrom: topic2,
    writtenKind: "presenter",
    cover: { source: "image", prompt: [], imageModel: "nano-banana-pro", checked: [], seen: [], imageId: photoId(c, "dale-on-roof.jpg"), crop: NO_CROP, hook: { ...NEW_HOOK, look: "Big bold white letters, the key word in yellow", made: 1, current: 1, versions: [{ n: 1, look: "Big bold white letters, the key word in yellow", picture: `image:${photoId(c, "dale-on-roof.jpg")}` }] }, saves: [{ picture: `image:${photoId(c, "dale-on-roof.jpg")}`, look: 1, hookUpload: null, at: "yesterday" }] },
  };
  done = acceptAll(syncChecked(done, c), ["words", "frame"], { words: 1, frame: 1 });
  done = {
    ...done,
    video: {
      ...done.video,
      clips: [
        clip(done, "Dale holds up a dented shingle", [m("person", "p-dale", "Dale Whitaker"), t(" holds the dented shingle up to the camera, handheld.")], [["p-dale", "See these little dents? That's hail, and most people never spot it."]], cover),
        clip(done, "Thumb over the hail dents", [t("Close-up of a thumb running over the dents in the shingle.")], [["p-dale", "Each one cracks the granules. Water gets in from there."]], previous),
        clip(done, "Dale climbs down by the truck", [m("person", "p-dale", "Dale Whitaker"), t(" climbs down and smiles, the "), m("object", "o-truck", "Company truck"), t(" behind him.")], [["p-dale", "Call Riverside Roofing. We'll check yours for free."]], previous),
      ],
    },
  };
  done = made(refsIn(done), [2, 1, 3]);
  // The seeds were named from what they show, so nothing renames them on first look.
  const named = (r: Reel): Reel => ({ ...r, video: { ...r.video, clips: r.video.clips.map((k) => ({ ...k, namedFrom: proseOf(k.see, c) })) } });
  partWay = named(partWay);
  done = named(done);
  done = acceptAll(done, ["video", "overlay"], { video: 6, overlay: 1 });
  return [partWay, done, testDraft(c)];
}

// The end-to-end test with real calls (5 Dec): everything typed in, nothing made or accepted, so each button is
// pressed by hand. It checks what's never been run: Kling 4.0, two people in one picture, a silent person's lips
// staying still, a clip carrying on from the last frame of the one before, and two people talking in one clip.
function testDraft(c: Client): Reel {
  const dale = m("person", "p-dale", "Dale Whitaker");
  const marisol = m("person", "p-marisol", "Marisol Vega");
  const topic = "Why we photograph your roof before we quote";
  const base = newReel(c);
  let r: Reel = {
    ...base,
    id: "reel-test-both",
    createdAt: ago(5),
    updatedAt: ago(5),
    words: {
      kind: "presenter",
      topic,
      hook: "Would you sign a roof quote without photos?",
      caption: "Before we quote your roof, we photograph every slope and walk you through what we found. Riverside Roofing, Springfield.",
    },
    writtenFrom: topic,
    writtenKind: "presenter",
    cover: {
      ...base.cover,
      source: "generate",
      imageModel: "nano-banana-pro",
      prompt: [
        dale,
        t(" and "),
        marisol,
        t(" stand side by side in the front yard of a two-story house, the roof behind them, late afternoon light. Both face the camera, relaxed, waist up. Candid phone photo, eye level from the ground."),
      ],
    },
  };
  const line = (who: string, words: string) => newLine(who, words);
  const k1 = newClip(r, [line("p-dale", "Before we quote any roof, we photograph every slope and show you exactly what we found.")], [dale, t(" talks to the camera in the front yard. "), marisol, t(" stands beside him, listening and nodding.")], "", { kind: "cover" });
  r = { ...r, video: { ...r.video, clips: [k1] } };
  const k2 = newClip(r, [line("p-marisol", "So you see the damage yourself, before you pay a cent.")], [marisol, t(" turns to the camera and talks. "), dale, t(" stands beside her, smiling.")], "", { kind: "previous" });
  r = { ...r, video: { ...r.video, clips: [k1, k2] } };
  const k3 = newClip(
    r,
    [line("p-marisol", "Dale, how long does the inspection take?"), line("p-dale", "About twenty minutes. Call Riverside Roofing and we'll set it up.")],
    [marisol, t(" turns to "), dale, t(" and asks him; he answers her, then looks at the camera.")],
    "",
    { kind: "previous" },
  );
  r = { ...r, video: { ...r.video, clips: [k1, k2, k3] } };
  r = r.video.clips.reduce((x, k) => syncClipRefs(x, c, k.id), syncChecked(r, c));
  return { ...r, video: { ...r.video, clips: r.video.clips.map((k) => ({ ...k, name: shortName(k.see, c), namedFrom: proseOf(k.see, c) })) } };
}

// ---- Real results ----

export const hasLive = (r: Reel) =>
  Object.keys(r.cover.generatedUrls ?? {}).length > 0 || r.cover.hook.versions.some((v) => v.url) || r.video.clips.some((k) => Object.keys(k.liveTakes ?? {}).length > 0);

// A reel read back from the dev server: nothing is still working, since the calls it waited on are gone.
export const settled = (r: Reel): Reel => ({
  ...r,
  steps: Object.fromEntries(Object.entries(r.steps).map(([k, s]) => [k, { ...s, working: false }])) as Reel["steps"],
  video: { ...r.video, clips: r.video.clips.map((k) => ({ ...k, working: false })) },
});

// Put a finished run's results back into a reel: the generated cover and hook layer (Words and Cover accepted), and one
// take per clip in order. Video is left to review. Used once, 5 Dec, for the first real run, whose tab was lost.
export type LiveResults = { cover: { url: string; id: string }; hook: { url: string; look: string }; takes: LiveTake[] };
export function withLiveResults(r: Reel, res: LiveResults): Reel {
  const at = new Date().toISOString();
  let x: Reel = {
    ...r,
    cover: {
      ...r.cover,
      source: "generate",
      generated: 1,
      generatedUrls: { 1: res.cover.url },
      generatedIds: { 1: res.cover.id },
      hook: { ...r.cover.hook, source: "generate", look: res.hook.look, made: 1, current: 1, versions: [{ n: 1, look: res.hook.look, picture: "generated:1", url: res.hook.url }] },
      saves: [{ picture: "generated:1", look: 1, hookUpload: null, at }],
    },
  };
  x = acceptAll(x, ["words", "frame"], { words: 1, frame: 1 });
  const withTakes: Reel = { ...x, video: { ...x.video, clips: x.video.clips.map((k, i) => (res.takes[i] ? { ...k, working: false, takes: 1, liveTakes: { 1: res.takes[i] }, madeWith: clipValues(x, k) } : k)) } };
  x = { ...withTakes, video: { ...withTakes.video, clips: withTakes.video.clips.map((k) => (k.takes ? { ...k, madeFrame: picksKey(withTakes, k) } : k)) } };
  const made = res.takes.length;
  return { ...x, updatedAt: at, steps: { ...x.steps, video: { ...x.steps.video, working: false, made, madeWith: valuesOf(x, "video"), madeBasis: basisNow(x, "video"), accepted: null } } };
}

// ---- Images used as they are ----

// Every photo that can be the cover, or a clip's start or end, as it is: the Profile's people and objects, then this
// reel's uploads.
export function framePhotos(r: Reel, c: Client): RefPhoto[] {
  return [
    ...mentionables(c).flatMap((m) => m.photos.map((photo) => ({ photo, owner: m.name }))),
    ...r.uploads.map((photo) => ({ photo, owner: "Uploaded for this reel" })),
  ];
}
