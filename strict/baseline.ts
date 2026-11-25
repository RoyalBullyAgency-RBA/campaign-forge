// The baseline holds the ESLint problems that may stay, as counts per file and rule.
// It is compared with the default branch here, so that no commit can raise a count.
import { mkdtempSync, realpathSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { FileResult } from "./eslint.ts";
import { failure, readIfPresent, root, run } from "./process.ts";

export type Counts = Map<string, Map<string, number>>;

export interface Excess {
  file: string;
  rule: string;
  allowed: number;
  actual: number;
}

interface Comparison {
  /** Undefined when the default branch has never had a baseline. */
  limits: Counts | undefined;
  /** For a path that is gone, the path its file was renamed to. */
  renamed: (path: string) => string | undefined;
}

export const baselinePath = "strict/eslint-baseline.json";
export const pruneCommand = "pnpm strict:prune";
const defaultBranch = "refs/remotes/origin/main";

/** Inline suppressions are never allowed, and unhandled promises in edge functions are fixed. */
function isNeverAllowed(file: string, rule: string): boolean {
  return (
    rule === "no-warning-comments" ||
    rule === "@typescript-eslint/ban-ts-comment" ||
    (file.startsWith("supabase/functions/") && /^@typescript-eslint\/no-(floating|misused)-promises$/.test(rule))
  );
}

function entriesOf(value: unknown, source: string): [string, unknown][] {
  if (typeof value !== "object" || value === null || Array.isArray(value)) throw new Error(`${source} is not an object`);
  return Object.entries(value);
}

function parseBaseline(json: string, source: string): Counts {
  const counts: Counts = new Map();
  for (const [file, rules] of entriesOf(JSON.parse(json), source)) {
    const perRule = new Map<string, number>();
    for (const [rule, entry] of entriesOf(rules, `${source}: ${file}`)) {
      const count = new Map(entriesOf(entry, `${source}: ${rule} in ${file}`)).get("count");
      if (typeof count !== "number" || !Number.isInteger(count) || count < 1) {
        throw new Error(`${source}: the count of ${rule} in ${file} is not a whole number above 0`);
      }
      perRule.set(rule, count);
    }
    counts.set(file, perRule);
  }
  return counts;
}

export function readBaseline(): Counts {
  const json = readIfPresent(join(root, baselinePath));
  if (json === undefined) throw new Error(`${baselinePath} is missing`);
  return parseBaseline(json, baselinePath);
}

export function formatBaseline(counts: Counts): string {
  const files = [...counts].map(([file, rules]): [string, unknown] => [
    file,
    Object.fromEntries([...rules].map(([rule, count]) => [rule, { count }])),
  ]);
  return `${JSON.stringify(Object.fromEntries(files), null, 2)}\n`;
}

/** Where the baseline has more than it may. */
export function raisedCounts(baseline: Counts, limits: Counts | undefined): Excess[] {
  const raised: Excess[] = [];
  for (const [file, rules] of baseline) {
    for (const [rule, actual] of rules) {
      const limit = limits === undefined ? actual : (limits.get(file)?.get(rule) ?? 0);
      const allowed = isNeverAllowed(file, rule) ? 0 : limit;
      if (actual > allowed) raised.push({ file, rule, allowed, actual });
    }
  }
  return raised;
}

/** Where ESLint finds more than the baseline has. */
export function exceededCounts(baseline: Counts, results: FileResult[]): Excess[] {
  return results.flatMap(({ file, counts }) =>
    [...counts]
      .map(([rule, actual]) => ({ file, rule, allowed: baseline.get(file)?.get(rule) ?? 0, actual }))
      .filter(({ allowed, actual }) => actual > allowed),
  );
}

/** Where the baseline has more than ESLint finds. */
export function staleCounts(baseline: Counts, results: FileResult[]): Excess[] {
  const byFile = new Map(results.map((result) => [result.file, result]));
  const stale: Excess[] = [];
  for (const [file, rules] of baseline) {
    const result = byFile.get(file);
    if (result?.unreadable) continue;
    for (const [rule, allowed] of rules) {
      const actual = result?.counts.get(rule) ?? 0;
      if (actual < allowed) stale.push({ file, rule, allowed, actual });
    }
  }
  return stale;
}

/** False for a path that differs only in case, which Windows and macOS would open. */
export function isPresent(path: string): boolean {
  try {
    return realpathSync.native(join(root, path)) === join(realpathSync.native(root), path);
  } catch {
    return false;
  }
}

/** Without the GIT_ variables, which can point git at another repo. */
async function git(args: string[], index?: string): Promise<string> {
  const env = Object.fromEntries(Object.entries(process.env).filter(([name]) => !/^git_/i.test(name)));
  if (index !== undefined) env.GIT_INDEX_FILE = index;
  const output = await run("git", args, env);
  if (output.status !== 0) throw new Error(`git ${args.join(" ")}: ${failure(output).message}`);
  return output.stdout;
}

const lines = (text: string) => text.split("\n").filter((line) => line !== "");

/** The files on disk as a git tree: committed or not, tracked or not, but never ignored ones. */
async function writeDiskTree(): Promise<string> {
  const directory = mkdtempSync(join(tmpdir(), "strict-"));
  const index = join(directory, "index");
  try {
    await git(["add", "--all"], index);
    return (await git(["write-tree"], index)).trim();
  } finally {
    rmSync(directory, { recursive: true });
  }
}

/** Every file that is in `from` and not in `to`, with its new path in `to`. A copy is not a rename. */
async function renames(from: string, to: string): Promise<Map<string, string>> {
  const output = await git([
    ...["diff-tree", "-r", "-z", "--name-status", "--diff-filter=R", "--find-renames=50%", "-l0"],
    ...[from, to],
  ]);
  const fields = output.split("\0");
  const found = new Map<string, string>();
  for (let index = 0; index + 2 < fields.length; index += 3) {
    const [, before, after] = fields.slice(index, index + 3);
    if (before !== undefined && after !== undefined) found.set(before, after);
  }
  return found;
}

function move(counts: Counts, moves: Map<string, string>): Counts {
  return new Map([...counts].map(([file, rules]) => [moves.get(file) ?? file, rules]));
}

function lowest(a: Counts, b: Counts): Counts {
  const counts: Counts = new Map();
  for (const [file, rules] of a) {
    const perRule = new Map<string, number>();
    for (const [rule, count] of rules) {
      const other = b.get(file)?.get(rule);
      if (other !== undefined) perRule.set(rule, Math.min(count, other));
    }
    counts.set(file, perRule);
  }
  return counts;
}

/** The commits that changed the baseline, oldest first. */
async function baselineChanges(commit: string): Promise<string[]> {
  return lines(await git(["rev-list", "--first-parent", "--reverse", commit, "--", baselinePath]));
}

/** A deleted baseline allows nothing. */
async function committedBaseline(commit: string): Promise<Counts> {
  if ((await git(["ls-tree", commit, "--", baselinePath])) === "") return new Map();
  return parseBaseline(await git(["show", `${commit}:${baselinePath}`]), `${baselinePath} at ${commit}`);
}

/** The lowest each count has been in `changes`, oldest first, under the paths on disk. */
async function lowestSince(changes: string[], base: string, disk: string): Promise<Counts> {
  let limits: Counts = new Map();
  let previous: string | undefined;
  for (const change of changes) {
    const counts = await committedBaseline(change);
    limits = previous === undefined ? counts : lowest(counts, move(limits, await renames(previous, change)));
    previous = change;
  }
  if (previous !== undefined) limits = move(limits, await renames(previous, base));
  const toDisk = await renames(base, disk);
  return move(limits, new Map([...toDisk].filter(([from]) => !isPresent(from))));
}

/** Compares with the default branch this commit builds on. Throws when that cannot be read. */
export async function compareWithDefaultBranch(): Promise<Comparison> {
  if ((await git(["rev-parse", "--show-prefix"])).trim() !== "") throw new Error("this is not the root of a git repo");
  if ((await git(["rev-parse", "--is-shallow-repository"])).trim() !== "false") {
    throw new Error("this clone is shallow, so the default branch cannot be read; run: git fetch --unshallow");
  }
  if (lines(await git(["for-each-ref", "--format=%(refname)", defaultBranch])).length === 0) {
    throw new Error(`${defaultBranch} is missing; run: git fetch origin +main:${defaultBranch}`);
  }
  const head = (await git(["rev-parse", "HEAD"])).trim();
  const bases = lines(await git(["merge-base", "--all", "HEAD", defaultBranch]));
  const disk = await writeDiskTree();

  let limits: Counts | undefined;
  for (const base of bases) {
    const changes = await baselineChanges(base);
    if (changes.length === 0) continue;
    // On the default branch itself, the base already holds a raise that was pushed directly.
    const relevant = base === head ? changes : changes.slice(-1);
    const found = await lowestSince(relevant, base, disk);
    limits = limits === undefined ? found : lowest(limits, found);
  }
  if (limits === undefined && (await baselineChanges(defaultBranch)).length > 0) {
    throw new Error("the default branch has a baseline that this branch does not build on; merge the default branch");
  }

  // The baseline's own last change finds a rename that was pushed before its entry was moved.
  const starts = new Set([head, ...bases, ...(await baselineChanges(head)).slice(-1)]);
  const toDisk = await Promise.all([...starts].map((start) => renames(start, disk)));
  return {
    limits,
    renamed: (path) => toDisk.map((moves) => moves.get(path)).find((target) => target !== undefined),
  };
}
