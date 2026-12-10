// Runs one test file of either kind and writes a JUnit report of it:
//   node scripts/test.ts <test file> <junit report>
// A journey (tests/e2e/) runs in Playwright against the built app, anything else in Vitest. A
// journey or a database test (tests/db/) gets this checkout's own fresh database, deleted again
// when the file has run. .orchestrator.json names this as the repo's `test`: a run tries a
// reviewer's finding with it in a checkout nobody prepared, so, like the check, it installs first.
import { buildToServe, destroy, Failed, run, start, testEnv, tool } from "./stack.ts";

const [given, junit] = process.argv.slice(2);
if (!given || !junit) {
  console.error("usage: node scripts/test.ts <test file> <junit report>");
  process.exit(2);
}
const file = given.split("\\").join("/");
const journey = file.startsWith("tests/e2e/");
const usesDatabase = journey || file.startsWith("tests/db/");

if (!run("bun", ["install", "--frozen-lockfile"])) process.exit(1);

let passed = false;
try {
  const env = usesDatabase ? await testEnv(start()) : {};
  passed = journey
    ? buildToServe() &&
      tool("node_modules/@playwright/test/cli.js", ["test", file, "--reporter=list,junit"], {
        ...env,
        PLAYWRIGHT_JUNIT_OUTPUT_NAME: junit,
      })
    : tool(
        "node_modules/vitest/vitest.mjs",
        ["run", file, "--reporter=default", "--reporter=junit", `--outputFile.junit=${junit}`],
        env,
      );
} catch (error) {
  if (!(error instanceof Failed)) throw error;
  console.error(error.message);
} finally {
  if (usesDatabase) destroy();
}
process.exitCode = passed ? 0 : 1;
