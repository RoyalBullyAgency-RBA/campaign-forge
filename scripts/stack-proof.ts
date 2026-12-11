// Proves a checkout's database is deleted whatever happens to the checkout while it runs:
//   node scripts/stack-proof.ts [git ref, HEAD if none]
// The check doesn't run this: it starts four databases, which takes minutes. Run it after a
// change to scripts/stack.ts. It clones the ref into folders of its own, so this checkout's branch
// and database are never touched, and in them:
//   1. starts the database, switches the clone to another branch, then deletes the database;
//   2. kills `node scripts/check.ts` once its database is up, then runs a start and delete there;
//   3. kills a check the same way, deletes the clone's folder, then runs a start and delete in
//      another clone, as when a killed worker's worktree is removed.
// Each passes when nothing of the database it started is left: not in `supabase stack list`, and
// no container of it in Docker. What it started is deleted at the end, pass or fail.
import { spawn, spawnSync, type ChildProcess } from "node:child_process";
import {
  existsSync,
  lstatSync,
  mkdtempSync,
  readdirSync,
  rmdirSync,
  rmSync,
  symlinkSync,
  unlinkSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";

const here = process.cwd();
const ref = process.argv[2] ?? "HEAD";

function said(program: string, args: string[], cwd = here): string {
  const result = spawnSync(program, args, { cwd, encoding: "utf8", windowsHide: true });
  if (result.error) throw result.error;
  if (result.status !== 0) {
    throw new Error(`${program} ${args.join(" ")} failed:\n${result.stdout}${result.stderr}`);
  }
  return result.stdout.trim();
}

const commit = said("git", ["rev-parse", ref]);
const root = mkdtempSync(join(tmpdir(), "stack-proof-"));
const clones: string[] = [];

/** A clone of the ref with this checkout's installed packages, in a folder of its own. */
function clone(name: string): string {
  const dir = join(root, name);
  said("git", ["clone", "--quiet", "--no-checkout", here, dir]);
  said("git", ["checkout", "--quiet", "--detach", commit], dir);
  symlinkSync(resolve(here, "node_modules"), join(dir, "node_modules"), "junction");
  clones.push(dir);
  return dir;
}

type Listed = { id: string; root: string };

const field = (from: unknown, key: string): unknown =>
  typeof from === "object" && from !== null
    ? Object.getOwnPropertyDescriptor(from, key)?.value
    : undefined;

function stacks(): Listed[] {
  const out: unknown = JSON.parse(
    said("bun", ["x", "supabase", "stack", "list", "--output-format", "json"]),
  );
  const list = field(out, "stacks");
  if (!Array.isArray(list)) return [];
  return list.map((stack: unknown) => ({
    id: String(field(stack, "id")),
    root: String(field(stack, "project_root")),
  }));
}

const stackOf = (dir: string) =>
  stacks().find((s) => s.root.toLowerCase() === join(dir, ".stack").toLowerCase());

const containersOf = (id: string) =>
  said("docker", ["ps", "-a", "-q", "--filter", `label=com.supabase.stack=${id}`])
    .split("\n")
    .filter((line) => line !== "");

/** What's left of a stack: nothing when it's gone. */
function leftOf(id: string): string[] {
  const left: string[] = [];
  if (stacks().some((s) => s.id === id)) left.push(`stack ${id} is listed`);
  const containers = containersOf(id);
  if (containers.length > 0) left.push(`${containers.length} of its containers are in Docker`);
  return left;
}

/** Runs a program in a clone, showing what it prints, and resolves once a line holds `when`. */
function runUntil(dir: string, args: string[], when: string): Promise<ChildProcess> {
  const child = spawn(process.execPath, args, {
    cwd: dir,
    stdio: ["pipe", "pipe", "inherit"],
    windowsHide: true,
    detached: process.platform !== "win32",
  });
  return new Promise((done, failed) => {
    let seen = "";
    child.stdout?.on("data", (chunk: Buffer) => {
      process.stdout.write(chunk);
      seen += chunk.toString();
      if (seen.includes(when)) done(child);
    });
    child.on("exit", (code) => failed(new Error(`It ended (${code}) before printing "${when}".`)));
  });
}

const ended = (child: ChildProcess) =>
  new Promise<void>((done) => {
    if (child.exitCode !== null || child.signalCode !== null) done();
    else child.on("exit", () => done());
  });

/** Kills a process and every process it started, as an agent's tool does when it stops one. */
async function killTree(child: ChildProcess) {
  if (child.pid === undefined) return;
  if (process.platform === "win32") {
    spawnSync("taskkill", ["/pid", String(child.pid), "/T", "/F"], { windowsHide: true });
  } else {
    process.kill(-child.pid, "SIGKILL");
  }
  await ended(child);
}

// Starts the database, prints UP, and with `wait` deletes it once a line comes in, with `now`
// deletes it at once, and otherwise waits to be killed.
const DRIVER = `
import { createInterface } from "node:readline";
import { destroy, start } from "./scripts/stack.ts";
start();
console.log("UP");
const mode = process.argv[1];
if (mode === "wait") {
  for await (const line of createInterface({ input: process.stdin })) { void line; break; }
  destroy();
  process.exit(0);
}
if (mode === "now") destroy();
`;

const driver = (mode: string) => ["--input-type=module", "-e", DRIVER, mode];

/** The ID of the stack started from a clone. */
function started(dir: string): string {
  const stack = stackOf(dir);
  if (!stack) throw new Error(`No stack was started from ${dir}.`);
  return stack.id;
}

const ids: string[] = [];

async function branchSwitched(): Promise<string[]> {
  const dir = clone("switched");
  const child = await runUntil(dir, driver("wait"), "UP");
  const id = started(dir);
  ids.push(id);
  said("git", ["checkout", "--quiet", "-b", "switched-while-running"], dir);
  child.stdin?.end("go\n");
  await ended(child);
  return leftOf(id);
}

/** Kills a check in a clone once its database is up, and says what that left. */
async function killedCheck(dir: string): Promise<string> {
  const child = await runUntil(dir, ["scripts/check.ts"], "check: unit tests");
  const id = started(dir);
  ids.push(id);
  await killTree(child);
  const left = leftOf(id);
  console.log(`\nKilling the check left: ${left.length > 0 ? left.join(", ") : "nothing"}.`);
  return id;
}

async function killedThenRunAgain(): Promise<string[]> {
  const dir = clone("killed");
  const id = await killedCheck(dir);
  await ended(await runUntil(dir, driver("now"), "UP"));
  return leftOf(id);
}

/** Deletes all of a folder that can be deleted, and says what couldn't. */
function removeWhatCan(path: string): string[] {
  if (!lstatSync(path).isDirectory()) {
    try {
      unlinkSync(path);
      return [];
    } catch {
      return [path];
    }
  }
  const kept = readdirSync(path).flatMap((name) => removeWhatCan(join(path, name)));
  if (kept.length > 0) return kept;
  try {
    rmdirSync(path);
    return [];
  } catch {
    return [path];
  }
}

async function killedThenFolderDeleted(): Promise<string[]> {
  const dir = clone("deleted");
  const id = await killedCheck(dir);
  unlinkSync(join(dir, "node_modules"));
  // The stack's host process, which the kill leaves running, was started from this folder, so on
  // Windows what it holds can't go while it runs. Removing a worktree deletes everything it can,
  // as this does, and says what it couldn't.
  const kept = removeWhatCan(dir);
  if (kept.length > 0) console.log(`Deleting the folder left: ${kept.join(", ")}`);
  if (existsSync(join(dir, ".stack")))
    throw new Error("The clone's .stack folder couldn't be deleted.");
  await ended(await runUntil(clone("another"), driver("now"), "UP"));
  return leftOf(id);
}

const cases: [name: string, left: () => Promise<string[]>][] = [
  ["a branch switch while the database runs", branchSwitched],
  ["a check killed, then run again in its folder", killedThenRunAgain],
  ["a check killed, its folder deleted, then a run in another checkout", killedThenFolderDeleted],
];

const results: string[] = [];
let failed = false;
try {
  for (const [name, left] of cases) {
    console.log(`\nstack-proof: ${name}`);
    const found = await left();
    failed ||= found.length > 0;
    results.push(
      `${found.length > 0 ? "FAIL" : "pass"}: ${name}${found.length > 0 ? `: ${found.join(", ")}` : ""}`,
    );
  }
} finally {
  // Deletes every stack this run started that's still there, and its clones.
  for (const id of ids) {
    if (leftOf(id).length > 0) {
      spawnSync("bun", ["x", "supabase", "stack", "destroy", "--yes", "--stack", id], {
        stdio: "inherit",
        windowsHide: true,
      });
    }
  }
  for (const dir of clones) {
    if (existsSync(join(dir, "node_modules"))) unlinkSync(join(dir, "node_modules"));
  }
  rmSync(root, { recursive: true, force: true });
}

console.log(`\nstack-proof of ${ref} (${commit.slice(0, 7)}):\n${results.join("\n")}`);
if (failed) process.exitCode = 1;
