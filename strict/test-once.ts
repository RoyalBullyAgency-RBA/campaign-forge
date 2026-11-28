// Runs the strict tools' own tests, unless they already passed on this machine for exactly what they read.
// Usage: bun run test:strict:once. Only the orchestrator's run (ORCHESTRATOR_TRUSTED=1) records a pass.
import { spawnSync } from "node:child_process";
import { hasPass, partKey, recordPass } from "./passes.ts";
import { root } from "./process.ts";
import { strictSuite } from "./strict-suite.ts";

const key = partKey(root, strictSuite);
if (hasPass(key)) {
  console.log(`test:strict skipped: it passed on this machine for exactly what it reads (${key})`);
} else {
  const { status } = spawnSync(strictSuite.command, { cwd: root, stdio: "inherit", shell: true });
  if (status !== 0) process.exit(status ?? 1);
  if (process.env.ORCHESTRATOR_TRUSTED === "1") recordPass(key);
}
