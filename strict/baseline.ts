// The baseline holds the problems that may stay, as counts per file and rule. No commit can raise a count above what
// the default branch allows, except where `strict/raises.json` lists the raise with its reason, so that it shows in the
// diff. A listed raise goes on top of what the default branch allows, which never rises itself, so a raise holds only
// while the list has it.
//
// The rule: the committed baseline is never interpreted to decide which file an entry belongs to. What each file may
// have follows git only. The committed baseline is either the default branch's, untouched, and then only the limits
// count; or it must equal exactly what `bun run strict:prune` writes, and then it is only compared with that.
//
// The limits come by induction along the default branch's first-parent history. The first commit with a baseline
// allows what it has. A later commit allows what its first parent allowed, moved with git's renames between the two
// (`move`), and where it changed the baseline, no more than that baseline has (`read`). So the limits never rise, and
// a raise pushed straight to the default branch changes nothing. The check is one more step (`step`), from the default
// branch's tip to the files on disk. So a rename passes without an edit to the baseline, and `bun run strict:prune`
// records it at today's paths.
//
// The counts are per file and rule for any tool, and `step` is the same for each.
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

/** A count the baseline may hold above what the default branch allows, because an upgrade itself raised it. */
interface Raise {
  tool: string;
  file: string;
  rule: string;
  count: number;
  reason: string;
}

/** One baseline compared with the default branch: what `step` needs besides the committed counts and what was found. */
export interface Comparison {
  /**
   * What the default branch's tip allows, moved to the paths on disk, with this tool's listed raises on top. Undefined
   * when it has no baseline yet.
   */
  limits: Counts | undefined;
  /** This tool's listed raises. */
  raises: Raise[];
  /** Listed raises that are no more than the default branch allows: allowed is what it allows, actual the listed count. */
  unneeded: Excess[];
  /** The default branch's committed baseline. */
  main: Counts | undefined;
  /** Old path to new path, from the merge base to the files on disk. */
  moves: Map<string, string>;
  /** The paths on disk. */
  present: Set<string>;
  /** The default branch has commits that this branch has not merged. */
  behind: boolean;
}

export interface Step {
  /** What the tool is given: the limits, or on the first landing the committed counts. */
  allowed: Counts;
  /** What `bun run strict:prune` writes. */
  pruned: Counts;
  /** The committed baseline is the default branch's. */
  unchanged: boolean;
  exceeded: Excess[];
  stale: Excess[];
  raised: Excess[];
  /** Below what was found and what is allowed. */
  low: Excess[];
  unneeded: Excess[];
  /** Listed raises above what was found: allowed is the listed count. */
  overListed: Excess[];
}

export const baselinePath = "strict/eslint-baseline.json";
const pruneCommand = "bun run strict:prune";
export const mergeFirst = "this branch is behind the default branch: run git merge origin/main first";
const raisesPath = "strict/raises.json";
const defaultBranch = "refs/remotes/origin/main";
const none: Counts = new Map();

/** Where a tool's baseline is: `strict/<tool>-baseline.json`, with a dash for a space in the tool's name. */
export const baselineOf = (tool: string) => `strict/${tool.replaceAll(" ", "-")}-baseline.json`;

/** Inline suppressions are never allowed. */
function isNeverAllowed(rule: string): boolean {
  return rule === "no-warning-comments" || rule === "@typescript-eslint/ban-ts-comment";
}

function entriesOf(value: unknown, source: string): [string, unknown][] {
  if (typeof value !== "object" || value === null || Array.isArray(value)) throw new Error(`${source} is not an object`);
  return Object.entries(value);
}

