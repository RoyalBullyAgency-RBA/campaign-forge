// The whole check, part by part (strict/parts.ts). A part whose key has a pass on this machine is skipped.
// Usage: bun run check. CHECK_FULL=1 reuses only the strict suite; only ORCHESTRATOR_TRUSTED=1 records passes.
// CHECK_PART=<name> runs one part; `node strict/check.ts --list` prints the parts' names as JSON, one CI job each.
import { specMap } from "../e2e/spec-map.ts";
import { checkOf } from "./parts.ts";
import { partNames, runCheck } from "./passes.ts";
import { root } from "./process.ts";

const check = checkOf(root, specMap);
if (process.argv.includes("--list")) {
  console.log(JSON.stringify(partNames(check)));
  process.exit(0);
}

const started = Date.now();
const status = runCheck(root, check);
const seconds = Math.round((Date.now() - started) / 1000);
console.log(`check ${status === 0 ? "passed" : "failed"} in ${String(Math.floor(seconds / 60))}m ${String(seconds % 60)}s`);
process.exit(status);
