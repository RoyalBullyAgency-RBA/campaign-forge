// Runs one Playwright spec, commits the screenshots it saved to the orphan branch
// `proof`, pushes it, and prints Markdown for a PR that shows them.
// Usage: bun run proof <spec>
//
// A spec saves a screenshot with `page.screenshot({ path: test.info().outputPath("name.png") })`.
// A `*signed-in.spec.ts` runs on the live test account, as `bun run test:signed-in` does; any
// other spec runs against the fake backend. Nothing is published unless the spec passes.
// PROOF_REMOTE names another remote, URL or path to push to than origin.
import { spawnSync } from "node:child_process";
import { existsSync } from "node:fs";
import { join, resolve } from "node:path";
import { markdown, publishProof, runDirectory, screenshotsIn, webBase } from "./proof-branch.ts";
import { repoPath, root } from "./process.ts";

const [spec, ...rest] = process.argv.slice(2);
if (spec === undefined || rest.length > 0 || !existsSync(resolve(root, spec))) {
  console.error("Usage: bun run proof <spec>, one Playwright spec that saves its screenshots in test.info().outputPath()");
  process.exit(2);
}
const file = repoPath(spec);
const signedIn = file.endsWith("signed-in.spec.ts");

function git(args: string[]): string {
  const { status, stdout, stderr } = spawnSync("git", args, { cwd: root, encoding: "utf8" });
  if (status !== 0) throw new Error(`git ${args.join(" ")} exited ${String(status)}\n${stderr}`);
  return stdout.trim();
}

const head = git(["rev-parse", "--short", "HEAD"]);
const directory = runDirectory(head);
const output = join(root, "test-results", "proof", directory);

// A fake-backend spec runs as `bun run test:e2e` runs it: e2e/isolation/run.ts starts the app and the
// browser and runs Playwright under the guard, with these arguments passed on to it.
const playwright = join(root, "node_modules", "@playwright", "test", "cli.js");
const command = signedIn
  ? [playwright, "test", "--config", "playwright.signed-in.config.ts", "--output", output, file]
  : [join(root, "e2e", "isolation", "run.ts"), "--output", output, file];
const run = spawnSync(process.execPath, command, { cwd: root, stdio: "inherit" });
if (run.status !== 0) {
  console.error(`\n${file} failed, so nothing was published`);
  process.exit(run.status ?? 1);
}

const screenshots = screenshotsIn(output);
const names = screenshots.map(({ name }) => name);
const repeated = names.filter((name, index) => names.indexOf(name) !== index);
if (screenshots.length === 0) {
  console.error(`\n${file} saved no screenshot: save each with page.screenshot({ path: test.info().outputPath("name.png") })`);
  process.exit(1);
}
if (repeated.length > 0) {
  console.error(`\nTwo screenshots have the same name: ${[...new Set(repeated)].join(", ")}`);
  process.exit(1);
}

const remote = process.env["PROOF_REMOTE"] ?? "origin";
const url = remote === "origin" ? git(["remote", "get-url", "origin"]) : remote;
const proof = { cwd: root, remote, directory, screenshots, message: `Screenshots of ${file} at ${head}` };
const commit = publishProof(proof);
console.log(`\nPushed ${commit} to proof. For the PR:\n`);
console.log(markdown(webBase(url), commit, proof, `\`${file}\` at ${head}`));
