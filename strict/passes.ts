// A check's passes on this machine, each named by a key of exactly what the check read and ran.
import { execFileSync, spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { homedir, tmpdir } from "node:os";
import { join, resolve } from "node:path";

/** A program and its arguments, run with no shell, so Windows and Linux read them alike. */
export type Step = readonly [program: string, ...args: string[]];

/** One part of the check: what it runs, and which tracked paths it reads. */
export interface Part {
  name: string;
  /** Run in order, stopping at the first step that fails. */
  command: readonly [Step, ...Step[]];
  reads: (path: string) => boolean;
  /** What it reads from outside the worktree, such as another commit. */
  inputs?: (root: string) => string;
  /** Reused under CHECK_FULL=1 as well: Stefan decided the strict suite runs only when what it reads changes. */
  reusedWhenFull?: boolean;
  /** Never skipped and never recorded, such as an e2e spec missing from the map, whose reads are unknown. */
  alwaysRuns?: boolean;
}

export interface Check {
  /** In the order they run. */
  parts: Part[];
  /** In every part's key. */
  global: (path: string) => boolean;
  /** Read by no part, such as the docs. Any other path no part reads is in every part's key. */
  affectsNoCheck: (path: string) => boolean;
}

/** Without git's environment variables, which can point git at another repo. Undefined when git fails. */
export function gitOutput(root: string, args: string[]): string | undefined {
  const env = Object.fromEntries(Object.entries(process.env).filter(([name]) => !/^git_/i.test(name)));
  try {
    return execFileSync("git", args, { cwd: root, env, encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] }).trim();
  } catch {
    return undefined;
  }
}

const git = (root: string, args: string[], env: NodeJS.ProcessEnv = process.env) =>
  execFileSync("git", args, { cwd: root, env, encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] });

/**
 * Each path in the worktree as git would commit it, tracked or not ignored, with its mode and object ID. Git
 * normalizes line endings as it stores a file, so a CRLF checkout and an LF copy of one file have one ID. The real
 * index is left alone: the worktree is added to a copy of it.
 */
