// Runs one test file of either kind and writes a JUnit report of it:
//   node tests/run-one.mjs <test file> <junit report>
// A browser journey (tests/e2e/) runs in Playwright, anything else in Vitest. .orchestrator.json
// names this as the repo's `test`, which a run uses to try a reviewer's finding.
import { spawnSync } from "node:child_process";

const [file, junit] = process.argv.slice(2);
if (!file || !junit) {
  console.error("usage: node tests/run-one.mjs <test file> <junit report>");
  process.exit(2);
}

const journey = file.split("\\").join("/").startsWith("tests/e2e/");
const [script, args, env] = journey
  ? [
      "node_modules/@playwright/test/cli.js",
      ["test", file, "--reporter=list,junit"],
      { PLAYWRIGHT_JUNIT_OUTPUT_NAME: junit },
    ]
  : [
      "node_modules/vitest/vitest.mjs",
      ["run", file, "--reporter=default", "--reporter=junit", `--outputFile.junit=${junit}`],
      {},
    ];

const result = spawnSync(process.execPath, [script, ...args], {
  stdio: "inherit",
  env: { ...process.env, ...env },
});
process.exit(result.status ?? 1);
