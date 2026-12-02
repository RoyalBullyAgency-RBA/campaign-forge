// The fake run's specs as parts of the check, one per spec, each reading what e2e/spec-map.ts says it covers.
import { readFileSync } from "node:fs";
import { join, posix } from "node:path";
import { gitOutput, type Part } from "./passes.ts";

/** e2e/spec-map.ts. An entry is a file, or a folder that ends in `/`, and counts with everything it imports. */
export interface SpecMap {
  /** What every spec reads: a change to any of these, or to anything they import short of a page, runs every spec. */
  shared: string[];
  /** Each spec the check runs, by its path, and the app source it covers. Its own imports count without being listed. */
  specs: Record<`e2e/${string}.spec.ts`, `src/${string}`[]>;
}

/** The specs `bun run test:e2e` runs: playwright.config.ts leaves out the signed-in ones. */
const runsInFakeRun = (path: string) => /^e2e\/[^/]+\.spec\.ts$/.test(path) && !path.endsWith("signed-in.spec.ts");

/** Read by no spec in the fake run: other runners' tests and the signed-in run. */
const readByNoSpec = (path: string) =>
  /\.test\.tsx?$/.test(path) ||
  path.startsWith("src/test/") ||
  /^e2e\/(.*\/)?[^/]*signed-in[^/]*$/.test(path) ||
  path === "e2e/isolation/vitest.config.ts";

/** A spec the change adds or edits runs this many times before its pass is recorded, so one lucky pass isn't kept. */
export const NEW_SPEC_RUNS = 3;

/** Each path in the worktree as git would commit it: tracked and not deleted, or untracked and not ignored. */
export function worktreeFiles(root: string): string[] {
  const list = (...args: string[]) => (gitOutput(root, ["ls-files", "-z", ...args]) ?? "").split("\0").filter(Boolean);
  const deleted = new Set(list("--deleted"));
  return [...new Set([...list("--cached"), ...list("--others", "--exclude-standard")])].filter((path) => !deleted.has(path));
}

/** The files an entry of the map names: the file, or everything under a folder that ends in `/`. */
const filesOf = (entry: string, files: readonly string[]) =>
  entry.endsWith("/") ? files.filter((path) => path.startsWith(entry)) : files.filter((path) => path === entry);

/** What is wrong with the map for these files, one line each. */
export function mapProblems(map: SpecMap, files: readonly string[]): string[] {
  const mapped = new Set<string>(Object.keys(map.specs));
  const missing = files.filter((path) => runsInFakeRun(path) && !mapped.has(path)).map((path) => `${path} is not in the map`);
  const gone = [...mapped].filter((spec) => !files.includes(spec)).map((spec) => `${spec} is in the map but not a spec`);
  const entries = [...map.shared, ...Object.values(map.specs).flat()];
  const empty = [...new Set(entries)].filter((entry) => filesOf(entry, files).length === 0).map((entry) => `${entry} names no file`);
  return [...missing, ...gone, ...empty];
}

