// The key of the app's build for the fake runs: a hash of every file vite may read, tracked or not, as it is on disk.
// e2e/serve.ts builds once per key, so every spec of a check, and the next check while the app is unchanged, serves
// the same build.
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";

/** The files of these folders that the build reads besides the app's own. */
const builtFrom = new Set(["e2e/serve.ts", "e2e/build-key.ts", "e2e/fake/host.ts"]);

/** What vite never reads for the app. Anything else counts: an unknown file can only cost a build, never reuse one. */
const notBuilt = (path: string): boolean =>
  (["e2e/", "strict/", "supabase/", "docs/", ".github/"].some((folder) => path.startsWith(folder)) && !builtFrom.has(path)) ||
  /^[^/]+\.md$/.test(path);

/**
 * The `VITE_` variables the build would read from `env`, which win over the .env files. e2e/serve.ts sets the three
 * Supabase ones itself, and NODE_ENV, so those never differ.
 */
const viteVariables = (env: NodeJS.ProcessEnv) =>
  Object.entries(env)
    .filter(([name]) => name.startsWith("VITE_") && !name.startsWith("VITE_SUPABASE_"))
    .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
    .map(([name, value]) => `${name}=${value ?? ""}`)
    .join("\n");

export function buildKey(root: string, env: NodeJS.ProcessEnv = process.env): string {
  const git = (...args: string[]) => execFileSync("git", ["ls-files", "-z", ...args], { cwd: root, encoding: "utf8" });
  // Vite reads the .env files at the root even where git ignores them, such as .env.local.
  const listed = git("--cached", "--others", "--exclude-standard") + git("--others", "--ignored", "--exclude-standard", "--", ".env*");
  const paths = [...new Set(listed.split("\0").filter((path) => path !== "" && !notBuilt(path)))].sort();
  const hash = createHash("sha256").update(`node ${process.version}\n${viteVariables(env)}\n`);
  for (const path of paths) {
    const file = join(root, path);
    // A tracked file deleted on disk is listed too.
    hash.update(`${path}\0`).update(existsSync(file) ? readFileSync(file) : "deleted").update("\0");
  }
  return hash.digest("hex").slice(0, 16);
}
