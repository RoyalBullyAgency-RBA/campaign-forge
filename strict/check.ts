// The whole check, part by part (strict/parts.ts). A part whose key has a pass on this machine is skipped.
// Usage: bun run check. CHECK_FULL=1 reuses only the strict suite; only ORCHESTRATOR_TRUSTED=1 records passes.
import { check } from "./parts.ts";
import { runCheck } from "./passes.ts";
import { root } from "./process.ts";

process.exit(runCheck(root, check));