const specifiers = /(?:\bfrom|\bimport)\s*\(?\s*["']([^"']+)["']/g;
const extensions = ["", ".ts", ".tsx", ".js", ".jsx", ".d.ts", "/index.ts", "/index.tsx"];

/**
 * Everything the roots import, themselves included, by the paths in `files`: relative imports and the app's `@/`.
 * A file under `stopAt` is neither included nor followed.
 */
function importClosure(root: string, roots: Iterable<string>, files: ReadonlySet<string>, stopAt?: string): Set<string> {
  const found = new Set<string>();
  const pending = [...roots];
  for (let path = pending.pop(); path !== undefined; path = pending.pop()) {
    if (found.has(path) || (stopAt !== undefined && path.startsWith(stopAt))) continue;
    found.add(path);
    if (!/\.(tsx?|jsx?|mjs|cjs)$/.test(path)) continue;
    for (const [, specifier = ""] of readFileSync(join(root, path), "utf8").matchAll(specifiers)) {
      const bare = specifier.replace(/\?.*$/, "");
      const base = bare.startsWith("@/")
        ? `src/${bare.slice(2)}`
        : bare.startsWith(".")
          ? posix.normalize(posix.join(posix.dirname(path), bare))
          : undefined;
      if (base === undefined) continue;
      const imported = extensions.map((extension) => `${base}${extension}`).find((candidate) => files.has(candidate));
      if (imported !== undefined) pending.push(imported);
    }
  }
  return found;
}

/** The fake-run specs the branch adds or edits since it left origin/main. Without origin/main, every spec counts. */
function newOrEdited(root: string): (spec: string) => boolean {
  const main = gitOutput(root, ["rev-parse", "--verify", "--quiet", "refs/remotes/origin/main"]);
  const base = main === undefined ? undefined : gitOutput(root, ["merge-base", "HEAD", main]);
  if (base === undefined || base === "") return () => true;
  const list = (args: string[]) => (gitOutput(root, args) ?? "").split("\0").filter(Boolean);
  const changed = new Set([
    ...list(["diff", "--name-only", "--no-renames", "-z", base, "--", "e2e"]),
    ...list(["ls-files", "-z", "--others", "--exclude-standard", "--", "e2e"]),
  ]);
  return (spec) => changed.has(spec);
}

/** The fake run's specs as the check sees them in one worktree. */
export interface E2eSpecs {
  /** One part per spec of the fake run. */
  parts: Part[];
  /** What a mapped spec reads, as its part does. Undefined for a spec that always runs. */
  readsOf: (spec: string) => ((path: string) => boolean) | undefined;
  /** The files these entries, written as in the map, name, with everything they import. */
  closureOf: (entries: readonly string[]) => Set<string>;
}

/**
 * One part per spec of the fake run. A mapped spec reads its own file and imports, what the map says it covers and
 * all they import, the shared paths and what those import short of a page, and any path a spec could read that no
 * spec claims. A spec the map lacks, or whose entries name no file, runs on every check. A mapped spec in
 * `runElsewhere`, which another part runs whenever this one would, gets a part only while the branch adds or edits it,
 * to run it NEW_SPEC_RUNS times.
 */
export function e2eSpecs(
  root: string,
  map: SpecMap,
  couldRead: (path: string) => boolean,
  runElsewhere: readonly string[] = [],
): E2eSpecs {
  const files = worktreeFiles(root);
  const fileSet = new Set(files);
  const isNew = newOrEdited(root);
  const closureOf = (entries: readonly string[], stopAt?: string) =>
    importClosure(root, entries.flatMap((entry) => filesOf(entry, files)), fileSet, stopAt);
  const shared = closureOf(map.shared, "src/pages/");
  const mapped = new Map<string, string[]>(Object.entries(map.specs));
  const reads = new Map<string, Set<string>>();
  for (const [spec, entries] of mapped) {
    if (!fileSet.has(spec) || entries.some((entry) => filesOf(entry, files).length === 0)) continue;
    reads.set(spec, closureOf([spec, ...entries]));
  }
  const claimed = new Set([...shared, ...[...reads.values()].flatMap((read) => [...read])]);
  const unclaimed = new Set(files.filter((path) => couldRead(path) && !readByNoSpec(path) && !claimed.has(path)));
  const readsOf = (spec: string) => {
    const read = reads.get(spec);
    return read === undefined ? undefined : (path: string) => read.has(path) || shared.has(path) || unclaimed.has(path);
  };

  const ownPart = (spec: string) => !runElsewhere.includes(spec) || readsOf(spec) === undefined || isNew(spec);
  const parts = files.filter((spec) => runsInFakeRun(spec) && ownPart(spec)).map((spec): Part => {
    const repeat = isNew(spec) ? [`--repeat-each=${String(NEW_SPEC_RUNS)}`] : [];
    const command: Part["command"] = [
      ["bun", "run", "test:e2e:browser"],
      ["bun", "run", "test:e2e", "--forbid-only", spec, ...repeat],
    ];
    const name = `e2e ${spec.slice("e2e/".length)}`;
    const specReads = readsOf(spec);
    if (specReads === undefined) return { name, command, reads: () => true, alwaysRuns: true };
    return { name, command, reads: specReads };
  });
  return { parts, readsOf, closureOf: (entries) => closureOf(entries) };
}
