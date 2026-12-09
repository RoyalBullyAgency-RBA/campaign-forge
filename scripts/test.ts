// Runs one test file of either kind and writes a JUnit report of it:
//   node scripts/test.ts <test file> <junit report>
// A browser journey (tests/e2e/) runs in Playwright, anything else in Vitest. A journey or a
// database test gets this checkout's own fresh database, deleted again when the file has run.
// .orchestrator.json names this as the repo's `test`, which a run uses to try a reviewer's finding.
import { destroy, Failed, run, start, testEnv } from "./stack.ts";

const [given, junit] = process.argv.slice(2);
if (!given || !junit) {
  console.error("usage: node scripts/test.ts <test file> <junit report>");
  process.exit(2);
}
const file = given.split("\\").join("/");
const journey = file.startsWith("tests/e2e/");
const usesDatabase = journey || file.startsWith("tests/db/");

let passed = false;
try {
  const env = usesDatabase ? await testEnv(start()) : {};
  passed = journey
    ? run(
        process.execPath,
        ["node_modules/@playwright/test/cli.js", "test", file, "--reporter=list,junit"],
        {
          ...env,
          PLAYWRIGHT_JUNIT_OUTPUT_NAME: junit,
        },
      )
    : run(
        process.execPath,
        [
          "node_modules/vitest/vitest.mjs",
          "run",
          file,
          "--reporter=default",
          "--reporter=junit",
          `--outputFile.junit=${junit}`,
        ],
        env,
      );
} catch (error) {
  if (!(error instanceof Failed)) throw error;
  console.error(error.message);
} finally {
  if (usesDatabase) destroy();
}
process.exitCode = passed ? 0 : 1;
