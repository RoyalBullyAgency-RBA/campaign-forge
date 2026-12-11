// The one check: node scripts/check.ts, from a clean checkout. GitHub runs this same command.
//
// It installs, then runs each step in order and stops at the first that fails, naming it. It
// starts this checkout's own database on its own ports and deletes it at the end, pass or fail,
// so two checkouts can run it at once. Each tool runs as itself: nothing is cached, skipped or
// counted here.
import {
  buildToServe,
  destroy,
  Failed,
  rowsOwed,
  run,
  start,
  supabase,
  testEnv,
  tool,
} from "./stack.ts";

let env: Record<string, string> | null = null;
const tests = () => {
  if (!env) throw new Error("The database step comes before the tests.");
  return env;
};

const steps: [name: string, passes: () => boolean | Promise<boolean>][] = [
  ["install", () => run("bun", ["install", "--frozen-lockfile"])],
  ["format", () => tool("node_modules/prettier/bin/prettier.cjs", ["--check", "."])],
  ["types", () => tool("node_modules/typescript/bin/tsc", ["--noEmit"])],
  ["lint", () => tool("node_modules/eslint/bin/eslint.js", [".", "--max-warnings", "0"])],
  [
    // Every migration over the rows before it, then the database's own tests (supabase/tests).
    "database",
    async () => {
      const owed = rowsOwed();
      env = await testEnv(start());
      const tested = supabase(["test", "db"]);
      for (const line of owed) console.error(line);
      return tested && owed.length === 0;
    },
  ],
  ["unit tests", () => tool("node_modules/vitest/vitest.mjs", ["run"], tests())],
  // Production's build, for Cloudflare's Workers, as Lovable deploys it.
  ["build", () => tool("node_modules/vite/bin/vite.js", ["build"])],
  [
    "browser tests",
    () => buildToServe() && tool("node_modules/@playwright/test/cli.js", ["test"], tests()),
  ],
  ["proof", () => tool("tests/proof/check.ts", [])],
];

let failed: string | null = null;
// The step running when a database call fails: any step that uses the database, not only its own.
let running = "";
try {
  for (const [name, passes] of steps) {
    running = name;
    console.log(`\ncheck: ${name}`);
    if (!(await passes())) {
      failed = name;
      break;
    }
  }
} catch (error) {
  if (!(error instanceof Failed)) throw error;
  console.error(error.message);
  failed = running;
} finally {
  destroy();
}

if (failed) {
  console.error(`\ncheck: failed at the ${failed} step.`);
  process.exitCode = 1;
} else {
  console.log("\ncheck: passed.");
}