export function parseBaseline(json: string, source: string): Counts {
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

export function readBaseline(file = baselinePath): Counts {
  const json = readIfPresent(join(root, file));
  if (json === undefined) throw new Error(`${file} is missing`);
  return parseBaseline(json, file);
}

const raiseFields = ["tool", "file", "rule", "count", "reason"];

/**
 * Tools whose baseline is empty and stays empty: the check runs tsc and deno check only with the strict presets, so a
 * raise for them would let through an error the repo's own configs report (strict/types-covered.test.ts).
 */
export const zeroTolerance = ["tsc", "deno check"];

/** Each entry names a tool that has a baseline, a file, a rule, the count it may hold and why, and only once. */
function parseRaises(json: string, source: string, hasBaseline: (tool: string) => boolean): Raise[] {
  const list: unknown = JSON.parse(json);
  if (!Array.isArray(list)) throw new Error(`${source} is not a list`);
  const seen = new Set<string>();
  return list.map((value: unknown, index) => {
    const at = `${source}: entry ${String(index + 1)}`;
    const entry = new Map(entriesOf(value, at));
    const extra = [...entry.keys()].filter((key) => !raiseFields.includes(key));
    if (extra.length > 0) throw new Error(`${at} has ${extra.join(", ")}, which a raise does not have`);
    const text = (field: string) => {
      const found = entry.get(field);
      if (typeof found !== "string" || found.trim() === "") throw new Error(`${at} has no ${field}`);
      return found;
    };
    const [tool, file, rule, reason] = [text("tool"), text("file"), text("rule"), text("reason")];
    const count = entry.get("count");
    if (typeof count !== "number" || !Number.isInteger(count) || count < 1) {
      throw new Error(`${at}: the count is not a whole number above 0`);
    }
    if (zeroTolerance.includes(tool)) {
      throw new Error(`${at}: ${tool} allows no problems, so it takes no raise: fix the error instead`);
    }
    if (!hasBaseline(tool)) throw new Error(`${at}: ${tool} has no baseline at ${baselineOf(tool)}`);
    const key = [tool, file, rule].join("\0");
    if (seen.has(key)) throw new Error(`${at} lists ${rule} in ${file} for ${tool} again`);
    seen.add(key);
    return { tool, file, rule, count, reason };
  });
}

/** The raises on disk. Without the file there are none. */
function readRaises(): Raise[] {
  const json = readIfPresent(join(root, raisesPath));
  if (json === undefined) return [];
  return parseRaises(json, raisesPath, (tool) => readIfPresent(join(root, baselineOf(tool))) !== undefined);
}

const byName = <T>([a]: [string, T], [b]: [string, T]) => (a < b ? -1 : a > b ? 1 : 0);

/** Sorted, as ESLint writes its suppressions. */
export function formatBaseline(counts: Counts): string {
  const files = [...counts].sort(byName).map(([file, rules]): [string, unknown] => [
    file,
    Object.fromEntries([...rules].sort(byName).map(([rule, count]) => [rule, { count }])),
  ]);
  return JSON.stringify(Object.fromEntries(files), null, 2);
}

const countOf = (counts: Counts, file: string, rule: string) => counts.get(file)?.get(rule) ?? 0;

/** The limits with each raise on top. A raise that is no more than they allow is unneeded. */
function raise(limits: Counts, raises: Raise[]): { limits: Counts; unneeded: Excess[] } {
  const raised: Counts = new Map([...limits].map(([file, rules]) => [file, new Map(rules)]));
  const unneeded: Excess[] = [];
  for (const { file, rule, count } of raises) {
    const allowed = countOf(limits, file, rule);
    if (count <= allowed) unneeded.push({ file, rule, allowed, actual: count });
    else raised.set(file, (raised.get(file) ?? new Map<string, number>()).set(rule, count));
  }
  return { limits: raised, unneeded };
}

/** Listed raises above what was found. A file that could not be read is left out, since its counts mean nothing. */
function overListedCounts(raises: Raise[], { actual, unreadable }: Found): Excess[] {
  return raises
    .filter(({ file }) => !unreadable.has(file))
    .map(({ file, rule, count }) => ({ file, rule, allowed: count, actual: countOf(actual, file, rule) }))
    .filter((excess) => excess.actual < excess.allowed);
}

/** Entries for what the baseline may not hold at all. */
export function neverAllowedCounts(baseline: Counts): Excess[] {
  return [...baseline].flatMap(([file, rules]) =>
    [...rules]
      .filter(([rule]) => isNeverAllowed(rule))
      .map(([rule, actual]) => ({ file, rule, allowed: 0, actual })),
  );
}

/** Where more is found than is allowed. */
export function exceededCounts(allowed: Counts, { actual }: Found): Excess[] {
  return [...actual].flatMap(([file, rules]) =>
    [...rules]
      .map(([rule, count]) => ({ file, rule, allowed: countOf(allowed, file, rule), actual: count }))
      .filter((excess) => excess.actual > excess.allowed),
  );
}

/** Where the baseline has more than is found. */
export function staleCounts(baseline: Counts, { actual, unreadable }: Found): Excess[] {
  const stale: Excess[] = [];
  for (const [file, rules] of baseline) {
    if (unreadable.has(file)) continue;
    for (const [rule, allowed] of rules) {
      const count = countOf(actual, file, rule);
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

export function equal(a: Counts, b: Counts): boolean {
  const size = (counts: Counts) => [...counts.values()].reduce((sum, rules) => sum + rules.size, 0);
  return size(a) === size(b) && [...a].every(([file, rules]) => [...rules].every(([rule, count]) => countOf(b, file, rule) === count));
}

/**
 * A renamed file takes its limits, or none, to its new path. A file renamed over another drops the other's, and a new
 * file at a path another file left has none.
 */
function move(counts: Counts, moves: Map<string, string>): Counts {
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
 * A committed baseline at the paths after `moves`: its entry at each path that is there, or, where it has none, the
 * entry at the path the file there was renamed from, if that path is gone. `unused` has the entries it took for no path.
 * Its result only lowers limits or is compared with what a prune writes, so it never decides what a file may have.
 */
function read(committed: Counts, moves: Map<string, string>, present: Set<string>): { counts: Counts; unused: Counts } {
  const counts: Counts = new Map();
  const used = new Set<string>();
  for (const [file, rules] of committed) {
    if (!present.has(file)) continue;
    counts.set(file, rules);
    used.add(file);
  }
  for (const [before, after] of moves) {
    const rules = committed.get(before);
    if (rules === undefined || present.has(before) || !present.has(after) || committed.has(after)) continue;
    counts.set(after, rules);
    used.add(before);
  }
  return { counts, unused: new Map([...committed].filter(([file]) => !used.has(file))) };
}

/** Per file found and rule: what was found, no more than is allowed. A file that could not be read keeps what it has. */
function prunedCounts(allowed: Counts, { actual, unreadable }: Found): Counts {
  const pruned: Counts = new Map();
  for (const [file, rules] of actual) {
    const perRule = new Map<string, number>();
    if (unreadable.has(file)) {
      for (const [rule, count] of allowed.get(file) ?? []) perRule.set(rule, count);
    } else {
      for (const [rule, count] of rules) {
        const lower = Math.min(count, countOf(allowed, file, rule));
        if (lower > 0) perRule.set(rule, lower);
      }
    }
    if (perRule.size > 0) pruned.set(file, perRule);
  }
  return pruned;
}

/** What a tool is given. On the first landing nothing on the default branch limits the committed counts. */
export function allowedCounts({ limits }: Comparison, committed: Counts): Counts {
  return limits ?? committed;
}

/**
 * The check's step, for any tool that counts problems per file and rule. With the default branch's baseline, untouched,
 * the counts must equal what is allowed. Otherwise the committed baseline must equal what a prune writes.
 */
export function step(comparison: Comparison, committed: Counts, found: Found): Step {
  const { limits, main, moves, present, unneeded } = comparison;
  const allowed = allowedCounts(comparison, committed);
  const pruned = prunedCounts(allowed, found);
  const exceeded = exceededCounts(allowed, found);
  const overListed = overListedCounts(comparison.raises, found);
  const unchanged = limits === undefined || (main !== undefined && equal(committed, main));
  if (unchanged) {
    const stale = staleCounts(allowed, found);
    // A listed raise is recorded in the baseline too, so the default branch's must be pruned for it.
    const low = comparison.raises
      .filter(({ file, rule }) => countOf(committed, file, rule) < countOf(pruned, file, rule))
      .map(({ file, rule }) => ({ file, rule, allowed: countOf(committed, file, rule), actual: countOf(found.actual, file, rule) }));
    return { allowed, pruned, unchanged, exceeded, stale, raised: [], low, unneeded, overListed };
  }

  const stale: Excess[] = [];
  const raised: Excess[] = [];
  const low: Excess[] = [];
  const { counts, unused } = read(committed, moves, present);
  const pairs = new Set([...counts, ...pruned].flatMap(([file, rules]) => [...rules.keys()].map((rule) => `${file}\0${rule}`)));
  for (const pair of pairs) {
    const [file = "", rule = ""] = pair.split("\0");
    const [has, writes, may] = [countOf(counts, file, rule), countOf(pruned, file, rule), countOf(allowed, file, rule)];
    const actual = countOf(found.actual, file, rule);
    if (has > may) raised.push({ file, rule, allowed: may, actual: has });
    else if (has > writes) stale.push({ file, rule, allowed: has, actual });
    else if (has < writes) low.push({ file, rule, allowed: has, actual });
  }
  for (const [file, rules] of unused) {
    for (const [rule, has] of rules) {
      const may = countOf(allowed, file, rule);
      if (has > may) raised.push({ file, rule, allowed: may, actual: has });
      else stale.push({ file, rule, allowed: has, actual: 0 });
    }
  }
  return { allowed, pruned, unchanged, exceeded, stale, raised, low, unneeded, overListed };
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

export const unneededTitle = `Listed in ${raisesPath}, and no more than the default branch allows: remove it`;
export const overListedTitle = `Listed in ${raisesPath} above the problems found: lower it, or remove it`;

type Lists = Record<"neverAllowed" | "stale" | "raised" | "exceeded", Excess[]> &
  Partial<Record<"low" | "unneeded" | "overListed", Excess[]>>;

/** Prints the lists in at most 60 lines, the counts that exceed the baseline last. */
export function printBaseline(
  { neverAllowed, stale, raised, exceeded, low = [], unneeded = [], overListed = [] }: Lists,
  behind = false,
): void {
  printExcess(`Fewer problems than the baseline allows: run ${pruneCommand}`, stale, 8);
  printExcess(`Baseline below the problems found, within what the default branch allows: run ${pruneCommand}`, low, 5);
  printExcess(unneededTitle, unneeded, 3);
  printExcess(overListedTitle, overListed, 3);
  printExcess("Never allowed in the baseline", neverAllowed, 5);
  printExcess(`Baseline raised above what the default branch allows: ${behind ? mergeFirst : `run ${pruneCommand}`}`, raised, 10);
  printExcess("More problems than the baseline allows", exceeded, 25);
}

/** False for a path that differs only in case, which Windows and macOS would open. */
function isPresent(path: string): boolean {
  try {
    return realpathSync.native(join(root, path)) === join(realpathSync.native(root), path);
  } catch {
    return false;
  }
}

/** Without the GIT_ variables, which can point git at another repo. */
async function git(args: string[], index?: string): Promise<string> {
  const env = Object.fromEntries(Object.entries(process.env).filter(([name]) => !/^git_/i.test(name)));
  if (index !== undefined) env["GIT_INDEX_FILE"] = index;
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

async function paths(tree: string): Promise<Set<string>> {
  return new Set((await git(["ls-tree", "-r", "-z", "--name-only", tree])).split("\0").filter((path) => path !== ""));
}

/** Breaking finds a renamed file whose old path was taken by another, which git calls a copy. */
export const findRenames = ["--break-rewrites", "--find-renames=50%", "-l0"];

/** Old paths with their new path. A file that keeps its path has none, whether it was copied or rewritten. */
async function renames(from: string, to: string): Promise<Map<string, string>> {
  const output = await git(["diff-tree", "-r", "-z", "--name-status", "--diff-filter=RC", ...findRenames, from, to]);
  const fields = output.split("\0");
  const found = new Map<string, string>();
  for (let index = 0; index + 2 < fields.length; index += 3) {
    const [, before, after] = fields.slice(index, index + 3);
    if (before !== undefined && after !== undefined) found.set(before, after);
  }
  return found;
}

/** The renames in one entry of `git log -z --name-status`, as `renames` finds them, and whether it changed `file`. */
function parseChanges(fields: string[], file: string): { moves: Map<string, string>; changed: boolean } {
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
    if (before === file || after === file) changed = true;
    index += paired ? 3 : 2;
  }
  return { moves, changed };
}

async function committedBaseline(commit: string, file: string): Promise<Counts | undefined> {
  if ((await git(["ls-tree", commit, "--", file])) === "") return undefined;
  return parseBaseline(await git(["show", `${commit}:${file}`]), `${file} at ${commit}`);
}

/**
 * The induction along the first-parent history up to `tip`, at its paths. One git log finds every step's renames, and
 * the baseline is read only where it changed. Undefined when no commit up to `tip` has a baseline.
 */
async function limitsAt(tip: string, file: string): Promise<Counts | undefined> {
  const [first] = lines(await git(["rev-list", "--first-parent", "--reverse", tip, "--", file]));
  if (first === undefined) return undefined;
  const at = await committedBaseline(first, file);
  if (at === undefined) return undefined;
  let [before, limits]: [Counts, Counts] = [at, at];
  const log = await git([
    ...["log", "--first-parent", "--diff-merges=first-parent", "--reverse", "-z", "--format=%x01%H", "--name-status"],
    ...[...findRenames, `${first}..${tip}`],
  ]);
  for (const entry of log.split("\u0001").slice(1)) {
    const [commit = "", ...fields] = entry.split("\0");
    const { moves, changed } = parseChanges(fields, file);
    const moved = move(limits, moves);
    const committed: Counts = changed ? ((await committedBaseline(commit, file)) ?? none) : before;
    limits = equal(committed, before) ? moved : lowest(moved, read(committed, moves, await paths(commit)).counts);
    before = committed;
  }
  return limits;
}

/**
 * Compares `file`, a baseline, with the local tip of the default branch, whatever this branch builds on: what that tip
 * allows, moved through the merge base to the files on disk. Throws when the default branch cannot be read.
 */
export async function compareWithDefaultBranch(file = baselinePath): Promise<Comparison> {
  const [comparison] = await compareBaselines([file]);
  if (comparison === undefined) throw new Error("no comparison");
  return comparison;
}

/** `compareWithDefaultBranch` for each of `files`, which share the files on disk and their renames. */
export async function compareBaselines(files: string[]): Promise<Comparison[]> {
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
  const disk = await writeDiskTree();
  const [moves, present, mainMoves] = await Promise.all([renames(base, disk), paths(disk), behind ? renames(base, main) : new Map<string, string>()]);
  // Through the base, so that a file this branch renamed cannot pair with one the default branch deleted.
  const toBase = new Map([...mainMoves].map(([before, after]): [string, string] => [after, before]));
  const listed = readRaises();
  return Promise.all(
    files.map(async (file): Promise<Comparison> => {
      const [atMain, committed] = await Promise.all([limitsAt(main, file), committedBaseline(main, file)]);
      const raises = listed.filter(({ tool }) => baselineOf(tool) === file);
      const shared = { main: committed, moves, present, behind };
      // On the first landing the committed counts are what is allowed, so a raise has nothing to go above.
      if (atMain === undefined) {
        const unneeded = raises.map(({ file: path, rule, count }) => ({ file: path, rule, allowed: count, actual: count }));
        return { ...shared, limits: undefined, raises: [], unneeded };
      }
      return { ...shared, ...raise(move(move(atMain, toBase), moves), raises), raises };
    }),
  );
}
