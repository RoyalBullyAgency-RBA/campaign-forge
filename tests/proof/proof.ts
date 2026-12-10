// The proof rules. A journey is a browser test; a screen is a page of the app. Every journey runs,
// passes and leaves a screenshot, and every screen is in some passed journey's screenshots, or the
// check fails. reporter.ts writes what a run left as .proof/proof.json, and check.ts holds it to
// these rules.
import { z } from "zod";

/** The folder the journeys leave their screenshots and proof.json in. CI uploads it as `proof`. */
export const PROOF_DIR = ".proof";

/** One screenshot: its name, its file from PROOF_DIR, and the page's path when it was taken. */
export const Shot = z.object({ name: z.string(), file: z.string(), screen: z.string() });
export type Shot = z.infer<typeof Shot>;

export const Proof = z.object({
  journeys: z.array(
    z.object({ title: z.string(), file: z.string(), status: z.string(), shots: z.array(Shot) }),
  ),
});
export type Proof = z.infer<typeof Proof>;

export type Screen = {
  /** The page's path as the router writes it: /clients/$clientId, /files/$, /posts/{-$tag}. */
  path: string;
  /** The route file that renders it. */
  file: string;
};

/** A route file, by its path under src/routes, and what it holds. */
export type RouteFile = { file: string; text: string };

const EXTENSION = /\.tsx?$/;
const parts = (file: string) => file.replace(EXTENSION, "").split(/[/.]/);

/**
 * The screens a set of route files renders. A screen is a file that names a `component` and
 * isn't a layout: a file or folder whose name starts with `_` has no path of its own, a
 * `route.tsx` with routes beside it wraps them, and TanStack Router skips one starting with `-`.
 */
export function screensOf(files: RouteFile[]): Screen[] {
  const routes = files.filter(
    ({ file }) =>
      EXTENSION.test(file) &&
      !/\.(test|spec)\.tsx?$/.test(file) &&
      !file.split("/").some((part) => part.startsWith("-")),
  );
  return routes.flatMap(({ file, text }) => {
    const named = parts(file);
    const last = named.at(-1) ?? "";
    if (last.startsWith("_") || !/\bcomponent\s*:/.test(text)) return [];
    if (last === "route") {
      const folder = file.slice(0, file.lastIndexOf("/") + 1);
      if (routes.some((other) => other.file !== file && other.file.startsWith(folder))) return [];
    }
    const path = named
      .filter((part) => !part.startsWith("_") && part !== "index" && part !== "route")
      .filter((part) => !/^\(.*\)$/.test(part))
      .map((part) => part.replace(/_$/, ""));
    return [{ path: `/${path.join("/")}`, file: `src/routes/${file}` }];
  });
}

/** Whether these parts of a page's path fit these parts of a screen's. */
function fits(want: string[], got: string[]): boolean {
  const [head, ...rest] = want;
  if (head === undefined) return got.length === 0;
  if (head === "$") return true;
  if (/^\{-\$.+\}$/.test(head))
    return fits(rest, got) || (got.length > 0 && fits(rest, got.slice(1)));
  if (got.length === 0) return false;
  return (head.startsWith("$") || head === got[0]) && fits(rest, got.slice(1));
}

/** Whether a page's path is this screen. `$name` stands for one part, a bare `$` for the rest. */
export function onScreen(screen: string, path: string): boolean {
  const split = (text: string) => text.split("/").filter(Boolean);
  return fits(split(screen), split(path));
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
