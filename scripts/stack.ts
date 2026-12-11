// This checkout's own Supabase, app and ports, so two checkouts that run at once never meet. The
// CLI's experimental stack keys a stack by the folder it's started from and the git branch, and
// gives it free ports. A branch can change while a run goes on, so after the start every call
// names the stack by the ID the start said.
//
// Only Node's built-ins are imported here and in what imports this: the check runs before the install.
import { spawnSync } from "node:child_process";
import { randomBytes } from "node:crypto";
import {
  copyFileSync,
  cpSync,
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  realpathSync,
  rmSync,
  statSync,
  writeFileSync,
} from "node:fs";
import { createServer } from "node:net";
import { posix, resolve, win32 } from "node:path";

import { portsFor } from "../tests/support/fakes.ts";
import { rowsMissing, withRows, type Migration } from "./rows.ts";

/**
 * What no ticket could come to need stays off: the dashboard, logs and the pooler, and realtime
 * and edge functions, which this app is built without. Postgres, auth, the data API, Storage and
 * mail are what's left: mail is a mailbox on this machine that catches everything the auth server
 * sends, so no email leaves. A ticket can't change this file, so a part of Supabase a plan needs
 * is switched on here before its run starts.
 */
const UNUSED = "realtime,functions,studio,analytics,pooler";

/**
 * The folder the stack is started from: supabase/'s config, lock and tests, and its migrations
 * with each one's rows put in after it (rows.ts). Made new for every start, and ignored by git.
 */
const BUILT = ".stack";

/**
 * The ID of the stack this checkout's last start made, kept until that stack is deleted. The CLI
 * finds a stack by the folder and the git branch it's run from, so after a branch switch here it
 * no longer finds the stack it started; every call after the start, and the next run's delete
 * when this one was killed, names the stack by this ID instead.
 */
const STARTED = `${BUILT}/started-stack-id`;

/**
 * The name of the stack this checkout's last start made, written before the start, so a run
 * killed before its start said the ID leaves the stack findable by name.
 */
const NAMED = `${BUILT}/started-stack-name`;

/**
 * What every stack started here is named before a part of its own, so no two starts share a
 * name, a start never takes over an old stack, and a later start can tell this script's stacks
 * from anyone else's. A stack of this name whose folder is gone was left by a run that was killed
 * in a checkout since deleted, such as a worker's worktree: nobody can reach it, so the next
 * start on this machine deletes it. Stacks of other names are never touched.
 */
export const PREFIX = "campaign-forge-check-";

/**
 * Where this run's database answers, the keys the app and the tests use, and the mailbox that
 * catches what the auth server sends.
 */
export type Stack = {
  url: string;
  publishableKey: string;
  secretKey: string;
  anonKey: string;
  mailbox: string;
};

/** The run can't go on, for a reason the message gives. */
export class Failed extends Error {}

/** Runs a program, showing what it prints, and says whether it succeeded. */
export function run(program: string, args: string[], env: Record<string, string> = {}): boolean {
  const result = spawnSync(program, args, {
    stdio: "inherit",
    env: { ...process.env, ...env },
    windowsHide: true,
  });
  if (result.error) throw result.error;
  return result.status === 0;
}

/** Runs one of the repo's own tools from node_modules, under the Node running this script. */
export const tool = (script: string, args: string[], env?: Record<string, string>) =>
  run(process.execPath, [script, ...args], env);

const cli = (args: string[]) => ["x", "supabase", "--workdir", BUILT, ...args];

/** Runs the Supabase CLI on this checkout's stack and shows what it prints. */
export const supabase = (args: string[]) => run("bun", cli(args));

/** Whether a CLI command succeeded, and what it printed. */
export type Said = { ok: boolean; out: string };

/** The same, keeping what it prints for the caller to read. */
export const supabaseSays = (args: string[]): Said => says(cli(args));

