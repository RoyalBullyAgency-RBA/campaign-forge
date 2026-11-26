// The baseline holds the ESLint problems that may stay, as counts per file and rule.
// It is compared with the default branch here, so that no commit can raise a count.
//
// Each entry belongs to one file, which keeps its entry's name when it is renamed. The name is the entry's "$id", or
// its key when it has none. pnpm strict:prune writes each entry at its file's path, with "$id" wherever the two differ,
// so what it writes names every file the same way wherever it is read.
//
// What a commit on the default branch allows is found by induction along its first-parent history: the first commit
// with a baseline allows what that baseline has, and every later commit allows each file what its first parent allowed
// it, at the path the renames between the two take it to, and no more than its entry in its own baseline has. The check
// is one more step of the same induction, to the files on disk. So a rename needs no edit of the baseline, before or
// after it lands, and no count can rise, on a branch or on the default branch itself.
import { mkdtempSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { failure, readIfPresent, root, run } from "./process.ts";

/** File, then rule, then count. */
export type Counts = Map<string, Map<string, number>>;

/** One file's entry in the committed baseline. */
export interface Entry {
  key: string;
  /** The file's name in the baseline, written only where it is not the key. */
  id: string | undefined;
  rules: Map<string, number>;
}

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
  /** Each committed count above what the default branch allowed its file. */
  raised: Excess[];
  /** The name of the entry at each path, which pnpm strict:prune writes as "$id" where it is not the path. */
  names: Map<string, string>;
  /** Old path to new path, for entries whose file was renamed since the baseline recorded it. */
  unrecorded: Map<string, string>;
  /** Keys of entries whose file another file replaced. They allow nothing, and pnpm strict:prune removes them. */
  replaced: string[];
  /** The default branch has commits that this branch has not merged. */
  behind: boolean;
}

export const baselinePath = "strict/eslint-baseline.json";
export const pruneCommand = "pnpm strict:prune";
export const mergeFirst = "this branch is behind the default branch: run git merge origin/main first";
const defaultBranch = "refs/remotes/origin/main";
const idKey = "$id";

/** Inline suppressions are never allowed. */
function isNeverAllowed(rule: string): boolean {
  return rule === "no-warning-comments" || rule === "@typescript-eslint/ban-ts-comment";
}

function entriesOf(value: unknown, source: string): [string, unknown][] {
  if (typeof value !== "object" || value === null || Array.isArray(value)) throw new Error(`${source} is not an object`);
  return Object.entries(value);
}

function parseBaseline(json: string, source: string): Entry[] {
  return entriesOf(JSON.parse(json), source).map(([key, value]): Entry => {
    let id: string | undefined;
    const rules = new Map<string, number>();
    for (const [rule, entry] of entriesOf(value, `${source}: ${key}`)) {
      if (rule === idKey) {
        if (typeof entry !== "string" || entry === "") throw new Error(`${source}: the ${idKey} of ${key} is not a path`);
        if (entry !== key) id = entry;
        continue;
      }
      const count = new Map(entriesOf(entry, `${source}: ${rule} in ${key}`)).get("count");
      if (typeof count !== "number" || !Number.isInteger(count) || count < 1) {
        throw new Error(`${source}: the count of ${rule} in ${key} is not a whole number above 0`);
      }
      rules.set(rule, count);
    }
    return { key, id, rules };
  });
}

export function readEntries(): Entry[] {
  const json = readIfPresent(join(root, baselinePath));
  if (json === undefined) throw new Error(`${baselinePath} is missing`);
  return parseBaseline(json, baselinePath);
}

/** The counts at their keys, as the baseline has them. */
export function countsOf(entries: Entry[]): Counts {
  return new Map(entries.map(({ key, rules }) => [key, rules]));
}

export function readBaseline(): Counts {
  return countsOf(readEntries());
}

