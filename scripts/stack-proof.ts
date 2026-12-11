// Proves a checkout's database is deleted whatever happens to the checkout while it runs, and
// that no start deletes another checkout's live database:
//   node scripts/stack-proof.ts [git ref, HEAD if none]
// The check doesn't run this: it starts six databases, which takes minutes. Run it after a
// change to scripts/stack.ts. It clones the ref into folders of its own, so this checkout's branch
// and database are never touched. Each clone borrows this checkout's node_modules through a
// junction and only reads it: the clones run scripts/stack.ts's start() and destroy() directly,
// never an install. In the clones it:
//   1. starts the database, switches the clone to another branch, asks the CLI for the stack's
//      status, then deletes the database;
//   2. kills a run (its whole process tree) once its database is up, then starts and deletes
//      there again;
//   3. kills a run while its start is still going, then starts and deletes there again;
//   4. kills a run once its database is up, deletes the clone's folder, then starts and deletes
//      in another clone, as when a killed worker's worktree is removed;
//   5. keeps one clone's database up while another clone starts and deletes its own, then asks
//      the first one's database a question.
// A case passes when nothing of the database it ended is left (not in `supabase stack list`, no
// container in Docker) and what it kept running still runs. What it started is deleted at the
// end, pass or fail.
import { spawn, spawnSync, type ChildProcess } from "node:child_process";
import {
  existsSync,
  lstatSync,
  mkdtempSync,
  readdirSync,
  realpathSync,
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
const root = realpathSync.native(mkdtempSync(join(tmpdir(), "stack-proof-")));
const clones: string[] = [];

/** A clone of the ref that reads this checkout's installed packages, in a folder of its own. */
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
  if (!Array.isArray(list)) throw new Error("supabase stack list gave no list of stacks.");
  return list.map((stack: unknown) => ({
    id: String(field(stack, "id")),
    root: String(field(stack, "project_root")),
  }));
}

const folded = (path: string) => (process.platform === "win32" ? path.toLowerCase() : path);
const under = (path: string, folder: string) => folded(path).startsWith(folded(folder));

const stackOf = (dir: string) =>
  stacks().find((s) => folded(s.root) === folded(join(dir, ".stack")));

const containersOf = (id: string) =>
  said("docker", ["ps", "-a", "-q", "--filter", `label=com.supabase.stack=${id}`])
    .split("\n")
    .filter((line) => line !== "");

/** What's left of a stack: nothing when it's gone. */
function leftOf(id: string): string[] {
  const left: string[] = [];
  if (stacks().some((s) => s.id === id)) left.push(`stack ${id.slice(0, 12)} is listed`);
  const containers = containersOf(id);
  if (containers.length > 0) left.push(`${containers.length} of its containers are in Docker`);
  return left;
}

/** A run of the driver below in a clone, with each line it has printed so far. */
type Run = { child: ChildProcess; lines: string[]; next: (start: string) => Promise<string> };