/**
 * Runs the CLI on the machine's stacks, which it finds by ID whichever folder they were started
 * from, so it works whether or not this checkout's folder is there.
 */
const stacksSay = (args: string[]): Said =>
  says(["x", "supabase", "stack", ...args], { SUPABASE_EXPERIMENTAL_STACK: "1" });

function says(args: string[], env: Record<string, string> = {}): Said {
  const result = spawnSync("bun", args, {
    stdio: ["ignore", "pipe", "inherit"],
    encoding: "utf8",
    env: { ...process.env, ...env },
    windowsHide: true,
  });
  if (result.error) throw result.error;
  // When it failed, what it printed is the reason: show it.
  if (result.status !== 0) console.error(result.stdout);
  return { ok: result.status === 0, out: result.stdout };
}

function migrations(): Migration[] {
  if (!existsSync("supabase/migrations")) return [];
  return readdirSync("supabase/migrations")
    .filter((file) => file.endsWith(".sql"))
    .map((file) => {
      const rows = `supabase/rows/${file}`;
      return {
        name: file.slice(0, -".sql".length),
        sql: readFileSync(`supabase/migrations/${file}`, "utf8"),
        rows: existsSync(rows) ? readFileSync(rows, "utf8") : null,
      };
    });
}

/**
 * One line for each table a migration makes without rows for later migrations to run over. The
 * check fails on any after it has built the database and run its tests, so one run says this and
 * whatever else is wrong with the same migration.
 */
export const rowsOwed = (): string[] => rowsMissing(migrations());

function build() {
  rmSync(BUILT, { recursive: true, force: true });
  mkdirSync(`${BUILT}/supabase/migrations`, { recursive: true });
  for (const file of ["config.jsonc", "supabase.lock"]) {
    copyFileSync(`supabase/${file}`, `${BUILT}/supabase/${file}`);
  }
  cpSync("supabase/tests", `${BUILT}/supabase/tests`, { recursive: true });
  try {
    for (const { file, sql } of withRows(migrations())) {
      writeFileSync(`${BUILT}/supabase/migrations/${file}`, sql);
    }
  } catch (error) {
    throw new Failed(error instanceof Error ? error.message : String(error));
  }
}

export type Listed = { id: string; name: string; root: string };

/**
 * Whether this is a whole stack ID. `--stack` also takes a stack's name or the start of an ID, so
 * a damaged ID file holding "6b" would name whichever stack's ID starts so: only whole IDs are
 * passed to it.
 */
export const isStackId = (id: string) => /^[0-9a-f]{64}$/.test(id);

/** What a CLI answer says under a key, or "" when it says nothing there. */
const answer = (from: unknown, key: string): string => {
  const value: unknown =
    typeof from === "object" && from !== null
      ? Object.getOwnPropertyDescriptor(from, key)?.value
      : undefined;
  return typeof value === "string" ? value : "";
};

/**
 * The stacks `supabase stack list --output-format json` says, by their ID, name and folder, or
 * null when it failed or said something else: then nothing can be told about any stack, so
 * nothing is deleted. A stack without a full ID can't be named safely, so it isn't listed.
 */
export function stacksFrom(said: Said): Listed[] | null {
  if (!said.ok) return null;
  let all: unknown;
  try {
    all = JSON.parse(said.out);
  } catch {
    return null;
  }
  const stacks: unknown =
    typeof all === "object" && all !== null
      ? Object.getOwnPropertyDescriptor(all, "stacks")?.value
      : undefined;
  if (!Array.isArray(stacks)) return null;
  return stacks
    .map((stack: unknown) => ({
      id: answer(stack, "id"),
      name: answer(stack, "name"),
      root: answer(stack, "project_root"),
    }))
    .filter((stack) => isStackId(stack.id));
}

/** Every stack on this machine, or null when the CLI can't say. */
const listed = (): Listed[] | null => stacksFrom(stacksSay(["list", "--output-format", "json"]));

