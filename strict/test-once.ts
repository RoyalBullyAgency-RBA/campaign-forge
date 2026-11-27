// Runs the strict tools' own tests, unless they already passed on this machine for exactly these inputs.
// Usage: bun run test:strict:once
import { execFileSync, spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { repoPath, root } from "./process.ts";

/** What the tests read besides the strict folder: the scripts, the installed packages, the configs they copy. */
const inputs = ["package.json", "bun.lock", "tsconfig.app.json", "tsconfig.node.json"];
/** Rewritten by `bun run strict:prune` and `bun run strict:presets:prune`; the tests write their own. */
const unread = new Set(
  ["eslint", "tsc", "deno-check", "deno-lint", "dependency-cruiser"].map((tool) => `strict/${tool}-baseline.json`),
);
/** What the tests run, besides this Node. */
const tools = ["git", "deno"];

const strictFiles = readdirSync(join(root, "strict"), { recursive: true, withFileTypes: true })
  .filter((entry) => entry.isFile())
  .map((entry) => repoPath(join(entry.parentPath, entry.name)))
  .filter((file) => !unread.has(file));

const hash = createHash("sha256").update(`node ${process.version} ${process.platform}\n`);
for (const tool of tools) hash.update(`${tool} ${execFileSync(tool, ["--version"], { encoding: "utf8" })}\n`);
for (const file of [...strictFiles, ...inputs].sort()) {
  hash.update(`${file}\n`).update(readFileSync(join(root, file))).update("\n");
}
const key = hash.digest("hex").slice(0, 16);

const passes = join(homedir(), ".cache", "campaign-forge", "strict-tests");
const pass = join(passes, key);
if (existsSync(pass)) {
  console.log(`test:strict skipped: it passed on this machine for exactly these inputs (${key})`);
} else {
  const { status } = spawnSync("bun run test:strict --allowOnly=false", { cwd: root, stdio: "inherit", shell: true });
  if (status !== 0) process.exit(status ?? 1);
  mkdirSync(passes, { recursive: true });
  writeFileSync(pass, `${new Date().toISOString()}\n`);
}
