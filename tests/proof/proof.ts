// The proof rules. A journey is a browser test; a screen is a page of the app. Every journey passes
// and leaves a screenshot, and every screen is in some journey's screenshots, or the check fails.
// The reporter writes what a run left as .proof/proof.json, and check.ts holds it to these rules.
import { z } from "zod";

/** What one screenshot was of: its name, its file beside proof.json, and the page's path when it was taken. */
export const Shot = z.object({ name: z.string(), file: z.string(), screen: z.string() });
export type Shot = z.infer<typeof Shot>;

export const Proof = z.object({
  journeys: z.array(
    z.object({
      title: z.string(),
      file: z.string(),
      status: z.string(),
      shots: z.array(Shot),
    }),
  ),
});
export type Proof = z.infer<typeof Proof>;

export interface Screen {
  /** The page's path, with `$name` where a part varies: /clients/$clientId/profile. */
  path: string;
  /** The route file that renders it. */
  file: string;
}

/**
 * The screen a route file renders, or null when it renders none. `file` is its path under
 * src/routes. A screen names a `component`; a file that only redirects doesn't, and a layout
 * (its name starts with `_`) has no page of its own.
 */
export function screenOf(file: string, text: string): Screen | null {
  const parts = file.replace(/\.tsx?$/, "").split(/[/.]/);
  if (parts.at(-1)?.startsWith("_") !== false) return null;
  if (!/\bcomponent\s*:/.test(text)) return null;
  const path = parts.filter((part) => !part.startsWith("_") && part !== "index");
  return { path: `/${path.join("/")}`, file: `src/routes/${file}` };
}

/** Whether a page's path is this screen: a `$name` part stands for any one part. */
export function onScreen(screen: string, path: string): boolean {
  const want = screen.split("/").filter(Boolean);
  const got = path.split("/").filter(Boolean);
  return (
    want.length === got.length && want.every((part, at) => part.startsWith("$") || part === got[at])
  );
}

/** What the proof is missing, each line naming the fix. None when the proof is whole. */
export function problems(proof: Proof, screens: Screen[]): string[] {
  const found: string[] = [];
  if (proof.journeys.length === 0) found.push("No journey ran, so nothing is shown.");
  for (const journey of proof.journeys) {
    const where = `"${journey.title}" (${journey.file})`;
    if (journey.status !== "passed") {
      found.push(
        `A journey didn't pass: ${where} ended as ${journey.status}. Every journey runs and passes; none is skipped.`,
      );
    } else if (journey.shots.length === 0) {
      found.push(
        `A journey passed without a screenshot: ${where}. Call shot("<name>") at each step a person would look at.`,
      );
    }
  }
  const shots = proof.journeys
    .filter((journey) => journey.status === "passed")
    .flatMap((journey) => journey.shots);
  for (const screen of screens) {
    if (!shots.some((shot) => onScreen(screen.path, shot.screen))) {
      found.push(
        `No journey shows the screen ${screen.path} (${screen.file}). Take a shot on it in the journey that uses it, or write that journey.`,
      );
    }
  }
  return found;
}