function run(dir: string, mode: string): Run {
  const child = spawn(process.execPath, ["--input-type=module", "-e", DRIVER, mode], {
    cwd: dir,
    stdio: ["pipe", "pipe", "inherit"],
    windowsHide: true,
    detached: process.platform !== "win32",
  });
  const lines: string[] = [];
  let partial = "";
  const waiting: (() => void)[] = [];
  child.stdout?.on("data", (chunk: Buffer) => {
    process.stdout.write(chunk);
    const parts = (partial + chunk.toString()).split("\n");
    partial = parts.pop() ?? "";
    lines.push(...parts.map((line) => line.trim()));
    for (const wake of waiting.splice(0)) wake();
  });
  child.on("exit", () => {
    for (const wake of waiting.splice(0)) wake();
  });
  // The first line printed that starts with `start`, once there is one.
  const next = (start: string) =>
    new Promise<string>((done, failed) => {
      const look = () => {
        const line = lines.find((l) => l.startsWith(start));
        if (line !== undefined) done(line);
        else if (child.exitCode !== null || child.signalCode !== null) {
          failed(new Error(`It ended (${child.exitCode}) before printing "${start}".`));
        } else waiting.push(look);
      };
      look();
    });
  return { child, lines, next };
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

// Starts the database and prints UP with its URL and publishable key. Then, by mode: `now`
// deletes it at once; `wait` waits for a line, asks the CLI for the stack's status (its own way,
// whatever the start set up for later calls) and prints STATUS ok or failed, then deletes it;
// `hang` waits to be killed.
const DRIVER = `
import { createInterface } from "node:readline";
import { destroy, start, supabaseSays } from "./scripts/stack.ts";
const stack = start();
console.log("UP " + stack.url + " " + stack.publishableKey);
const mode = process.argv[1];
if (mode === "wait") {
  for await (const line of createInterface({ input: process.stdin })) { void line; break; }
  console.log("STATUS " + (supabaseSays(["status", "--output-format", "json"]).ok ? "ok" : "failed"));
  destroy();
  process.exit(0);
}
if (mode === "now") destroy();
if (mode === "hang") setInterval(() => {}, 60_000);
`;

/** The ID of the stack started from a clone. */
function started(dir: string): string {
  const stack = stackOf(dir);
  if (!stack) throw new Error(`No stack was started from ${dir}.`);
  return stack.id;
}

const ids: string[] = [];

/** A clone's database, started and left up, until `finish` asks its status and deletes it. */
async function upIn(dir: string) {
  const up = run(dir, "wait");
  const [, url = "", key = ""] = (await up.next("UP ")).split(" ");
  const id = started(dir);
  ids.push(id);
  const finish = async () => {
    up.child.stdin?.end("go\n");
    const status = await up.next("STATUS ");
    await ended(up.child);
    return status === "STATUS ok";
  };
  return { id, url, key, finish };
}

async function branchSwitched(): Promise<string[]> {
  const dir = clone("switched");
  const up = await upIn(dir);
  said("git", ["checkout", "--quiet", "-b", "switched-while-running"], dir);
  const status = await up.finish();
  return [...(status ? [] : ["the CLI didn't find the stack after the switch"]), ...leftOf(up.id)];
}

/** Kills a run in a clone once its database is up, and says what that left. */
async function killedOnceUp(dir: string): Promise<string> {
  const hung = run(dir, "hang");
  await hung.next("UP ");
  const id = started(dir);
  ids.push(id);
  await killTree(hung.child);
  const left = leftOf(id);
  console.log(`\nKilling the run left: ${left.length > 0 ? left.join(", ") : "nothing"}.`);
  return id;
}

const startAndDelete = async (dir: string) => {
  const again = run(dir, "now");
  await again.next("UP ");
  await ended(again.child);
};

async function killedThenRunAgain(): Promise<string[]> {
  const dir = clone("killed");
  const id = await killedOnceUp(dir);
  await startAndDelete(dir);
  return leftOf(id);
}

/** Waits until a stack started from a clone is listed, or the run has said it's up. */
async function listedOrUp(dir: string, hung: Run): Promise<Listed | null> {
  for (;;) {
    const stack = stackOf(dir);
    if (stack) return stack;
    if (hung.lines.some((line) => line.startsWith("UP "))) return null;
    if (hung.child.exitCode !== null) throw new Error("The run ended before its stack was listed.");
    await new Promise((done) => setTimeout(done, 300));
  }
}

async function killedWhileStarting(): Promise<string[]> {
  const dir = clone("starting");
  const hung = run(dir, "hang");
  const stack = await listedOrUp(dir, hung);
  await killTree(hung.child);
  if (!stack)
    return ["the start finished before its stack was listed, so it wasn't killed mid-start"];
  ids.push(stack.id);
  const left = leftOf(stack.id);
  console.log(`\nKilling the start left: ${left.length > 0 ? left.join(", ") : "nothing"}.`);
  await startAndDelete(dir);
  return leftOf(stack.id);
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
  const id = await killedOnceUp(dir);
  unlinkSync(join(dir, "node_modules"));
  // The stack's host process, which the kill leaves running, was started from this folder, so on
  // Windows what it holds can't go while it runs. Removing a worktree deletes everything it can,
  // as this does, and says what it couldn't.
  const kept = removeWhatCan(dir);
  if (kept.length > 0) console.log(`Deleting the folder left: ${kept.join(", ")}`);
  if (existsSync(join(dir, ".stack"))) {
    throw new Error("The clone's .stack folder couldn't be deleted.");
  }
  await startAndDelete(clone("another"));
  return leftOf(id);
}

/** Whether a database's data API answers: PostgREST says 503 when it can't reach Postgres. */
async function answers(url: string, key: string): Promise<string | null> {
  try {
    const response = await fetch(`${url}/rest/v1/`, { headers: { apikey: key } });
    return response.status < 500 ? null : `its database answered ${response.status}`;
  } catch (error) {
    return `its database didn't answer (${error instanceof Error ? error.message : String(error)})`;
  }
}

async function anotherLeftRunning(): Promise<string[]> {
  const live = await upIn(clone("live"));
  const before = await answers(live.url, live.key);
  if (before !== null) return [`before the other run, ${before}`];
  await startAndDelete(clone("beside"));
  const problems: string[] = [];
  if (!stacks().some((s) => s.id === live.id)) problems.push("the live stack is no longer listed");
  const after = await answers(live.url, live.key);
  if (after !== null) problems.push(after);
  if (!(await live.finish())) problems.push("the CLI didn't find the live stack afterwards");
  return [...problems, ...leftOf(live.id)];
}

const cases: [name: string, left: () => Promise<string[]>][] = [
  ["a branch switch while the database runs", branchSwitched],
  ["a run killed once up, then run again in its folder", killedThenRunAgain],
  ["a run killed while starting, then run again in its folder", killedWhileStarting],
  ["a run killed, its folder deleted, then a run in another checkout", killedThenFolderDeleted],
  ["another checkout's live database, beside a start and delete", anotherLeftRunning],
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
  // Deletes every stack this run started that's still there, found by its ID or by a folder
  // under this run's own, in case a case stopped before it kept the ID, and then its clones.
  const mine = stacks()
    .filter((s) => ids.includes(s.id) || under(s.root, root))
    .map((s) => s.id);
  for (const id of new Set([...ids, ...mine])) {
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
  rmSync(root, { recursive: true, force: true, maxRetries: 5, retryDelay: 1000 });
}

console.log(`\nstack-proof of ${ref} (${commit.slice(0, 7)}):\n${results.join("\n")}`);
if (failed) process.exitCode = 1;