/** In the format of ESLint's bulk suppressions, with a "$id" before the rules of a file whose name is not its path. */
export function formatBaseline(counts: Counts, names = new Map<string, string>()): string {
  const files = [...counts].map(([file, rules]): [string, unknown] => {
    const name = names.get(file);
    const id = name === undefined || name === file ? [] : [[idKey, name]];
    return [file, Object.fromEntries([...id, ...[...rules].map(([rule, count]) => [rule, { count }])])];
  });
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

/** Where the counts are above the limits. */
function above(file: string, counts: Map<string, number>, limits: Map<string, number> | undefined): Excess[] {
  return [...counts]
    .map(([rule, actual]) => ({ file, rule, allowed: limits?.get(rule) ?? 0, actual }))
    .filter(({ allowed, actual }) => actual > allowed);
}

/** Where more is found than is allowed. */
export function exceededCounts(allowed: Counts, { actual }: Found): Excess[] {
  return [...actual].flatMap(([file, rules]) => above(file, rules, allowed.get(file)));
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

/** The lower count of each rule that both have. */
function lowestRules(a: Map<string, number>, b: Map<string, number>): Map<string, number> {
  const rules = new Map<string, number>();
  for (const [rule, count] of a) {
    const other = b.get(rule);
    if (other !== undefined) rules.set(rule, Math.min(count, other));
  }
  return rules;
}

/** The lower count of each file and rule that both have. */
function lowest(a: Counts, b: Counts): Counts {
  const counts: Counts = new Map();
  for (const [file, rules] of a) {
    const other = b.get(file);
    const perRule = other === undefined ? new Map<string, number>() : lowestRules(rules, other);
    if (perRule.size > 0) counts.set(file, perRule);
  }
  return counts;
}

/** What a tool may report: the committed counts, no higher than the default branch allows. */
export function allowedCounts(ceiling: Counts | undefined, committed: Counts): Counts {
  return ceiling === undefined ? committed : lowest(ceiling, committed);
}

/** The last step of the induction, for any tool that counts problems per file and rule. */
export function step({ ceiling, committed, raised }: Pick<Comparison, "ceiling" | "committed" | "raised">, found: Found) {
  const allowed = allowedCounts(ceiling, committed);
  return { allowed, raised, stale: staleCounts(committed, found), exceeded: exceededCounts(allowed, found) };
}

/** The baseline as it is, where the default branch cannot be read. */
export function uncompared(entries: Entry[]): Comparison {
  const names = new Map(entries.map(({ key, id }) => [key, id ?? key]));
  return { ceiling: undefined, committed: countsOf(entries), raised: [], names, unrecorded: new Map(), replaced: [], behind: false };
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


/** What a commit allows each file, by the file's name, and the path the file has there: none for a replaced file. */
type Limits = Map<string, { path: string | undefined; rules: Map<string, number> }>;

/** A renamed file goes to its new path. A file at a path another file was renamed to was replaced. */
function move(limits: Limits, moves: Map<string, string>): Limits {
  const targets = new Set(moves.values());
  return new Map(
    [...limits].map(([name, { path, rules }]) => {
      const to = path === undefined ? undefined : (moves.get(path) ?? (targets.has(path) ? undefined : path));
      return [name, { path: to, rules }];
    }),
  );
}

/** The paths at the end of `moves` back at their start. A path that another file took had no such file there. */
function back(limits: Limits, moves: Map<string, string>): Limits {
  const before = new Map([...moves].map(([from, to]): [string, string] => [to, from]));
  const left = new Set(moves.keys());
  return new Map(
    [...limits].map(([name, { path, rules }]) => {
      const from = path === undefined ? undefined : (before.get(path) ?? (left.has(path) ? undefined : path));
      return [name, { path: from, rules }];
    }),
  );
}

interface Claim {
  name: string;
  /** Claimed by path, not by name. */
  byPath: boolean;
}

/**
 * The name in `limits` of the file each entry belongs to, or none for an entry new here. An entry with a "$id" belongs
 * to the file of that name. An entry without one may belong to the file its key names, or to the file now at its key's
 * path, which is how a hand edit names a renamed file. Where another entry is the only one that can belong to a file,
 * that file is not this entry's. An entry with a "$id" outranks one that names a file by path, which outranks one that
 * names it by name. Where both stay, the entry belongs to the file it names, whose rename it may not have recorded.
 */
function resolve(entries: Entry[], limits: Limits): (string | undefined)[] {
  const at = new Map<string, string>();
  for (const [name, { path }] of limits) if (path !== undefined) at.set(path, name);
  const claims = entries.map(({ key, id }): Claim[] => {
    if (id !== undefined) return limits.has(id) ? [{ name: id, byPath: false }] : [];
    const found: Claim[] = [];
    const named = limits.get(key);
    // A replaced file's entry is the replaced file's only where the file that replaced it has an entry too.
    if (named !== undefined && (named.path !== undefined || at.has(key))) found.push({ name: key, byPath: false });
    const there = at.get(key);
    if (there !== undefined && there !== key) found.push({ name: there, byPath: true });
    return found;
  });
  const rank = (index: number): number => {
    const [only, ...more] = claims[index] ?? [];
    if (only === undefined || more.length > 0) return 0;
    if (entries[index]?.id !== undefined) return 3;
    return only.byPath ? 2 : 1;
  };
  const taken = new Set<string>();
  return entries.map((_, index) => {
    const own = rank(index);
    const left = (claims[index] ?? []).filter(
      ({ name }) => !claims.some((other, j) => j !== index && other.length === 1 && other[0]?.name === name && rank(j) > own),
    );
    const name = (left.find(({ byPath }) => !byPath) ?? left[0])?.name;
    if (name === undefined || taken.has(name)) return undefined;
    taken.add(name);
    return name;
  });
}

/** What a commit allows, from what its first parent allowed at this commit's paths and its own baseline. */
function reread(entries: Entry[], limits: Limits): Limits {
  const names = resolve(entries, limits);
  const next: Limits = new Map();
  entries.forEach((entry, index) => {
    const limit = limits.get(names[index] ?? "");
    const name = entry.id ?? entry.key;
    if (limit === undefined || next.has(name)) return;
    next.set(name, { path: limit.path, rules: lowestRules(limit.rules, entry.rules) });
  });
  return next;
}

async function committedBaseline(commit: string): Promise<Entry[] | undefined> {
  if ((await git(["ls-tree", commit, "--", baselinePath])) === "") return undefined;
  return parseBaseline(await git(["show", `${commit}:${baselinePath}`]), `${baselinePath} at ${commit}`);
}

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
  let entries: Entry[] | undefined;
  for (const entry of log.split("\u0001").slice(1)) {
    const [commit = "", ...fields] = entry.split("\0");
    const { moves, changed } = parseChanges(fields);
    if (changed) entries = await committedBaseline(commit);
    if (limits === undefined) {
      if (entries !== undefined) {
        limits = new Map();
        for (const { key, id, rules } of entries) if (!limits.has(id ?? key)) limits.set(id ?? key, { path: key, rules });
      }
      continue;
    }
    if (moves.size > 0) limits = move(limits, moves);
    if (changed) limits = reread(entries ?? [], limits);
  }
  return limits;
}

/**
 * Compares the baseline with the local tip of the default branch, whatever this branch builds on: one more step of the
 * induction, from that tip to the files on disk. On the tip itself a raise it made shows too, since what the tip allows
 * is no more than its first parent allowed. Throws when the default branch cannot be read.
 */
export async function compareWithDefaultBranch(entries: Entry[]): Promise<Comparison> {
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
  const atMain = await limitsAt(main);
  if (atMain === undefined) return { ...uncompared(entries), behind };
  // Through the base, so that a file this branch renamed cannot pair with one the default branch deleted.
  const toMain = behind ? await renames(base, main) : new Map<string, string>();
  const limits = move(back(atMain, toMain), await renames(base, await writeDiskTree()));
  const ceiling: Counts = new Map();
  for (const { path, rules } of limits.values()) if (path !== undefined) ceiling.set(path, rules);
  const comparison: Comparison = {
    ceiling,
    committed: new Map(),
    raised: [],
    names: new Map(),
    unrecorded: new Map(),
    replaced: [],
    behind,
  };
  const names = resolve(entries, limits);
  entries.forEach(({ key, id, rules }, index) => {
    const name = names[index];
    const limit = name === undefined ? undefined : limits.get(name);
    const path = limit === undefined ? key : limit.path;
    comparison.raised.push(...above(path ?? key, rules, limit?.rules));
    if (path === undefined) {
      comparison.replaced.push(key);
      return;
    }
    if (path !== key) comparison.unrecorded.set(key, path);
    const before = comparison.committed.get(path);
    comparison.committed.set(path, before === undefined ? rules : lowestRules(before, rules));
    if (!comparison.names.has(path)) comparison.names.set(path, name ?? id ?? key);
  });
  return comparison;
}
