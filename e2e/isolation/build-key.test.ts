// One build serves every spec while the app is unchanged, and any change the build may read makes a new one.
import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { afterAll, expect, test } from "vitest";
import { buildKey } from "../build-key.ts";

const created: string[] = [];
afterAll(() => {
  for (const directory of created) rmSync(directory, { recursive: true, force: true });
});

function makeRepo() {
  const root = mkdtempSync(join(tmpdir(), "build-key-"));
  created.push(root);
  const write = (path: string, text: string) => {
    mkdirSync(dirname(join(root, path)), { recursive: true });
    writeFileSync(join(root, path), text);
  };
  execFileSync("git", ["init", "--quiet"], { cwd: root });
  write("src/main.tsx", "export {};\n");
  write("index.html", "<div id=root></div>\n");
  write("e2e/serve.ts", "// serves\n");
  write("e2e/auth.spec.ts", "// a spec\n");
  write("strict/check.ts", "// the check\n");
  write(".gitignore", ".env.local\n");
  execFileSync("git", ["add", "--all"], { cwd: root });
  return { root, write, key: () => buildKey(root) };
}

test.each([
  ["a spec", "e2e/auth.spec.ts"],
  ["the check", "strict/check.ts"],
  ["an edge function", "supabase/functions/hello/index.ts"],
  ["a note", "NOTES.md"],
])("editing %s keeps the build", (_, path) => {
  const repo = makeRepo();
  const before = repo.key();
  repo.write(path, "// edited\n");
  expect(repo.key()).toBe(before);
});

test("a VITE_ variable in the environment makes a new build; the ones e2e/serve.ts sets itself, and NODE_ENV, don't", () => {
  const repo = makeRepo();
  const plain = buildKey(repo.root, {});
  expect(buildKey(repo.root, { VITE_FEATURE: "on" })).not.toBe(plain);
  expect(buildKey(repo.root, { VITE_SUPABASE_URL: "http://elsewhere", NODE_ENV: "test" })).toBe(plain);
});

test.each([
  ["an app file", "src/main.tsx"],
  ["a new app file, not yet tracked", "src/new.tsx"],
  ["the page", "index.html"],
  ["the server that builds it", "e2e/serve.ts"],
  ["an env file", ".env"],
  ["an env file git ignores", ".env.local"],
  ["an unknown file at the root", "vite.extra.ts"],
])("editing %s makes a new build", (_, path) => {
  const repo = makeRepo();
  const before = repo.key();
  repo.write(path, "// edited\n");
  expect(repo.key()).not.toBe(before);
});
