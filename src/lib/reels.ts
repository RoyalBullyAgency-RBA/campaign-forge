// A reel and its five steps, worked out from what was saved: which step it's at, how each step
// stands, what the reels list says about it, and whether what's on a step is a draft. Nothing here
// is remembered: each answer comes from the steps as saved, so no screen has to keep it.
import { z } from "zod";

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