/**
 * Whether a folder is gone: only when the system says it doesn't exist and says its drive does.
 * A folder it can't read may still be a live checkout's, and so may one on a drive this process
 * can't see, such as a drive another session substituted or mapped, or, on Windows, a folder that
 * isn't a Windows path at all, such as one from WSL.
 */
export function folderGone(
  path: string,
  stat: (path: string) => unknown = statSync,
  platform: string = process.platform,
): boolean {
  if (platform === "win32" && !/^([A-Za-z]:[\\/]|\\\\[^\\]+\\[^\\]+)/.test(path)) return false;
  const drive = (platform === "win32" ? win32 : posix).parse(path).root;
  if (missing(() => stat(drive)) !== false) return false;
  return missing(() => stat(path)) === true;
}

/** Whether a look at a path says it's missing: true, there: false, or anything else: null. */
function missing(look: () => unknown): boolean | null {
  try {
    look();
    return false;
  } catch (error) {
    const code: unknown =
      error instanceof Error ? Object.getOwnPropertyDescriptor(error, "code")?.value : undefined;
    return code === "ENOENT" ? true : null;
  }
}

/** The stacks this script started whose folder is gone. One that doesn't say its folder is kept. */
export const orphansOf = (stacks: Listed[], gone: (folder: string) => boolean): Listed[] =>
  stacks.filter((stack) => stack.name.startsWith(PREFIX) && stack.root !== "" && gone(stack.root));

/** A folder as the system names it, through any link, junction or substituted drive. */
function real(path: string): string {
  let named: string;
  try {
    named = realpathSync.native(path);
  } catch {
    named = resolve(path);
  }
  // Windows ignores case.
  return process.platform === "win32" ? named.toLowerCase() : named;
}

/** Whether two paths name the same folder. */
export const sameFolder = (a: string, b: string) => real(a) === real(b);

/** What a checkout kept of the stack it started: its ID and its name, or "" for either it lacks. */
export type Kept = { id: string; name: string };

/**
 * The IDs of this checkout's stacks: the one its start kept, any stack of the name it kept (a
 * start stopped before it said the ID), and any other stack started from this folder. Null when
 * the stacks couldn't be listed: then .stack and what it kept stay, for the next run.
 */
export function toDelete(
  stacks: Listed[] | null,
  kept: Kept,
  here: (folder: string) => boolean,
): string[] | null {
  if (stacks === null) return null;
  const found = stacks
    .filter(
      (stack) =>
        (kept.name !== "" && stack.name === kept.name) || (stack.root !== "" && here(stack.root)),
    )
    .map((stack) => stack.id);
  return [...new Set([kept.id, ...found])].filter(isStackId);
}

/** Deletes a stack by its ID, and says whether it's gone: deleted now, or already gone before. */
function destroyed(id: string): boolean {
  if (!isStackId(id)) return false;
  if (stacksSay(["destroy", "--yes", "--stack", id]).ok) return true;
  const left = listed();
  return left !== null && !left.some((stack) => stack.id === id);
}

const keptIn = (file: string) => (existsSync(file) ? readFileSync(file, "utf8").trim() : "");

/** What this run's start named and started, kept in memory too, in case .stack goes while it runs. */
const thisRun: Kept = { id: "", name: "" };

/** What deleting a checkout's stacks does to the machine, given so a test can stand in for it. */
export type Tools = {
  folder: () => boolean;
  kept: () => Kept;
  list: () => Listed[] | null;
  here: (folder: string) => boolean;
  destroyById: (id: string) => boolean;
  clear: () => void;
  say: (line: string) => void;
};

/**
 * Deletes this checkout's stacks (toDelete), whatever branch is out now, and says whether none is
 * left. Without .stack, such as after a `git clean -fdx` during a run, it deletes what this run
 * started, by what it kept in memory. When the stacks can't be listed or one can't be deleted,
 * .stack and what it kept stay, so the next run here, which deletes them first and won't start
 * until it has, tries again: without them, nothing would point at the stack any more.
 */
