// The baseline holds the ESLint problems that may stay, as counts per file and rule.
// It is compared with the default branch here, so that no commit can raise a count.
//
// What a commit on the default branch allows is found by induction along its first-parent history: the first commit
// with a baseline allows what that baseline has, and every later commit allows what its first parent allowed, moved
// with the renames between the two, and no more than its own baseline has. The check is one more step of the same
// induction, to the files on disk. So a rename needs no edit of the baseline, before or after it lands, and no count
// can rise, on a branch or on the default branch itself.
import { mkdtempSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { failure, readIfPresent, root, run } from "./process.ts";

/** File, then rule, then count. */
export type Counts = Map<string, Map<string, number>>;

export interface Excess {
  file: string;
  rule: string;
  allowed: number;
  actual: number;
}

/** What a tool found, and the files it could not read, whose counts mean nothing. */
export interface Found {
  actual: Counts;
  unreadable: Set<string>;
}

export interface Comparison {
  /** What the default branch allows at the paths on disk. Undefined when it has no baseline: the first landing. */
  ceiling: Counts | undefined;
  /** The committed baseline, each entry at the path of the file it belongs to. */
  committed: Counts;
  /** Old path to new path, for entries whose file was renamed since the baseline recorded it. */
  unrecorded: Map<string, string>;
  /** The default branch has commits that this branch has not merged. */
  behind: boolean;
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

/** Where more is found than is allowed. */
export function exceededCounts(allowed: Counts, { actual }: Found): Excess[] {
  return [...actual].flatMap(([file, rules]) =>
    [...rules]
      .map(([rule, count]) => ({ file, rule, allowed: allowed.get(file)?.get(rule) ?? 0, actual: count }))
      .filter((excess) => excess.actual > excess.allowed),
  );
}

/** Where the baseline has more than is found. */
export function staleCounts(baseline: Counts, { actual, unreadable }: Found): Excess[] {
  const stale: Excess[] = [];
  for (const [file, rules] of baseline) {
    if (unreadable.has(file)) continue;
    for (const [rule, allowed] of rules) {
      const count = actual.get(file)?.get(rule) ?? 0;
      if (count < allowed) stale.push({ file, rule, allowed, actual: count });
    }
  }
  return stale;
}

/** The lower count of each file and rule that both have. */
function lowest(a: Counts, b: Counts): Counts {
  const counts: Counts = new Map();
  for (const [file, rules] of a) {
    const perRule = new Map<string, number>();
    for (const [rule, count] of rules) {
      const other = b.get(file)?.get(rule);
      if (other !== undefined) perRule.set(rule, Math.min(count, other));
    }
    if (perRule.size > 0) counts.set(file, perRule);
  }
  return counts;
}

/** What a tool may report: the committed counts, no higher than the default branch allows. */
export function allowedCounts(ceiling: Counts | undefined, committed: Counts): Counts {
  return ceiling === undefined ? committed : lowest(ceiling, committed);
}

/**
 * The last step of the induction, for any tool that counts problems per file and rule. `ceiling` is what the default
 * branch allows at the paths on disk, `committed` the committed counts at those paths, and `found` what the tool found.
 */
export function step(ceiling: Counts | undefined, committed: Counts, found: Found) {
  const allowed = allowedCounts(ceiling, committed);
  return {
    allowed,
    raised: raisedCounts(committed, ceiling),
    stale: staleCounts(committed, found),
    exceeded: exceededCounts(allowed, found),
  };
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

/** A committed baseline read at the paths after some renames, and the path each of its entries belongs to then. */
interface Reading {
  counts: Counts;
  /** Undefined for an entry that belongs to no file. */
  paths: Map<string, string | undefined>;
}

/**
 * Reads a committed baseline whose entries may sit at the paths before `moves` or after them. `earlier` has, for each
 * entry of the baseline before the moves, the path its file had then. An entry that is new here is at its own path.
 *
 * An entry goes along when its file is renamed, unless an entry new here is already at the new path: that one was
 * written for the file now there. An entry left at a path another file was renamed to belonged to the file that was
 * replaced, so it belongs to none once the renamed file's entry arrives. An added file at a renamed file's old path is
 * held at zero by the moved limits, so an entry left there can only be the renamed file's in any state that passes.
 */
function read(committed: Counts, moves: Map<string, string>, earlier = new Map<string, string | undefined>()): Reading {
  const from = new Map<string, string>();
  const paths = new Map<string, string | undefined>();
  for (const key of committed.keys()) {
    const path = earlier.has(key) ? earlier.get(key) : key;
    if (path === undefined) paths.set(key, undefined);
    else from.set(key, path);
  }
  const isNew = (key: string) => !earlier.has(key);
  const moving = new Set([...from].filter(([, path]) => moves.has(path)).map(([key]) => key));
  const at = (key: string): string => {
    const path = from.get(key) ?? key;
    return (moving.has(key) ? moves.get(path) : undefined) ?? path;
  };
  for (let changed = true; changed; ) {
    changed = false;
    const taken = new Set([...from.keys()].filter((key) => !moving.has(key) && isNew(key)).map(at));
    for (const key of moving) {
      if (!taken.has(at(key))) continue;
      moving.delete(key);
      changed = true;
    }
  }
  const byPath = new Map<string, string[]>();
  for (const key of from.keys()) byPath.set(at(key), [...(byPath.get(at(key)) ?? []), key]);
  const counts: Counts = new Map();
  for (const [path, keys] of byPath) {
    const arrived = keys.filter((key) => moving.has(key));
    const owners = arrived.length > 0 ? arrived : keys;
    for (const key of keys) paths.set(key, owners.includes(key) ? path : undefined);
    // Two entries for one file, which only an edit by hand makes, give the lower counts.
    const rules = owners
      .map((key): Counts => new Map([[path, committed.get(key) ?? new Map<string, number>()]]))
      .reduce((a, b) => lowest(a, b));
    for (const [file, perRule] of rules) counts.set(file, perRule);
  }
  return { counts, paths };
}

async function committedBaseline(commit: string): Promise<Counts | undefined> {
  if ((await git(["ls-tree", commit, "--", baselinePath])) === "") return undefined;
  return parseBaseline(await git(["show", `${commit}:${baselinePath}`]), `${baselinePath} at ${commit}`);
}

/** What a commit on the default branch allows, at its paths, and the path each entry of its baseline belongs to. */
type Limits = Reading;

/** The renames in one entry of `git log -z --name-status`, and whether it changed the baseline. */
function parseChanges(fields: string[]): { moves: Map<string, string>; changed: boolean } {
  const moves = new Map<string, string>();
  let changed = false;
  for (let index = 0; index < fields.length; ) {
    const status = (fields[index] ?? "").trim();
    if (status === "") {
      index += 1;
      continue;
    }
    const paired = status.startsWith("R") || status.startsWith("C");
    const [before = "", after = before] = fields.slice(index + 1, index + (paired ? 3 : 2));
    if (paired) moves.set(before, after);
    if (before === baselinePath || after === baselinePath) changed = true;
    index += paired ? 3 : 2;
  }
  return { moves, changed };
}

/**
 * The induction along the first-parent history up to `tip`. One git log finds every step's renames as `renames` does,
 * and the baseline is read only where it changed. Undefined when no commit up to `tip` has a baseline.
 */
async function limitsAt(tip: string): Promise<Limits | undefined> {
  const log = await git([
    ...["log", "--first-parent", "--diff-merges=first-parent", "--reverse", "-z", "--format=%x01%H", "--name-status"],
    ...["--break-rewrites", "--find-renames=50%", "-l0", tip],
  ]);
  let limits: Limits | undefined;
  let committed: Counts | undefined;
  for (const entry of log.split("\u0001").slice(1)) {
    const [commit = "", ...fields] = entry.split("\0");
    const { moves, changed } = parseChanges(fields);
    if (changed) committed = await committedBaseline(commit);
    if (limits === undefined) {
      if (committed !== undefined) limits = { counts: committed, paths: new Map([...committed.keys()].map((key) => [key, key])) };
      continue;
    }
    // Nothing moved and the baseline is the same, so the limits are too.
    if (!changed && moves.size === 0) continue;
    const reading = read(committed ?? new Map<string, Map<string, number>>(), moves, limits.paths);
    limits = { counts: lowest(move(limits.counts, moves), reading.counts), paths: reading.paths };
  }
  return limits;
}

/** The paths at the end of `moves` back at their start. A path that another file took belongs to no file there. */
function back(paths: Map<string, string | undefined>, moves: Map<string, string>): Map<string, string | undefined> {
  const before = new Map([...moves].map(([from, to]): [string, string] => [to, from]));
  const left = new Set(moves.keys());
  return new Map(
    [...paths].map(([key, path]): [string, string | undefined] => {
      if (path === undefined) return [key, undefined];
      return [key, before.get(path) ?? (left.has(path) ? undefined : path)];
    }),
  );
}

/**
 * Compares the baseline with the local tip of the default branch, whatever this branch builds on: one more step of the
 * induction, from that tip to the files on disk. On the tip itself a raise it made shows too, since what the tip allows
 * is no more than its first parent allowed. Throws when the default branch cannot be read.
 */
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
  const behind = base !== main;
  const limits = await limitsAt(main);
  if (limits === undefined) return { ceiling: undefined, committed: baseline, unrecorded: new Map(), behind };
  // Through the base, so that a file this branch renamed cannot pair with one the default branch deleted.
  const toRef = behind ? await renames(base, main) : new Map<string, string>();
  const toBase = new Map([...toRef].map(([before, after]): [string, string] => [after, before]));
  const moves = await renames(base, await writeDiskTree());
  const reading = read(baseline, moves, back(limits.paths, toRef));
  const unrecorded = new Map<string, string>();
  for (const [key, path] of reading.paths) if (path !== undefined && path !== key) unrecorded.set(key, path);
  return { ceiling: move(move(limits.counts, toBase), moves), committed: reading.counts, unrecorded, behind };
}
