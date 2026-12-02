// The strict tools' own tests as a part of the check, and what they read.
import type { Part } from "./passes.ts";

/** What the tests read besides the strict folder: the scripts, the installed packages, the configs they copy. */
const inputs = new Set([
  "package.json",
  "bun.lock",
  "tsconfig.json",
  "tsconfig.app.json",
  "tsconfig.node.json",
  "supabase/functions/deno.json",
]);

/**
 * In the strict folder but never read by its tests: the baselines and raises are rewritten by the prunes and the tests
 * write their own, `proof.ts` is only the command around `proof-branch.ts`, and the edge function types are only
 * named by the real functions' config.
 */
const unread = (path: string) =>
  /^strict\/[^/]+-baseline\.json$/.test(path) ||
  path === "strict/raises.json" ||
  path === "strict/proof.ts" ||
  path.startsWith("strict/types/");

export const strictSuite: Part = {
  name: "strict suite",
  command: [["bun", "run", "test:strict", "--allowOnly=false"]],
  reads: (path) => inputs.has(path) || (path.startsWith("strict/") && !unread(path)),
};
