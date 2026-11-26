// Publishes to a bare repo in a temporary directory.
import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, expect, test } from "vitest";
import { markdown, publishProof, runDirectory, screenshotsIn, webBase, type Proof } from "./proof-branch.ts";

const created: string[] = [];

afterAll(() => {
  for (const directory of created) rmSync(directory, { recursive: true, force: true, maxRetries: 5 });
});

function makeDirectory(): string {
  const directory = mkdtempSync(join(tmpdir(), "proof-test-"));
  created.push(directory);
  return directory;
}

const git = (cwd: string, ...args: string[]) => execFileSync("git", args, { cwd, encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] }).trim();

/** A checkout with a commit on main, and a bare remote that has it. */
function makeRepos(): { checkout: string; remote: string } {
  const checkout = makeDirectory();
  const remote = makeDirectory();
  git(remote, "init", "--quiet", "--bare");
  git(checkout, "init", "--quiet", "--initial-branch", "main");
  git(checkout, "config", "user.name", "Test");
  git(checkout, "config", "user.email", "test@example.com");
  writeFileSync(join(checkout, "app.txt"), "app\n");
  git(checkout, "add", "app.txt");
  git(checkout, "commit", "--quiet", "-m", "app");
  git(checkout, "push", "--quiet", remote, "main");
  return { checkout, remote };
}

function proofOf(checkout: string, remote: string, directory: string, names: string[]): Proof {
  const screenshots = names.map((name) => {
    const path = join(makeDirectory(), name);
    writeFileSync(path, Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, ...Buffer.from(name)]));
    return { name, path };
  });
  return { cwd: checkout, remote, directory, screenshots, message: `Screenshots in ${directory}` };
}

test("the first proof starts the orphan branch, with only the screenshots, and leaves the rest as it was", () => {
  const { checkout, remote } = makeRepos();
  const main = git(remote, "rev-parse", "main");
  const status = git(checkout, "status", "--porcelain");
  const commit = publishProof(proofOf(checkout, remote, "one", ["a.png", "b c.png"]));
  expect(git(remote, "rev-parse", "proof")).toBe(commit);
  expect(git(remote, "rev-list", "--count", "proof")).toBe("1");
  expect(git(remote, "ls-tree", "-r", "--name-only", "proof").split("\n")).toEqual(["one/a.png", "one/b c.png"]);
  expect(git(remote, "rev-parse", "main")).toBe(main);
  expect(git(checkout, "branch", "--list", "proof")).toBe("");
  expect(git(checkout, "status", "--porcelain")).toBe(status);
});

test("a later proof is added on top of the branch, including someone else's push", () => {
  const { checkout, remote } = makeRepos();
  const first = publishProof(proofOf(checkout, remote, "one", ["a.png"]));
  const other = makeRepos().checkout;
  const second = publishProof(proofOf(other, remote, "two", ["a.png"]));
  const third = publishProof(proofOf(checkout, remote, "three", ["a.png"]));
  expect(git(remote, "rev-list", "proof").split("\n")).toEqual([third, second, first]);
  expect(git(remote, "ls-tree", "-r", "--name-only", "proof").split("\n")).toEqual(["one/a.png", "three/a.png", "two/a.png"]);
});

test("a rejected push is tried again, and never forced", () => {
  const { checkout, remote } = makeRepos();
  publishProof(proofOf(checkout, remote, "one", ["a.png"]));
  writeFileSync(join(remote, "hooks", "pre-receive"), "#!/bin/sh\n[ -f rejected ] && exit 0\ntouch rejected\nexit 1\n", {
    mode: 0o755,
  });
  const commit = publishProof(proofOf(checkout, remote, "two", ["a.png"]));
  expect(git(remote, "rev-parse", "proof")).toBe(commit);
  expect(git(remote, "rev-list", "--count", "proof")).toBe("2");
  writeFileSync(join(remote, "hooks", "pre-receive"), "#!/bin/sh\nexit 1\n", { mode: 0o755 });
  expect(() => publishProof(proofOf(checkout, remote, "three", ["a.png"]))).toThrow("could not push to proof");
  expect(git(remote, "rev-parse", "proof")).toBe(commit);
});

test("the Markdown links each screenshot at its commit on GitHub", () => {
  for (const url of [
    "https://github.com/RoyalBullyAgency-RBA/campaign-forge.git",
    "git@github.com:RoyalBullyAgency-RBA/campaign-forge.git",
    "https://github.com/RoyalBullyAgency-RBA/campaign-forge",
  ]) {
    expect(webBase(url)).toBe("https://github.com/RoyalBullyAgency-RBA/campaign-forge");
  }
  const proof = proofOf(makeDirectory(), "origin", "20261126-1200-abc1234", ["sign in.png"]);
  expect(markdown(webBase("https://github.com/o/r.git"), "f00d", proof, "`e2e/x.spec.ts` at abc1234")).toBe(
    [
      "### Screenshots",
      "",
      "`e2e/x.spec.ts` at abc1234",
      "",
      "![sign in](https://github.com/o/r/blob/f00d/20261126-1200-abc1234/sign%20in.png?raw=true)",
    ].join("\n"),
  );
});

test("two runs started in the same second at the same commit each collect only their own screenshots", () => {
  const now = new Date("2026-11-26T12:00:00.000Z");
  const results = makeDirectory();
  const runs = [runDirectory("abc1234", now), runDirectory("abc1234", now)];
  expect(runs[0]).toMatch(/^20261126-120000-abc1234-[0-9a-f]{8}$/);
  expect(runs[1]).not.toBe(runs[0]);
  const outputs = runs.map((run, index) => {
    const output = join(results, run);
    mkdirSync(join(output, `spec-${String(index)}-chromium`), { recursive: true });
    writeFileSync(join(output, `spec-${String(index)}-chromium`, `run-${String(index)}.png`), "png");
    return output;
  });
  for (const [index, output] of outputs.entries()) {
    expect(screenshotsIn(output).map(({ name }) => name)).toEqual([`run-${String(index)}.png`]);
  }
});
