// The whole check, part by part (strict/parts.ts). A part whose key has a pass on this machine is skipped.
// Usage: bun run check. CHECK_FULL=1 reuses only the strict suite; only ORCHESTRATOR_TRUSTED=1 records passes.
import { specMap } from "../e2e/spec-map.ts";
import { checkOf } from "./parts.ts";
import { runCheck } from "./passes.ts";
import { root } from "./process.ts";

const started = Date.now();
const status = runCheck(root, checkOf(root, specMap));
const seconds = Math.round((Date.now() - started) / 1000);
console.log(`check ${status === 0 ? "passed" : "failed"} in ${String(Math.floor(seconds / 60))}m ${String(seconds % 60)}s`);
process.exit(status);