export function destroyWith(tools: Tools, run: Kept): boolean {
  const folder = tools.folder();
  const kept = folder ? tools.kept() : run;
  if (!folder && kept.id === "" && kept.name === "") return true;
  const ids = toDelete(tools.list(), kept, folder ? tools.here : () => false);
  if (ids === null) {
    const byId = isStackId(kept.id) ? ` bun x supabase stack destroy --yes --stack ${kept.id}` : "";
    tools.say(
      [
        "The database tool couldn't list its stacks, so this checkout's database may still be there. The next run here tries again before it starts.",
        `This checkout kept the stack ID ${kept.id || "(none)"} and the name ${kept.name || "(none)"}.`,
        byId === ""
          ? `To delete it now, find the stack of that name in: bun x supabase stack list, then run: bun x supabase stack destroy --yes --stack <its ID>`
          : `To delete it now, run:${byId}`,
      ].join("\n"),
    );
    return false;
  }
  const left = ids.filter((id) => !tools.destroyById(id));
  if (left.length > 0) {
    tools.say(
      `This checkout's database wasn't deleted. The next run here deletes it before it starts, or run: bun x supabase stack destroy --yes${left.map((id) => ` --stack ${id}`).join("")}`,
    );
    return false;
  }
  tools.clear();
  return true;
}

/** Deletes this checkout's stacks: destroyWith, on this machine. */
export const destroy = (): boolean =>
  destroyWith(
    {
      folder: () => existsSync(BUILT),
      kept: () => ({ id: keptIn(STARTED), name: keptIn(NAMED) }),
      list: listed,
      here: (folder) => sameFolder(folder, BUILT),
      destroyById: destroyed,
      clear: () => {
        rmSync(BUILT, { recursive: true, force: true });
        delete process.env["SUPABASE_STACK"];
        thisRun.id = "";
        thisRun.name = "";
      },
      say: console.error,
    },
    thisRun,
  );

/**
 * Deletes every stack this script started whose folder is gone, so a run killed in a checkout
 * that was then deleted leaves nothing running for good. A live checkout's stack always has its
 * folder, and stacks under any other name are left alone.
 */
function destroyOrphans() {
  for (const stack of orphansOf(listed() ?? [], folderGone)) {
    console.error(
      `Deleting a database whose checkout is gone (${stack.root}), left by a run that was stopped.`,
    );
    if (!destroyed(stack.id)) {
      console.error(
        `It wasn't deleted. Run: bun x supabase stack destroy --yes --stack ${stack.id}`,
      );
    }
  }
}

// The CLI's words when it loses touch with the process that runs a stack while asking it to start.
const LOST_TOUCH = "the request outcome is uncertain";

/**
 * Starts a stack, and once more when the CLI lost touch with it on the way. That failure is the
 * CLI's own: seen once in about 130 starts, with a second check running beside the first.
 * Nothing of the change has run by then, so it's the one thing the check tries twice, and it says
 * so. Any other failure, such as a migration's, stands.
 */
export function startedOrOnceMore(startOnce: () => Said, say: (line: string) => void): Said {
  const first = startOnce();
  if (first.ok || !first.out.includes(LOST_TOUCH)) return first;
  say(
    "The database tool lost touch with its own stack while starting it. Nothing of the change has run yet, so the stack is started once more.",
  );
  return startOnce();
}

/** The last lines the process that ran a stack logged. The CLI names the file, and deleting the stack deletes it. */
function ownerLog(said: string): string {
  const file = /owner log: (.+?owner\.log)/.exec(said)?.[1]?.replaceAll("\\\\", "\\");
  if (file === undefined || !existsSync(file)) return "";
  return readFileSync(file, "utf8").trim().split("\n").slice(-40).join("\n");
}

