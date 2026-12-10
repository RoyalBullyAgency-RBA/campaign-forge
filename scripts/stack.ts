// This checkout's own Supabase, app and ports, so two checkouts that run at once never meet. The
// CLI's experimental stack keys a stack by the folder it's started from and gives it free ports.
//
// Only Node's built-ins are imported here and in what imports this: the check runs before the install.
import { spawnSync } from "node:child_process";
import {
  copyFileSync,
  cpSync,
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { createServer } from "node:net";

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
export function supabaseSays(args: string[]): Said {
  const result = spawnSync("bun", cli(args), {
    stdio: ["ignore", "pipe", "inherit"],
    encoding: "utf8",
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

/**
 * Deletes this checkout's stack and its data. Nothing happens when there is none. When the CLI
 * can't delete it, the folder stays, so the next run here, which deletes it first, tries again:
 * without the folder, nothing would point at the stack any more.
 */
export function destroy() {
  if (!existsSync(BUILT)) return;
  if (!supabaseSays(["stack", "destroy", "--yes"]).ok) {
    console.error(
      `This checkout's database wasn't deleted. The next run here deletes it first, or run: bun x supabase --workdir ${BUILT} stack destroy --yes`,
    );
    return;
  }
  rmSync(BUILT, { recursive: true, force: true });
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

/**
 * A fresh stack whose database was built the way production's was: each migration in order, over
 * the rows that were there when it ran.
 */
export function start(): Stack {
  const started = startedOrOnceMore(() => {
    destroy();
    build();
    const said = supabaseSays(["start", "--exclude", UNUSED, "--eager", "--output-format", "json"]);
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
  const said: unknown = JSON.parse(started.out);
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
