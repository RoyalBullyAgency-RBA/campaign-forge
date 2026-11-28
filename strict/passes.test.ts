// Keys the strict suite in throwaway repos, and runs test-once there with a fake suite and its own home folder.
import { execFileSync, spawnSync } from "node:child_process";
import { cpSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { afterAll, expect, test } from "vitest";
import { partKey } from "./passes.ts";
import { strictSuite } from "./strict-suite.ts";

const strict = import.meta.dirname;
const created: string[] = [];

afterAll(() => {
  for (const directory of created) rmSync(directory, { recursive: true, force: true, maxRetries: 5 });
});

function makeDirectory(): string {
  const directory = mkdtempSync(join(tmpdir(), "passes-test-"));
  created.push(directory);
  return directory;
}

class Repo {
  readonly root = makeDirectory();

  constructor() {
    this.git("init", "--quiet");
    this.write("package.json", '{ "name": "fixture", "type": "module" }\n');
    this.write("bun.lock", "{ lockfileVersion: 1 }\n");
    this.write("strict/baseline.ts", "export const baseline = 1;\nexport const other = 2;\n");
    this.write("strict/raises.json", "[]\n");
    this.write("strict/eslint-baseline.json", "{}\n");
    this.write("strict/knip-baseline.json", "{}\n");
    this.commit();
  }

  git(...args: string[]): string {
    return execFileSync("git", ["-c", "user.name=Test", "-c", "user.email=test@example.com", ...args], {
      cwd: this.root,
      encoding: "utf8",
      stdio: ["ignore", "pipe", "pipe"],
    });
  }

  write(path: string, text: string): void {
    mkdirSync(dirname(join(this.root, path)), { recursive: true });
    writeFileSync(join(this.root, path), text);
  }

  read(path: string): string {
    return readFileSync(join(this.root, path), "utf8");
  }

  commit(): void {
    this.git("add", "--all");
    this.git("commit", "--quiet", "--allow-empty", "-m", "change");
  }

  key(): string {
    return partKey(this.root, strictSuite);
  }
}

test.concurrent("a file checked out with CRLF and the same file written with LF give the same key", () => {
  const repo = new Repo();
  repo.git("config", "core.autocrlf", "true");
  rmSync(join(repo.root, "strict/baseline.ts"));
  repo.git("checkout", "--", "strict/baseline.ts");
  expect(repo.read("strict/baseline.ts")).toBe("export const baseline = 1;\r\nexport const other = 2;\r\n");
  const checkedOut = repo.key();

  repo.write("strict/baseline.ts", "export const baseline = 1;\nexport const other = 2;\n");
  expect(repo.key()).toBe(checkedOut);
});

test.concurrent("editing raises or a baseline keeps the key, editing the scripts or the lockfile changes it", () => {
  const repo = new Repo();
  const committed = repo.key();
  repo.write("strict/raises.json", '[{ "tool": "eslint" }]\n');
  repo.write("strict/eslint-baseline.json", '{ "src/a.ts": {} }\n');
  repo.write("strict/knip-baseline.json", '{ "src/b.ts": {} }\n');
  expect(repo.key()).toBe(committed);
  repo.commit();
  expect(repo.key()).toBe(committed);

  repo.write("strict/baseline.ts", "export const baseline = 2;\n");
  const scriptEdited = repo.key();
  expect(scriptEdited).not.toBe(committed);

  repo.write("bun.lock", "{ lockfileVersion: 2 }\n");
  expect(repo.key()).not.toBe(scriptEdited);
});

/** A repo whose strict suite only counts its runs, in a log outside the repo. */
function makeSuiteRepo(): { repo: Repo; home: string; once: (env?: NodeJS.ProcessEnv) => string; runs: () => number } {
  const repo = new Repo();
  for (const name of ["test-once.ts", "passes.ts", "process.ts", "strict-suite.ts"]) {
    cpSync(join(strict, name), join(repo.root, "strict", name));
  }
  repo.write("package.json", '{ "name": "fixture", "type": "module", "scripts": { "test:strict": "node suite.js" } }\n');
  repo.write("suite.js", 'import { appendFileSync } from "node:fs";\n\nappendFileSync(process.env.SUITE_LOG, "ran\\n");\n');
  repo.commit();
  const home = makeDirectory();
  const log = join(makeDirectory(), "runs.log");
  const once = (env: NodeJS.ProcessEnv = {}) => {
    const output = spawnSync(process.execPath, ["strict/test-once.ts"], {
      cwd: repo.root,
      encoding: "utf8",
      // The orchestrator may be running these tests trusted; each run here is trusted only if it says so.
      env: { ...process.env, ORCHESTRATOR_TRUSTED: undefined, HOME: home, USERPROFILE: home, SUITE_LOG: log, ...env },
    });
    expect(output.status, output.stderr).toBe(0);
    return output.stdout;
  };
  const runs = () => (existsSync(log) ? readFileSync(log, "utf8").split("\n").filter(Boolean).length : 0);
  return { repo, home, once, runs };
}

const passesIn = (home: string) => {
  const directory = join(home, ".cache", "campaign-forge", "passes");
  return existsSync(directory) ? readdirSync(directory) : [];
};

test.concurrent("without ORCHESTRATOR_TRUSTED=1 a passing run records no pass, so the next run runs the suite again", () => {
  const { home, once, runs } = makeSuiteRepo();
  once();
  expect(passesIn(home)).toEqual([]);
  expect(once()).not.toContain("skipped");
  expect(runs()).toBe(2);
});

test.concurrent("with ORCHESTRATOR_TRUSTED=1 a passing run records a pass, and the next run skips the suite", () => {
  const { home, once, runs } = makeSuiteRepo();
  once({ ORCHESTRATOR_TRUSTED: "1" });
  expect(passesIn(home)).toHaveLength(1);
  expect(once({ ORCHESTRATOR_TRUSTED: "1" })).toMatch(/^test:strict skipped: /);
  expect(once()).toMatch(/^test:strict skipped: /);
  expect(runs()).toBe(1);
});
