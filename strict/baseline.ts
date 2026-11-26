// The baseline holds the ESLint problems that may stay, as counts per file and rule.
// It is compared with the default branch here, so that no commit can raise a count.
import { mkdtempSync, realpathSync, rmSync, writeFileSync } from "node:fs";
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
  /** Undefined when the default branch has no baseline: the first landing. */
  limits: Counts | undefined;
  /** The default branch has commits that this branch has not merged. */
  behind: boolean;
  /** Old path to new path, from the merge base to the files on disk. */
  renamed: Map<string, string>;
  /** Old path to new path, since the merge base and for every entry whose path is gone, to the files on disk. */
  unrecorded: Map<string, string>;
}

export const baselinePath = "strict/eslint-baseline.json";
export const pruneCommand = "pnpm strict:prune";
export const mergeFirst = "this branch is behind the default branch: run git merge origin/main first";
const defaultBranch = "refs/remotes/origin/main";

/** Inline suppressions are never allowed. */
function isNeverAllowed(rule: string): boolean {
  return rule === "no-warning-comments" || rule === "@typescript-eslint/ban-ts-comment";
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

/** Entries for what the baseline may not hold at all. */
export function neverAllowedCounts(baseline: Counts): Excess[] {
  return [...baseline].flatMap(([file, rules]) =>
    [...rules]
      .filter(([rule]) => isNeverAllowed(rule))
      .map(([rule, actual]) => ({ file, rule, allowed: 0, actual })),
  );
}

/** Where the baseline has more than the default branch allows. On the first landing nothing is. */
export function raisedCounts(baseline: Counts, limits: Counts | undefined): Excess[] {
  if (limits === undefined) return [];
  return [...baseline].flatMap(([file, rules]) =>
    [...rules]
      .map(([rule, actual]) => ({ file, rule, allowed: limits.get(file)?.get(rule) ?? 0, actual }))
      .filter(({ allowed, actual }) => actual > allowed),
  );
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

/** Last, and short, so that the end of the output always has the counts. */
export function printExcess(title: string, excesses: Excess[], limit: number): void {
  if (excesses.length === 0) return;
  const shown = excesses.slice(0, limit);
  console.log(`
${title}`);
  for (const { file, rule, allowed, actual } of shown) {
    console.log(`${file}  ${rule}  allowed ${String(allowed)}  actual ${String(actual)}`);
  }
  if (excesses.length > shown.length) console.log(`and ${String(excesses.length - shown.length)} more`);
}

/** Prints the lists in at most 60 lines, the counts that exceed the baseline last. */
export function printBaseline(
  { neverAllowed, stale, raised, exceeded }: Record<"neverAllowed" | "stale" | "raised" | "exceeded", Excess[]>,
  behind = false,
): void {
  printExcess(`Fewer problems than the baseline allows: run ${pruneCommand}`, stale, 8);
  printExcess("Never allowed in the baseline", neverAllowed, 5);
  printExcess(`Baseline raised above what the default branch allows${behind ? `; ${mergeFirst}` : ""}`, raised, 10);
  printExcess("More problems than the baseline allows", exceeded, 25);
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

/**
 * The files on disk as a git tree, committed or not. It starts from HEAD's tree, so that a tracked file that matches
 * .gitignore stays in it. Untracked ignored files are left out.
 */
async function writeDiskTree(): Promise<string> {
  const directory = mkdtempSync(join(tmpdir(), "strict-"));
  const index = join(directory, "index");
  const gone = join(directory, "gone");
  try {
    await git(["read-tree", "HEAD"], index);
    // Where only the case changed, git would keep the old path on Windows and macOS.
    const paths = (await git(["ls-files", "-z"], index)).split("\0").filter((path) => path !== "" && !isPresent(path));
    if (paths.length > 0) {
      writeFileSync(gone, paths.join("\0"));
      await git(["--literal-pathspecs", "rm", "-q", "--cached", `--pathspec-from-file=${gone}`, "--pathspec-file-nul"], index);
    }
    await git(["add", "--all"], index);
    return (await git(["write-tree"], index)).trim();
  } finally {
    rmSync(directory, { recursive: true });
  }
}

/**
 * Old paths with their new path. Breaking finds a renamed file whose old path was taken by another, which git calls a
 * copy. A file that keeps its path has none, whether it was copied or rewritten.
 */
async function renames(from: string, to: string): Promise<Map<string, string>> {
  const output = await git([
    ...["diff-tree", "-r", "-z", "--name-status", "--diff-filter=RC", "--break-rewrites", "--find-renames=50%", "-l0"],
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

/**
 * A renamed file takes its entry, or none, to its new path. The entry left there belonged to the file it replaced.
 */
export function move(counts: Counts, moves: Map<string, string>): Counts {
  const targets = new Set(moves.values());
  const moved: Counts = new Map();
  const kept: Counts = new Map();
  for (const [file, rules] of counts) {
    const target = moves.get(file);
    if (target !== undefined) moved.set(target, rules);
    else if (!targets.has(file)) kept.set(file, rules);
  }
  return new Map([...kept, ...moved]);
}

/**
 * The baseline entries that move with renamed files: those whose path is gone or holds more than it may, and the
 * entries in their way. The same moves for the check and for the prune.
 */
export function renameMoves(baseline: Counts, limits: Counts | undefined, renamed: Map<string, string>): Map<string, string> {
  // An entry at a path still in use, within what it may have, is that of the file now there.
  const raisedFiles = new Set(raisedCounts(baseline, limits).map(({ file }) => file));
  const queue = [...baseline.keys()].filter((file) => !isPresent(file) || raisedFiles.has(file));
  const moves = new Map<string, string>();
  for (const file of queue) {
    const target = renamed.get(file);
    if (target === undefined || moves.has(file)) continue;
    moves.set(file, target);
    // The entry in the way moves on too.
    if (baseline.has(target)) queue.push(target);
  }
  return moves;
}

/**
 * The baseline with renamed files' entries moved. ESLint gets `allowed`, where each moved entry is no higher than the
 * default branch allows; a raise is found in `moved`, which is not capped.
 */
export function withRenames(baseline: Counts, { limits, unrecorded }: Comparison): { moved: Counts; allowed: Counts } {
  const moves = renameMoves(baseline, limits, unrecorded);
  const moved = move(baseline, moves);
  if (limits === undefined) return { moved, allowed: moved };
  const allowed = new Map(moved);
  for (const file of moves.values()) {
    const rules = new Map(allowed.get(file));
    for (const [rule, count] of rules) {
      const most = limits.get(file)?.get(rule) ?? 0;
      if (most === 0) rules.delete(rule);
      else rules.set(rule, Math.min(count, most));
    }
    if (rules.size > 0) allowed.set(file, rules);
    else allowed.delete(file);
  }
  return { moved, allowed };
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

async function committedBaseline(commit: string): Promise<Counts | undefined> {
  if ((await git(["ls-tree", commit, "--", baselinePath])) === "") return undefined;
  return parseBaseline(await git(["show", `${commit}:${baselinePath}`]), `${baselinePath} at ${commit}`);
}

/** The paths in a tree. */
async function pathsIn(tree: string): Promise<Set<string>> {
  return new Set((await git(["ls-tree", "-r", "-z", "--name-only", tree])).split("\0").filter((path) => path !== ""));
}

/** The newest commit in `history` that has `path`, or undefined when none does. */
async function lastWith(path: string, history: string, paths: Set<string>): Promise<string | undefined> {
  if (paths.has(path)) return history;
  const [last] = lines(await git(["--literal-pathspecs", "rev-list", "-1", history, "--", path]));
  if (last === undefined) return undefined;
  // The commit that took the path away; a parent that has it.
  const [, ...parents] = (await git(["rev-list", "-1", "--parents", last])).trim().split(" ");
  for (const parent of parents) {
    if ((await git(["--literal-pathspecs", "ls-tree", parent, "--", path])) !== "") return parent;
  }
  return undefined;
}

/**
 * Where the files of the entries whose path is not in `tree` went, as git's history from `history` shows it, with the
 * entries in their way. The same on every checkout, however many commits wrote the baseline since.
 */
async function located(counts: Counts, history: string, tree: string): Promise<Map<string, string>> {
  const inTree = await pathsIn(tree);
  const inHistory = await pathsIn(history);
  const diffs = new Map<string, Map<string, string>>();
  const found = new Map<string, string>();
  for (const file of counts.keys()) {
    if (inTree.has(file) || found.has(file)) continue;
    const from = await lastWith(file, history, inHistory);
    if (from === undefined) continue;
    let diff = diffs.get(from);
    if (diff === undefined) {
      diff = await renames(from, tree);
      diffs.set(from, diff);
    }
    // The entry in the way moves on too.
    let path: string | undefined = file;
    while (path !== undefined && !found.has(path)) {
      const target = diff.get(path);
      if (target === undefined) break;
      found.set(path, target);
      path = counts.has(target) ? target : undefined;
    }
  }
  return found;
}

/** The baseline at `commit`, at the paths it has there: a renamed file whose entry was not moved takes it. */
async function recordedAt(commit: string): Promise<Counts | undefined> {
  const counts = await committedBaseline(commit);
  if (counts === undefined) return undefined;
  return move(counts, await located(counts, commit, commit));
}

/** What the tip may have. Its first parent shows a raise that was pushed straight to the default branch. */
async function lowestAtTip(main: string): Promise<Counts | undefined> {
  const limits = await recordedAt(main);
  const [, parent] = (await git(["rev-list", "-1", "--parents", main])).trim().split(" ");
  if (parent === undefined) return limits;
  const before = await committedBaseline(parent);
  if (before === undefined) return limits;
  return lowest(limits ?? new Map<string, Map<string, number>>(), move(before, await located(before, main, main)));
}

/** Compares with the local tip of the default branch, whatever this branch builds on. Throws when that cannot be read. */
export async function compareWithDefaultBranch(baseline: Counts): Promise<Comparison> {
  if ((await git(["rev-parse", "--show-prefix"])).trim() !== "") throw new Error("this is not the root of a git repo");
  if ((await git(["rev-parse", "--is-shallow-repository"])).trim() !== "false") {
    throw new Error("this clone is shallow, so the default branch cannot be read; run: git fetch --unshallow");
  }
  if (lines(await git(["for-each-ref", "--format=%(refname)", defaultBranch])).length === 0) {
    throw new Error(`${defaultBranch} is missing; run: git fetch origin +main:${defaultBranch}`);
  }
  const head = (await git(["rev-parse", "HEAD"])).trim();
  const main = (await git(["rev-parse", defaultBranch])).trim();
  const [base, ...otherBases] = lines(await git(["merge-base", "--all", head, main]));
  if (base === undefined || otherBases.length > 0) {
    throw new Error("this branch and the default branch do not have one common base; run: git merge origin/main");
  }
  const disk = await writeDiskTree();
  const renamed = await renames(base, disk);
  // Also a rename that landed unpruned, before the base.
  const unrecorded = new Map([...renamed, ...(await located(baseline, head, disk))]);

  let limits = head === main ? await lowestAtTip(main) : await recordedAt(main);
  if (limits !== undefined) {
    // Through the base, so that a file this branch renamed cannot pair with one the default branch deleted.
    const toBase = new Map([...(await renames(base, main))].map(([before, after]) => [after, before]));
    limits = move(move(limits, toBase), renamed);
  }
  return { limits, behind: base !== main, renamed, unrecorded };
}