function objectIds(root: string): { path: string; entry: string }[] {
  const directory = mkdtempSync(join(tmpdir(), "strict-index-"));
  try {
    const index = join(directory, "index");
    const realIndex = resolve(root, git(root, ["rev-parse", "--git-path", "index"]).trim());
    // Its cached file times let git rehash only the files that changed.
    if (existsSync(realIndex)) copyFileSync(realIndex, index);
    const env = { ...process.env, GIT_INDEX_FILE: index };
    git(root, ["-c", "core.safecrlf=false", "add", "--all"], env);
    return git(root, ["ls-files", "--stage", "-z"], env)
      .split("\0")
      .filter((entry) => entry !== "")
      .map((entry) => {
        const [modeAndId = "", path = ""] = entry.split("\t");
        return { path, entry: `${modeAndId} ${path}` };
      });
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
}

const version = (tool: string) => execFileSync(tool, ["--version"], { encoding: "utf8" }).split("\n")[0]?.trim();

/** The tools every part runs with, besides the packages in `bun.lock`. */
function toolVersions(): string {
  return [
    `node ${process.version}`,
    `bun ${String(version("bun"))}`,
    String(version("deno")),
    String(version("git")),
    `platform ${process.platform} ${process.arch}`,
  ].join("\n");
}

const claimed = (check: Check, path: string) =>
  check.global(path) || check.affectsNoCheck(path) || check.parts.some((part) => part.reads(path));

/** Each part's key, in the order of `check.parts`. */
export function partKeys(root: string, check: Check, entries = objectIds(root)): string[] {
  const tools = toolVersions();
  const unclaimed = entries.some(({ path }) => !claimed(check, path));
  return check.parts.map((part) => {
    // A path no part claims could change what any part does, so then each reads the whole tree.
    const read = entries.filter(({ path }) => unclaimed || check.global(path) || part.reads(path)).map(({ entry }) => entry);
    return createHash("sha256")
      .update(`part ${part.name}\ncommand ${JSON.stringify(part.command)}\n${tools}\n${part.inputs?.(root) ?? ""}\n${read.join("\n")}\n`)
      .digest("hex")
      .slice(0, 16);
  });
}

const defaultPasses = () => join(homedir(), ".cache", "campaign-forge", "passes");

/** Written to a temporary file and renamed, so another checkout running the check never sees half a pass. */
function recordPass(passes: string, key: string): void {
  mkdirSync(passes, { recursive: true });
  const temporary = join(passes, `.${key}.${String(process.pid)}`);
  writeFileSync(temporary, `${new Date().toISOString()}\n`);
  renameSync(temporary, join(passes, key));
}

const shown = (steps: readonly Step[]) => steps.map((step) => step.join(" ")).join(" && ");

/**
 * Each step in order, until one fails; returns its exit status, or 1 when it could not start or was killed. Without a
 * shell, Windows finds a program on PATH only as a `.com` or `.exe`, such as `bun.exe` and `node.exe`, never a `.cmd`
 * shim.
 */
function runSteps(root: string, steps: readonly Step[], env: NodeJS.ProcessEnv, log: (line: string) => void): number {
  for (const [program, ...args] of steps) {
    const { status, error } = spawnSync(program, args, { cwd: root, env, stdio: "inherit" });
    if (error !== undefined) log(`${program} did not start: ${error.message}`);
    if (status !== 0) return status ?? 1;
  }
  return 0;
}

interface RunOptions {
  env?: NodeJS.ProcessEnv;
  passes?: string;
  log?: (line: string) => void;
}

/** Each part's name, in order: what CI's jobs run one each, by CHECK_PART. Throws on a name two parts share. */
export function partNames(check: Check): string[] {
  const names = check.parts.map(({ name }) => name);
  const shared = names.filter((name, index) => names.indexOf(name) !== index);
  if (shared.length > 0) throw new Error(`more than one part is named ${shared.join(", ")}`);
  return names;
}

/**
 * Fails at once, naming them, while a path no part claims is there. Otherwise runs each part in order, unless its key
 * has a pass, and stops at the first that fails. Under CHECK_FULL=1 only a
 * part reused when full may skip, and a part that always runs never does. Each part that passed records its pass at
 * the end, if the files it reads are still what it ran on.
 * CHECK_PART=<name> runs only that part, with the key it has in the whole check, and isn't passed on to it, so a check
 * the part runs inside runs whole. Returns the exit status.
 */
export function runCheck(root: string, check: Check, options: RunOptions = {}): number {
  const { env = process.env, passes = defaultPasses(), log = console.log } = options;
  const full = env["CHECK_FULL"] === "1";
  const { CHECK_PART: only, ...partEnv } = env;
  if (only !== undefined && !partNames(check).includes(only)) {
    log(`no part is named ${only}`);
    return 1;
  }
  const entries = objectIds(root);
  // While a path no part claims is there, every part reads the whole tree, so no edit could reuse a pass.
  const unclaimed = entries.filter(({ path }) => !claimed(check, path)).map(({ path }) => path);
  if (unclaimed.length > 0) {
    log(`no part reads ${unclaimed.join(", ")}: add each to a part's reads, or to affectsNoCheck, in strict/parts.ts`);
    return 1;
  }
  const keys = partKeys(root, check, entries);
  const passed: number[] = [];
  // A file saved while a part ran changes its key: that part ran on something else, so it records no pass.
  const record = () => {
    if (passed.length === 0) return;
    const now = partKeys(root, check);
    for (const index of passed) {
      const key = keys[index] ?? "";
      if (now[index] === key) recordPass(passes, key);
    }
  };
  for (const [index, part] of check.parts.entries()) {
    if (only !== undefined && part.name !== only) continue;
    const key = keys[index] ?? "";
    const reusable = part.alwaysRuns !== true && (!full || part.reusedWhenFull === true);
    if (reusable && existsSync(join(passes, key))) {
      log(`${part.name} skipped: it passed on this machine for exactly what it reads (${key})`);
      continue;
    }
    log(`${part.name}: ${shown(part.command)}`);
    const status = runSteps(root, part.command, partEnv, log);
    if (status !== 0) {
      log(`${part.name} failed`);
      record();
      return status;
    }
    if (part.alwaysRuns !== true) passed.push(index);
  }
  record();
  return 0;
}
