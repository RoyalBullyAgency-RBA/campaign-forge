// Keys the check's parts in throwaway repos, and runs a check of fake parts there with its own passes folder.
import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { afterAll, expect, test } from "vitest";
import { specMap } from "../e2e/spec-map.ts";
import type { SpecMap } from "./e2e-specs.ts";
import { checkOf } from "./parts.ts";
import { partKeys, partNames, runCheck, type Check, type Part, type Step } from "./passes.ts";
import { root } from "./process.ts";

const created: string[] = [];

/** The fixture's one spec, covering nothing but the shared app shell. */
const map: SpecMap = { shared: ["src/main.tsx"], specs: { "e2e/smoke.spec.ts": [] } };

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
    this.write("strict/check.ts", "// the check\n");
    this.write("tsconfig.app.json", "{}\n");
    this.write("src/main.tsx", "export {};\n");
    this.write("supabase/functions/hello/index.ts", "export {};\n");
    this.write("e2e/smoke.spec.ts", "export {};\n");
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

  /** Each part's key, by name. */
  keys(): Map<string, string> {
    const check = checkOf(this.root, map);
    const keys = partKeys(this.root, check);
    return new Map(check.parts.map(({ name }, index) => [name, keys[index] ?? ""]));
  }

  key(): string {
    return this.keys().get("strict suite") ?? "";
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

test.concurrent("lint and presets runs again when the default branch changes a baseline or renames a file, not for its other commits", () => {
  const repo = new Repo();
  repo.git("update-ref", "refs/remotes/origin/main", "HEAD");
  repo.git("switch", "--quiet", "-c", "work");
  const lint = () => repo.keys().get("lint and presets");
  /** A commit pushed to the default branch, which this branch hasn't merged. */
  const onMain = (change: () => void) => {
    repo.git("switch", "--quiet", "--detach", "refs/remotes/origin/main");
    change();
    repo.commit();
    repo.git("update-ref", "refs/remotes/origin/main", "HEAD");
    repo.git("switch", "--quiet", "work");
  };
  const before = lint();
  onMain(() => {
    repo.write("src/other.tsx", "export const other = 1;\n");
  });
  expect(lint()).toBe(before);
  onMain(() => {
    repo.write("strict/eslint-baseline.json", '{ "src/main.tsx": {} }\n');
  });
  const baselined = lint();
  expect(baselined).not.toBe(before);
  onMain(() => repo.git("mv", "src/main.tsx", "src/app.tsx"));
  expect(lint()).not.toBe(baselined);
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

/** The names of the parts whose keys differ. */
function changed(before: Map<string, string>, after: Map<string, string>): string[] {
  return [...before].filter(([name, key]) => after.get(name) !== key).map(([name]) => name);
}

test.concurrent("changing a file under supabase/functions changes the keys of the parts that read it and no other", () => {
  const repo = new Repo();
  const before = repo.keys();
  repo.write("supabase/functions/hello/index.ts", "export const hello = 1;\n");
  // deno lint and the baselines read the functions too.
  expect(changed(before, repo.keys())).toEqual(["lint and presets", "functions tests"]);
});

test.concurrent.each(["bun.lock", "package.json", "tsconfig.app.json", "strict/check.ts"])(
  "changing %s changes every part's key",
  (path) => {
    const repo = new Repo();
    const before = repo.keys();
    repo.write(path, `${repo.read(path)} `);
    expect(changed(before, repo.keys())).toEqual([...before.keys()]);
  },
);

test.concurrent("a file at the root that no part claims changes every part's key, one under docs none", () => {
  const repo = new Repo();
  const before = repo.keys();
  repo.write("docs/notes.md", "# Notes\n");
  repo.commit();
  expect(changed(before, repo.keys())).toEqual([]);

  repo.write("unknown.config.ts", "export {};\n");
  expect(changed(before, repo.keys())).toEqual([...before.keys()]);
});


/** A node step that appends `line` to the file in RUNS_LOG. */
const appendStep = (line: string): Step => ["node", "-e", `require("fs").appendFileSync(process.env.RUNS_LOG, "${line} ")`];
const appendRun = (line: string): Part["command"] => [appendStep(line)];

/** A check of two fake parts that only count their runs, in a log outside the repo. */
function makeCheckRepo() {
  const repo = new Repo();
  const log = join(makeDirectory(), "runs.log");
  const passes = join(makeDirectory(), "passes");
  const fake: Check = {
    parts: [
      { name: "app", command: appendRun("app"), reads: (path) => path.startsWith("src/") },
      { name: "suite", command: appendRun("suite"), reads: (path) => path.startsWith("strict/"), reusedWhenFull: true },
    ],
    global: (path) => ["package.json", "bun.lock", "tsconfig.app.json"].includes(path),
    affectsNoCheck: (path) => path.startsWith("supabase/") || path.startsWith("e2e/"),
  };
  const lines: string[] = [];
  const run = (env: NodeJS.ProcessEnv = {}) => {
    // The orchestrator may be running these tests full or as one part; each run here is only if it says so.
    const status = runCheck(repo.root, fake, {
      env: { ...process.env, CHECK_FULL: undefined, CHECK_PART: undefined, RUNS_LOG: log, ...env },
      passes,
      log: (line) => lines.push(line),
    });
    expect(status).toBe(0);
  };
  const runs = () => (existsSync(log) ? readFileSync(log, "utf8").split(" ").filter(Boolean) : []);
  const recorded = () => (existsSync(passes) ? readdirSync(passes) : []);
  return { repo, run, runs, recorded, lines, passes, log, fake };
}

test.concurrent("a file no part claims fails the check, naming it, before any part runs", () => {
  const { repo, runs, lines, passes, log, fake } = makeCheckRepo();
  repo.write("unknown.config.ts", "export {};\n");
  const status = runCheck(repo.root, fake, {
    env: { ...process.env, CHECK_FULL: undefined, CHECK_PART: undefined, RUNS_LOG: log },
    passes,
    log: (line) => lines.push(line),
  });
  expect(status).toBe(1);
  expect(runs()).toEqual([]);
  expect(lines).toEqual([
    "no part reads unknown.config.ts: add each to a part's reads, or to affectsNoCheck, in strict/parts.ts",
  ]);
});

test.concurrent("a passing run records each part's pass; the next runs skip each part in one line with its key", () => {
  const { run, runs, recorded, lines } = makeCheckRepo();
  run();
  expect(recorded()).toHaveLength(2);
  lines.length = 0;
  run();
  run();
  expect(runs()).toEqual(["app", "suite"]);
  expect(lines).toHaveLength(4);
  for (const line of lines) expect(line).toMatch(/^(app|suite) skipped: .* \([0-9a-f]{16}\)$/);
});

test.concurrent("a part whose files change while the check runs records no pass, and runs again next time", () => {
  const { repo, runs, recorded, passes, log, fake } = makeCheckRepo();
  // As an editor saving a file the app part reads, while the check runs.
  const edit: Step = ["node", "-e", "require('fs').writeFileSync('src/edited.ts', 'export const edited = 1;')"];
  const [app, suite] = fake.parts;
  if (app === undefined || suite === undefined) throw new Error("the fake check has two parts");
  const check: Check = { ...fake, parts: [{ ...app, command: [...app.command, edit] }, suite] };
  const options = { env: { ...process.env, CHECK_FULL: undefined, CHECK_PART: undefined, RUNS_LOG: log }, passes, log: () => undefined };
  expect(runCheck(repo.root, check, options)).toBe(0);
  expect(recorded()).toHaveLength(1);
  expect(runCheck(repo.root, fake, options)).toBe(0);
  expect(runs()).toEqual(["app", "suite", "app"]);
});

test.concurrent("a change runs again only the parts that read it", () => {
  const { repo, run, runs } = makeCheckRepo();
  run();
  repo.write("src/main.tsx", "export const main = 1;\n");
  run();
  expect(runs()).toEqual(["app", "suite", "app"]);
});

test.concurrent("with CHECK_FULL=1 every part runs except one reused when full whose key passed", () => {
  const { run, runs } = makeCheckRepo();
  run();
  run({ CHECK_FULL: "1" });
  expect(runs()).toEqual(["app", "suite", "app"]);
});

test.concurrent("a failing part stops the check, and the parts after it neither run nor record a pass", () => {
  const repo = new Repo();
  const log = join(makeDirectory(), "runs.log");
  const passes = join(makeDirectory(), "passes");
  const status = runCheck(
    repo.root,
    {
      parts: [
        { name: "passes", command: appendRun("passes"), reads: () => true },
        { name: "fails", command: [["node", "-e", "process.exit(3)"]], reads: () => true },
        { name: "after", command: appendRun("after"), reads: () => true },
      ],
      global: () => false,
      affectsNoCheck: () => false,
    },
    { env: { ...process.env, CHECK_PART: undefined, RUNS_LOG: log }, passes, log: () => undefined },
  );
  expect(status).toBe(3);
  expect(readFileSync(log, "utf8")).toBe("passes ");
  expect(readdirSync(passes)).toHaveLength(1);
});

test.concurrent("a part's steps run in order without a shell, and the first that fails stops the part with its code", () => {
  const repo = new Repo();
  const log = join(makeDirectory(), "runs.log");
  // Each would mean something else to cmd.exe or sh, so it reaches node unchanged only without a shell.
  const argument = String.raw`a  b "c" 'd' && e | f > g %PATH% $HOME ^ "\" \\`;
  const status = runCheck(
    repo.root,
    {
      parts: [
        {
          name: "steps",
          command: [
            ["node", "-e", 'require("fs").appendFileSync(process.env.RUNS_LOG, process.argv[1] + "|")', argument],
            ["node", "-e", "process.exit(3)"],
            appendStep("after"),
          ],
          reads: () => true,
        },
      ],
      global: () => false,
      affectsNoCheck: () => false,
    },
    { env: { ...process.env, RUNS_LOG: log }, passes: join(makeDirectory(), "passes"), log: () => undefined },
  );
  expect(status).toBe(3);
  expect(readFileSync(log, "utf8")).toBe(`${argument}|`);
});

test.concurrent("a part's key tells apart commands whose arguments join to the same text", () => {
  const repo = new Repo();
  const keyOf = (command: Part["command"]) =>
    partKeys(repo.root, { parts: [{ name: "part", command, reads: () => true }], global: () => false, affectsNoCheck: () => false })[0];
  const keys = [[["bun", "run", "a"]], [["bun", "run a"]], [["bun"], ["run", "a"]]] satisfies Part["command"][];
  expect(new Set(keys.map(keyOf)).size).toBe(keys.length);
});

test.concurrent("a step whose program cannot start fails the part", () => {
  const repo = new Repo();
  const lines: string[] = [];
  const status = runCheck(
    repo.root,
    {
      parts: [{ name: "missing", command: [["no-such-program-anywhere"]], reads: () => true }],
      global: () => false,
      affectsNoCheck: () => false,
    },
    { env: process.env, passes: join(makeDirectory(), "passes"), log: (line) => lines.push(line) },
  );
  expect(status).toBe(1);
  expect(lines).toContain("missing failed");
});

test.concurrent("a part that always runs is never skipped and never recorded", () => {
  const repo = new Repo();
  const log = join(makeDirectory(), "runs.log");
  const passes = join(makeDirectory(), "passes");
  const always: Check = {
    parts: [{ name: "always", command: appendRun("always"), reads: () => true, alwaysRuns: true }],
    global: () => false,
    affectsNoCheck: () => false,
  };
  const options = { env: { ...process.env, CHECK_FULL: undefined, CHECK_PART: undefined, RUNS_LOG: log }, passes, log: () => undefined };
  expect(runCheck(repo.root, always, options)).toBe(0);
  expect(runCheck(repo.root, always, options)).toBe(0);
  expect(readFileSync(log, "utf8")).toBe("always always ");
  expect(existsSync(passes) ? readdirSync(passes) : []).toEqual([]);
});

/** A check of three fake parts that only count their runs, as CI's jobs see it: one job per listed name. */
function makeSplitCheck() {
  const repo = new Repo();
  const log = join(makeDirectory(), "runs.log");
  const check: Check = {
    parts: [
      { name: "app", command: appendRun("app"), reads: (path) => path.startsWith("src/") },
      { name: "suite", command: appendRun("suite"), reads: (path) => path.startsWith("strict/"), reusedWhenFull: true },
      { name: "e2e smoke.spec.ts", command: appendRun("smoke"), reads: () => true, alwaysRuns: true },
    ],
    global: (path) => ["package.json", "bun.lock"].includes(path),
    affectsNoCheck: () => false,
  };
  const run = (passes: string, part?: string) =>
    runCheck(repo.root, check, {
      env: { ...process.env, CHECK_FULL: "1", CHECK_PART: part, RUNS_LOG: log },
      passes,
      log: () => undefined,
    });
  const runs = () => (existsSync(log) ? readFileSync(log, "utf8").split(" ").filter(Boolean) : []);
  const recorded = (passes: string) => (existsSync(passes) ? readdirSync(passes).sort() : []);
  return { check, run, runs, recorded };
}

test.concurrent("one run per listed part runs each part of the whole check once, recording the passes the whole check records", () => {
  const { check, run, runs, recorded } = makeSplitCheck();
  const whole = join(makeDirectory(), "passes");
  expect(run(whole)).toBe(0);
  const wholeRuns = runs();

  const split = join(makeDirectory(), "passes");
  for (const name of partNames(check)) expect(run(split, name)).toBe(0);
  expect(runs().slice(wholeRuns.length)).toEqual(wholeRuns);
  expect(recorded(split)).toEqual(recorded(whole));
});

test.concurrent("CHECK_PART naming no part fails and runs nothing", () => {
  const { run, runs } = makeSplitCheck();
  expect(run(join(makeDirectory(), "passes"), "nothing")).toBe(1);
  expect(runs()).toEqual([]);
});

test.concurrent("two parts with one name can't be listed, since a job runs a part by its name", () => {
  const { check } = makeSplitCheck();
  const [first] = check.parts;
  if (first === undefined) throw new Error("the fake check has parts");
  expect(() => partNames({ ...check, parts: [...check.parts, first] })).toThrow(/app/);
});

test.concurrent("`node strict/check.ts --list` prints, as JSON, each part of the real check once, in order", () => {
  const listed: unknown = JSON.parse(execFileSync("node", ["strict/check.ts", "--list"], { cwd: root, encoding: "utf8" }));
  const names = checkOf(root, specMap).parts.map(({ name }) => name);
  expect(listed).toEqual(names);
  expect(new Set(names).size).toBe(names.length);
});

test.concurrent("a part's command runs without CHECK_PART, so a check it runs inside, such as the strict suite's tests, runs whole", () => {
  const repo = new Repo();
  const log = join(makeDirectory(), "runs.log");
  const check: Check = {
    parts: [
      {
        name: "suite",
        command: [["node", "-e", "require('fs').appendFileSync(process.env.RUNS_LOG, String(process.env.CHECK_PART))"]],
        reads: () => true,
      },
    ],
    global: () => false,
    affectsNoCheck: () => false,
  };
  const status = runCheck(repo.root, check, {
    env: { ...process.env, CHECK_FULL: "1", CHECK_PART: "suite", RUNS_LOG: log },
    passes: join(makeDirectory(), "passes"),
    log: () => undefined,
  });
  expect(status).toBe(0);
  expect(readFileSync(log, "utf8")).toBe("undefined");
});
