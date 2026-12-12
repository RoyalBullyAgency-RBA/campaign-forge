// A reel and its five steps, worked out from what was saved: which step it's at, how each step
// stands, what the reels list says about it, and whether what's on a step is a draft. Nothing here
// is remembered: each answer comes from the steps as saved, so no screen has to keep it.
import { z } from "zod";

import { HOOK, NO_HOOK, sameHook, type Hook } from "./hook-layer";

/** The five steps, in the order a reel goes through them. */
export const STEPS = ["words", "cover", "video", "overlay", "finish"] as const;

export type StepKey = (typeof STEPS)[number];

/** A step's name, as the app shows it. */
export const STEP_TITLE: Record<StepKey, string> = {
  words: "Words",
  cover: "Cover",
  video: "Video",
  overlay: "Overlay",
  finish: "Finish",
};

/**
 * How a step stands: not reached until the steps before it are done, to do until it's saved, and
 * done once it is. Finish has nothing of its own to save, so it's done once it's reached.
 */
export type StepView = "locked" | "todo" | "done";

/** A step's standing, in the words a reel's page and the reels list use. */
export const VIEW_LABEL: Record<StepView, string> = {
  locked: "Not reached",
  todo: "To do",
  done: "Done",
};

/** Whether each step has been saved. */
export type SavedSteps = Record<StepKey, boolean>;

/** How `step` stands, from which steps were saved. */
export function viewOf(saved: SavedSteps, step: StepKey): StepView {
  const at = STEPS.indexOf(step);
  if (STEPS.slice(0, at).some((before) => viewOf(saved, before) !== "done")) return "locked";
  if (step === "finish" || saved[step]) return "done";
  return "todo";
}

/** Whether every step is done. */
export const isFinished = (saved: SavedSteps): boolean =>
  STEPS.every((step) => viewOf(saved, step) === "done");

/** The step a reel is at: the first that isn't done, or Finish once every one is. */
export function currentStep(saved: SavedSteps): StepKey {
  return STEPS.find((step) => viewOf(saved, step) !== "done") ?? "finish";
}

/**
 * The step a reel's page opens on when `asked` for one by its address (`?step=video`): that one if
 * it's been reached, and where the reel is otherwise, so a step not reached yet can't be opened.
 */
export const openStep = (saved: SavedSteps, asked: StepKey | undefined): StepKey =>
  asked && viewOf(saved, asked) !== "locked" ? asked : currentStep(saved);

/** A reel page's address after its path: which step it asks for, if any. Anything else is none. */
export const STEP_SEARCH = z.object({ step: z.enum(STEPS).optional().catch(undefined) });

/** Where a reel is, as the reels list says it: "Step 2 of 5: Cover, to do", or "Finished". */
export function whereItIs(saved: SavedSteps): string {
  if (isFinished(saved)) return "Finished";
  const step = currentStep(saved);
  return `Step ${STEPS.indexOf(step) + 1} of ${STEPS.length}: ${STEP_TITLE[step]}, ${VIEW_LABEL[
    viewOf(saved, step)
  ].toLowerCase()}`;
}

/** The longest each of a reel's words is, as the database holds them. */
export const WORDS_LENGTH = { title: 120, hook: 200, caption: 2200 } as const;

/**
 * A reel's words: its title, which only names it in the app, its hook, written on the cover, and
 * its post caption, which isn't in the video: it's copied in Finish and pasted when posting.
 */
export type Words = { title: string; hook: string; caption: string };

/** Words as a save sends them: each there, not blank, and not too long once trimmed. */
export const WORDS = z.object({
  title: z.string().trim().min(1).max(WORDS_LENGTH.title),
  hook: z.string().trim().min(1).max(WORDS_LENGTH.hook),
  caption: z.string().trim().min(1).max(WORDS_LENGTH.caption),
});

/** No words yet: a new reel's Words step. */
export const NO_WORDS: Words = { title: "", hook: "", caption: "" };

/** What names a reel in the app: its saved title, or "Untitled reel" until it has one. */
export const reelTitle = (words: Words | null): string => words?.title.trim() || "Untitled reel";

/** Each of the words a person reads them by. */
const WORD_NAME: Record<keyof Words, string> = {
  title: "title",
  hook: "hook",
  caption: "post caption",
};

/** What the words still need before they can be saved, as "Needs the hook and post caption.", or null. */
export function wordsMissing(words: Words): string | null {
  const missing = (["title", "hook", "caption"] as const)
    .filter((key) => words[key].trim() === "")
    .map((key) => WORD_NAME[key]);
  if (missing.length === 0) return null;
  const last = missing.pop();
  return `Needs the ${missing.length > 0 ? `${missing.join(", ")} and ` : ""}${last ?? ""}.`;
}

/**
 * Whether the words on the step are a draft: different from what was saved. Typed and typed back
 * is the same words, so it's no draft.
 */
export const wordsDrafted = (shown: Words, saved: Words): boolean =>
  shown.title !== saved.title || shown.hook !== saved.hook || shown.caption !== saved.caption;

/**
 * Where a cover's picture is from: one of the client's Profile photos, by its file in the photos
 * bucket, an image uploaded for this reel only, or a picture generated for it, each by its file
 * under the reel.
 */
export type PictureRef = { from: "profile" | "upload" | "generated"; file: string };