const text = (from: unknown, key: string): string => {
  const value: unknown =
    typeof from === "object" && from !== null
      ? Object.getOwnPropertyDescriptor(from, key)?.value
      : undefined;
  if (typeof value !== "string" || value === "") {
    throw new Failed(`supabase start didn't say its ${key}.`);
  }
  return value;
};

/** What `supabase start --output-format json` said, or the run fails with what it said instead. */
export function startReply(out: string): unknown {
  try {
    const said: unknown = JSON.parse(out);
    return said;
  } catch {
    throw new Failed(`supabase start said something other than its JSON:\n${out}`);
  }
}

/**
 * A fresh stack whose database was built the way production's was: each migration in order, over
 * the rows that were there when it ran.
 */
export function start(): Stack {
  // A stack named from outside isn't this checkout's: this run starts and names its own.
  delete process.env["SUPABASE_STACK"];
  destroyOrphans();
  const started = startedOrOnceMore(() => {
    if (!destroy()) {
      throw new Failed(
        "This checkout's last database is still there, so a new one isn't started over it: what it says above is why.",
      );
    }
    build();
    const name = `${PREFIX}${randomBytes(6).toString("hex")}`;
    writeFileSync(NAMED, name);
    thisRun.name = name;
    const said = supabaseSays([
      "start",
      "--stack",
      name,
      "--exclude",
      UNUSED,
      "--eager",
      "--output-format",
      "json",
    ]);
    const log = said.ok ? "" : ownerLog(said.out);
    if (log !== "") console.error(log);
    return said;
  }, console.error);
  if (!started.ok) {
    throw new Failed(
      [
        "The database didn't build. Is Docker running?",
        'If a migration is named above, it failed over the rows that were there before it. Production has rows like them, so change the migration to carry them: a default, a backfill before a "not null", a copy before a drop.',
        "If a _rows_after_ file is named, the rows in supabase/rows don't fit the tables as their migration left them.",
      ].join("\n"),
    );
  }
  const said = startReply(started.out);
  const id = text(said, "id");
  writeFileSync(STARTED, id);
  thisRun.id = id;
  // Every CLI call from here, this run's and its tests', opens this stack by its ID.
  process.env["SUPABASE_STACK"] = id;
  writeFileSync(KEPT, KEEP_WORLD);
  if (!supabaseSays(["db", "query", "--file", resolve(KEPT)]).ok) {
    throw new Failed("This run's first rows couldn't be kept for its journeys: why is above.");
  }
  const env: unknown =
    typeof said === "object" && said !== null
      ? Object.getOwnPropertyDescriptor(said, "env")?.value
      : undefined;
  return {
    url: text(env, "API_URL"),
    publishableKey: text(env, "PUBLISHABLE_KEY"),
    secretKey: text(env, "SECRET_KEY"),
    anonKey: text(env, "ANON_KEY"),
    mailbox: text(env, "MAILPIT_URL"),
  };
}

/**
 * Keeps a copy of every row the stack started with, in a schema of its own that the app's data API
 * doesn't serve, and a function that puts them back: world.restore(). Each journey starts from
 * them (tests/e2e/fixtures.ts), so what its screens list is what it made, the same on every run,
 * and never what a test before it left. Tables are put back in an order where each comes after
 * the tables it points at. The app's triggers run as the rows go back, as they did when the
 * stack's rows were first put in, so the first client reads as edited just now on every journey.
 * They aren't switched off: that changes the schema, and the data API stops to reload it, which
 * delays the journey's first reads. Only tables this role may empty and fill are kept: the auth
 * and storage servers' own bookkeeping, which no test changes, is left alone.
 */