/**
 * How the picture sits in the 9:16 frame: the point of it kept in the middle, x and y from 0 to
 * 100, and its zoom, from 1, filling the frame, to 3.
 */
export type Crop = { x: number; y: number; zoom: number };

/** A picture as it's first put in the frame: centred and filling it. */
export const NO_CROP: Crop = { x: 50, y: 50, zoom: 1 };

/** The least and most a picture is zoomed. */
export const ZOOM = { least: 1, most: 3 } as const;

const clamp = (value: number, least: number, most: number) =>
  Math.min(most, Math.max(least, value));

/** A zoom kept inside its range, to two places. */
export const zoomed = (zoom: number): number =>
  Math.round(clamp(zoom, ZOOM.least, ZOOM.most) * 100) / 100;

/**
 * The crop after the picture is dragged by dx and dy, as parts of the frame's width: the point kept
 * in the middle moves the other way, less the more it's zoomed in, and stays on the picture.
 */
export function dragged(from: Crop, dx: number, dy: number): Crop {
  const move = 140 / from.zoom;
  return {
    ...from,
    x: Math.round(clamp(from.x - dx * move, 0, 100)),
    y: Math.round(clamp(from.y - dy * move, 0, 100)),
  };
}

/**
 * A reel's cover as its step holds it: the picture, or none picked yet, how it sits, and the hook
 * laid on top of it.
 */
export type Cover = { picture: PictureRef | null; crop: Crop; hook: Hook };

/** No cover yet: a reel's Cover step before anything's picked, with a new hook. */
export const NO_COVER: Cover = { picture: null, crop: NO_CROP, hook: NO_HOOK };

/** A cover as a save sends it: a picture, a crop inside its ranges, and the hook. */
export const COVER = z.object({
  picture: z.object({
    from: z.enum(["profile", "upload", "generated"]),
    file: z.string().min(1).max(300),
  }),
  crop: z.object({
    x: z.number().min(0).max(100),
    y: z.number().min(0).max(100),
    zoom: z.number().min(ZOOM.least).max(ZOOM.most),
  }),
  hook: HOOK,
});

/** Whether two pictures are the same one. */
export const samePicture = (one: PictureRef | null, other: PictureRef | null): boolean =>
  one === other ||
  (one !== null && other !== null && one.from === other.from && one.file === other.file);

/**
 * Whether the cover on the step is a draft: another picture, the same one sitting otherwise, or
 * the hook changed in any way, than what was saved. Moved and moved back is the same cover, so it's
 * no draft.
 */
export const coverDrafted = (shown: Cover, saved: Cover): boolean =>
  !samePicture(shown.picture, saved.picture) ||
  shown.crop.x !== saved.crop.x ||
  shown.crop.y !== saved.crop.y ||
  shown.crop.zoom !== saved.crop.zoom ||
  !sameHook(shown.hook, saved.hook);

/** What the cover still needs before it can be saved, or null. */
export const coverMissing = (cover: Cover): string | null =>
  cover.picture ? null : "Needs a picture.";

/** Who an image a reel uploaded belongs to, as Whose photos names them. */
export const UPLOADED = "Uploaded for this reel";

/** Who a picture generated for a reel belongs to, as its History tile names it. */
export const GENERATED = "Generated";

/** A picture generated for a reel, as it's named: the first made is Picture v1. */
export const generatedName = (index: number): string => `Picture v${index + 1}`;

/** Lettering generated for a reel's hook, as it's named: the first made is Look 1. */
export const hookLookName = (index: number): string => `Look ${index + 1}`;

/** A picture a reel's cover was saved with, as it sat when the cover was last saved with it. */
export type CoverSave = { picture: PictureRef; crop: Crop; savedAt: string };

/** What a picture in a cover's History is there for: generated for the reel, saved in its cover, or both. */
export type HistoryTag = "Generated" | "Saved" | "Generated · saved";

/**
 * A picture in a cover's History, as one click puts it back in use: where it's from, how it sits
 * (as it was last saved, or centred and filling the frame if it never was), and why it's there.
 */
export type HistoryEntry = { picture: PictureRef; crop: Crop; tag: HistoryTag };

/**
 * A cover's History: every picture generated for the reel, and every picture its cover was saved
 * with, once each, the latest made or saved first. Nothing else is in it, so a picture only
 * clicked on and never saved leaves no trace.
 */
export function coverHistory(
  made: { file: string; madeAt: string }[],
  saves: CoverSave[],
): HistoryEntry[] {
  const entries: (HistoryEntry & { at: number })[] = [];
  for (const one of made) {
    const picture: PictureRef = { from: "generated", file: one.file };
    const saved = saves.find((save) => samePicture(save.picture, picture));
    entries.push({
      picture,
      crop: saved?.crop ?? NO_CROP,
      tag: saved ? "Generated · saved" : "Generated",
      at: Math.max(Date.parse(one.madeAt), saved ? Date.parse(saved.savedAt) : 0),
    });
  }
  for (const save of saves) {
    if (entries.some((entry) => samePicture(entry.picture, save.picture))) continue;
    entries.push({
      picture: save.picture,
      crop: save.crop,
      tag: "Saved",
      at: Date.parse(save.savedAt),
    });
  }
  return entries
    .sort((one, other) => other.at - one.at)
    .map(({ picture, crop, tag }) => ({ picture, crop, tag }));
}