const KEPT = `${BUILT}/keep-world.sql`;
const KEEP_WORLD = `do $keep$
declare
  t record;
begin
  create schema world;
  revoke all on schema world from public;
  create table world.kept (
    position int primary key, source regclass not null, copy text not null, columns text not null
  );
  for t in
    with recursive tables as (
      select c.oid, n.nspname, c.relname
      from pg_class c join pg_namespace n on n.oid = c.relnamespace
      where c.relkind = 'r' and n.nspname in ('public', 'auth', 'storage')
        and c.relname not in ('schema_migrations', 'migrations')
        and has_table_privilege(c.oid, 'select') and has_table_privilege(c.oid, 'insert')
        and has_table_privilege(c.oid, 'truncate')
    ), depth as (
      select oid, 0 as level from tables
      union all
      select f.conrelid, d.level + 1
      from depth d
      join pg_constraint f on f.contype = 'f' and f.confrelid = d.oid and f.conrelid <> d.oid
      join tables x on x.oid = f.conrelid
      where d.level < 20
    )
    select tables.oid, tables.nspname, tables.relname, max(level) as level
    from tables join depth using (oid)
    group by tables.oid, tables.nspname, tables.relname
    order by level, nspname, relname
  loop
    execute format('create table world.%I as table %I.%I', t.nspname || '__' || t.relname, t.nspname, t.relname);
    insert into world.kept
    select coalesce(max(position), 0) + 1, t.oid, t.nspname || '__' || t.relname,
      (select string_agg(quote_ident(attname), ', ' order by attnum) from pg_attribute
       where attrelid = t.oid and attnum > 0 and not attisdropped and attgenerated = '')
    from world.kept;
  end loop;

  create function world.restore() returns void language plpgsql as $restore$
  declare
    k record;
  begin
    execute (select 'truncate ' || string_agg(source::text, ', ') || ' cascade' from world.kept);
    for k in select * from world.kept order by position loop
      execute format(
        'insert into %s (%s) overriding system value select %s from world.%I',
        k.source, k.columns, k.columns, k.copy
      );
    end loop;
  end
  $restore$;
end
$keep$`;

/** Puts this run's database back to the rows it started with, as each journey begins. */
export function startOver(): void {
  if (!supabaseSays(["db", "query", "select world.restore()"]).ok) {
    throw new Failed("This run's database couldn't be put back to its first rows: why is above.");
  }
}

/** A port nothing is listening on. */
export function freePort(): Promise<number> {
  return new Promise((resolve, reject) => {
    const server = createServer();
    server.on("error", reject);
    server.listen(0, "127.0.0.1", () => {
      const address = server.address();
      server.close(() => {
        if (typeof address === "object" && address) resolve(address.port);
        else reject(new Error("The system gave no free port."));
      });
    });
  });
}

/**
 * What the tests and the app under test are told about this run's database and ports. LOCAL_ in
 * the names keeps them apart from production's settings, which the app reads as SUPABASE_*. Each
 * outside service's fake (tests/fakes/index.ts) gets a port of its own, as FAKE_<NAME>_PORT.
 */
export async function testEnv(stack: Stack): Promise<Record<string, string>> {
  // Read here, not at the top: a fake may import what the install brings, and this file is
  // imported before the install.
  const { FAKES } = await import("../tests/fakes/index.ts");
  return {
    LOCAL_SUPABASE_URL: stack.url,
    LOCAL_SUPABASE_PUBLISHABLE_KEY: stack.publishableKey,
    LOCAL_SUPABASE_SECRET_KEY: stack.secretKey,
    LOCAL_SUPABASE_ANON_KEY: stack.anonKey,
    LOCAL_MAILBOX_URL: stack.mailbox,
    APP_PORT: String(await freePort()),
    ...(await portsFor(FAKES)),
  };
}

/**
 * Builds the app for the journeys to use: the same app as production's build, for Node instead of
 * Cloudflare's Workers, so `node .output/server/index.mjs` serves it on this run's port.
 */
export const buildToServe = () =>
  tool("node_modules/vite/bin/vite.js", ["build"], { NITRO_PRESET: "node-server" });
