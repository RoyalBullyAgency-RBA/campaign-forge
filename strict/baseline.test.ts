// Runs the real `bun run strict`, `bun run lint` and `bun run strict:prune` scripts in temporary git repos.
import { execFile, spawnSync } from "node:child_process";
import { cpSync, mkdirSync, mkdtempSync, readFileSync, renameSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { pathToFileURL } from "node:url";
import { afterAll, expect, test } from "vitest";
import { overListedTitle, unneededTitle } from "./baseline.ts";

const strict = import.meta.dirname;
const baselineFile = "strict/eslint-baseline.json";
const raisesFile = "strict/raises.json";
const anyRule = "@typescript-eslint/no-explicit-any";
const suppressionRule = "@typescript-eslint/ban-ts-comment";
const created: string[] = [];

afterAll(() => {
  for (const directory of created) rmSync(directory, { recursive: true, force: true, maxRetries: 5 });
});

interface Result {
  status: number | null;
  output: string;
  /** The last 60 lines. */
  end: string;
}

function makeDirectory(): string {
  const directory = mkdtempSync(join(tmpdir(), "strict-test-"));
  created.push(directory);
  return directory;
}

class Repo {
  readonly root: string;

  constructor(root: string) {
    this.root = root;
    symlinkSync(join(dirname(strict), "node_modules"), join(root, "node_modules"), "junction");
  }

  write(path: string, text: string): void {
    mkdirSync(dirname(join(this.root, path)), { recursive: true });
    writeFileSync(join(this.root, path), text);
  }

  remove(path: string): void {
    rmSync(join(this.root, path));
  }

  rename(from: string, to: string): void {
    renameSync(join(this.root, from), join(this.root, to));
  }

  baseline(files: Record<string, Record<string, number>>): void {
    const entries = Object.entries(files).map(([file, rules]): [string, unknown] => [
      file,
      Object.fromEntries(Object.entries(rules).map(([rule, count]) => [rule, { count }])),
    ]);
    this.write(baselineFile, `${JSON.stringify(Object.fromEntries(entries), null, 2)}\n`);
  }

  /** `strict/raises.json` with one raise of `rule` in `file` for ESLint to each count. */
  raises(...raises: { file: string; rule: string; count: number }[]): void {
    const listed = raises.map((raise) => ({ tool: "eslint", ...raise, reason: "an upgrade raised it" }));
    this.write(raisesFile, `${JSON.stringify(listed, null, 2)}
`);
  }

  readBaseline(): unknown {
    return JSON.parse(readFileSync(join(this.root, baselineFile), "utf8"));
  }

  git(...args: string[]): void {
    const env = Object.fromEntries(Object.entries(process.env).filter(([name]) => !/^git_/i.test(name)));
    const options = { cwd: this.root, env, encoding: "utf8" } as const;
    const { status, stderr } = spawnSync("git", ["-c", "core.autocrlf=false", ...args], options);
    if (status !== 0) throw new Error(stderr);
  }

  private gitAs(...args: string[]): void {
    this.git("-c", "user.name=test", "-c", "user.email=test@example.com", ...args);
  }

  commit(...options: string[]): void {
    this.git("add", "--all");
    this.gitAs("commit", "-qm", "change", ...options);
  }

  /** A merge commit even where a fast-forward is possible. */
  merge(branch: string): void {
    this.gitAs("merge", "-q", "--no-ff", "--no-edit", branch);
  }

  /** As if HEAD were pushed to the default branch. */
  push(): void {
    this.git("update-ref", "refs/remotes/origin/main", "HEAD");
  }

  private run(script: string, args: string[], env: NodeJS.ProcessEnv): Promise<Result> {
    const options = { cwd: this.root, env: { ...process.env, ...env }, maxBuffer: 1e8 };
    return new Promise((done) => {
      const child = execFile(process.execPath, [script, ...args], options, (_, stdout, stderr) => {
        const output = stdout + stderr;
        done({ status: child.exitCode, output, end: output.trimEnd().split("\n").slice(-60).join("\n") });
      });
    });
  }

  check(args: string[] = [], env: NodeJS.ProcessEnv = process.env): Promise<Result> {
    return this.run("strict/run.ts", args, env);
  }

  /** `bun run lint`, which the one check runs. */
  lint(args: string[] = [], env: NodeJS.ProcessEnv = {}): Promise<Result> {
    return this.run("strict/lint.ts", args, env);
  }

  prune(): Promise<Result> {
    return this.run("strict/prune.ts", [], {});
  }
}

const header = "export const add = (a: number, b: number): number => a + b;\n";
/** Three of these are over 400 bytes, below which git breaks no file. */
const anys = (count: number, from = 0) =>
  Array.from({ length: count }, (_, index) => {
    const name = `value${String(from + index)}`;
    return `export const ${name} = (someText: any): string => {\n  return typeof someText === "string" ? someText : "${name}";\n};\n`;
  }).join("");

/** A repo on its default branch in which every other tool passes, with no baseline yet. */
function makeRepo(): Repo {
  const repo = new Repo(makeDirectory());
  for (const name of [
    ...["run.ts", "lint.ts", "prune.ts", "process.ts", "trace.ts", "eslint.ts", "baseline.ts", "tools.ts", "no-indirect-deprecated.ts", "no-fixed-waits.ts"],
    ...["generated.js", "eslint.config.js", "dependency-cruiser.js", "dependency-cruiser.preset.js", "deno.json"],
    ...["tsconfig.app.json", "tsconfig.base.json", "tsconfig.functions.json", "tsconfig.functions.preset.json"],
    "tsconfig.node.json",
  ]) {
    cpSync(join(strict, name), join(repo.root, "strict", name));
  }
  // strict/deno.json reads the edge functions' import list.
  for (const name of ["tsconfig.app.json", "tsconfig.node.json", "supabase/functions/deno.json"]) {
    cpSync(join(dirname(strict), name), join(repo.root, name));
  }
  repo.write("package.json", '{ "name": "fixture", "type": "module" }\n');
  repo.write(".gitignore", "node_modules\n");
  repo.write("e2e/example.ts", 'import { one } from "./one";\n\nexport const example = one;\n');
  repo.write("e2e/one.ts", "export const one = 1;\n");
  repo.write("supabase/functions/_shared/text.ts", 'export const text = "hello";\n');
  repo.write(
    "supabase/functions/hello/index.ts",
    'import { text } from "../_shared/text.ts";\n\nDeno.serve(() => new Response(text));\n',
  );
  repo.write("src/main.ts", 'import { add } from "./lib/math";\n\ndocument.title = String(add(1, 2));\n');
  repo.write("src/lib/math.ts", header);
  repo.git("init", "-q", "-b", "main");
  return repo;
}

/** A branch off a default branch that allows three `any`s in old.ts, which has three, and what `entries` adds. */
function makeBaselinedRepo(files: Record<string, string> = {}, entries: Record<string, Record<string, number>> = {}): Repo {
  const repo = makeRepo();
  repo.write("src/lib/old.ts", header + anys(3));
  for (const [path, text] of Object.entries(files)) repo.write(path, text);
  repo.write(
    "src/main.ts",
    'import { add } from "./lib/math";\nimport { value0 } from "./lib/old";\n\ndocument.title = value0(add(1, 2));\n',
  );
  repo.baseline({ "src/lib/old.ts": { [anyRule]: 3 }, ...entries });
  repo.commit();
  repo.push();
  repo.git("switch", "-qc", "work");
  return repo;
}

const eslintConfig = "strict/eslint.config.js";

/**
 * ESLint with only the rule the counts are of, without type information, and without the scripts copied into the
 * fixture. The cases that test only what the baseline allows, the comparison with the default branch and the prune
 * count `any`s, which this finds as the real config does, in a fraction of the time. The real config's own rules, and
 * the scripts run with it, are tested by every case whose repo is made without it.
 */
const anysOnly = `import tseslint from "typescript-eslint";

export default [
  { ignores: ["strict/**"] },
  {
    files: ["**/*.ts"],
    languageOptions: { parser: tseslint.parser },
    plugins: { "@typescript-eslint": tseslint.plugin },
    rules: { "${anyRule}": "error" },
  },
];
`;

/** makeBaselinedRepo, with ESLint counting only `any`s. */
const makeAnysRepo = (files: Record<string, string> = {}, entries: Record<string, Record<string, number>> = {}) =>
  makeBaselinedRepo({ [eslintConfig]: anysOnly, ...files }, entries);

/** Pushes a default branch where old.ts has `count` anys, and returns to the work branch. */
function pushCount(repo: Repo, count: number): void {
  repo.git("switch", "-q", "main");
  repo.write("src/lib/old.ts", header + anys(count));
  repo.baseline({ "src/lib/old.ts": { [anyRule]: count } });
  repo.commit();
  repo.push();
  repo.git("switch", "-q", "work");
}

function renameOld(repo: Repo, name = "src/lib/new.ts"): void {
  repo.rename("src/lib/old.ts", name);
  const main = readFileSync(join(repo.root, "src/main.ts"), "utf8");
  repo.write("src/main.ts", main.replace("./lib/old", name.replace("src/", "./").replace(".ts", "")));
}

function expectPass({ status, output }: Result): void {
  expect(output).toContain("0 problems in 0 files, 0 tools could not run");
  expect(status).toBe(0);
}

const lintPass = "ESLint: 0 problems the baseline does not cover";

function expectLintPass({ status, output }: Result): void {
  expect(output).toContain(lintPass);
  expect(output).not.toContain("allowed");
  expect(output).not.toContain("could not be compared");
  expect(status).toBe(0);
}

/** The counts are in the last 60 lines, under the title. */
function expectCounts(result: Result, title: string, line: string): void {
  expect(result.status).toBe(1);
  expect(result.end).toContain(title);
  expect(result.end.split(title)[1]).toContain(line);
}

function expectExcess(result: Result, title: string, line: string): void {
  expectCounts(result, title, line);
  expect(result.output).toContain("0 tools could not run");
}

function expectNoComparison({ status, end }: Result, reason: string): void {
  expect(status).toBe(1);
  expect(end).toContain("The baseline could not be compared with the default branch");
  expect(end).toContain(reason);
}

const exceeded = "More problems than the baseline allows";
const neverAllowed = "Never allowed in the baseline";
const stale = "Fewer problems than the baseline allows: run bun run strict:prune";
const raised = "Baseline raised above what the default branch allows";
const low = "Baseline below the problems found, within what the default branch allows";
const mergeFirst = "run git merge origin/main first";
const counts = (file: string, rule: string, allowed: number, actual: number) =>
  `${file}  ${rule}  allowed ${String(allowed)}  actual ${String(actual)}`;

test.concurrent("an unchanged repo passes and the check leaves the repo as it was", async () => {
  const repo = makeBaselinedRepo();
  const before = readFileSync(join(repo.root, baselineFile), "utf8");
  expectPass(await repo.check());
  expectLintPass(await repo.lint());
  expect(readFileSync(join(repo.root, baselineFile), "utf8")).toBe(before);
  repo.git("diff", "--exit-code", "HEAD");
  repo.git("diff", "--exit-code", "--cached", "HEAD");
});

test.concurrent("an argument is an error", async () => {
  const { status, output } = await makeBaselinedRepo().check(["src"]);
  expect(status).toBe(2);
  expect(output).toContain("takes no arguments");
});

test.concurrent("a new any fails, in a baselined file and in a new file", async () => {
  const repo = makeBaselinedRepo();
  repo.write("src/lib/old.ts", header + anys(4));
  repo.write("src/lib/math.ts", `export { value9 } from "./fresh";\n${header}`);
  repo.write("src/lib/fresh.ts", anys(1, 9));
  const result = await repo.check();
  expectExcess(result, exceeded, counts("src/lib/old.ts", anyRule, 3, 4));
  expectExcess(result, exceeded, counts("src/lib/fresh.ts", anyRule, 0, 1));
});

test.concurrent("many exceeded, stale and never-allowed counts and the list of every problem leave the end readable", async () => {
  const repo = makeBaselinedRepo();
  repo.write("src/lib/old.ts", header + anys(200));
  for (let index = 0; index < 70; index += 1) repo.write(`src/lib/fresh${String(index)}.ts`, anys(1, index));
  const entries = Array.from({ length: 70 }, (_, index): [string, Record<string, number>] => [
    `src/lib/gone${String(index)}.ts`,
    { [suppressionRule]: 1 },
  ]);
  repo.baseline({ "src/lib/old.ts": { [anyRule]: 3 }, ...Object.fromEntries(entries) });
  const [checked, linted] = [await repo.check(), await repo.lint()];
  for (const [result, titles] of [
    [checked, [stale, neverAllowed, exceeded]],
    [linted, [neverAllowed, raised, exceeded]],
  ] as const) {
    expect(result.status).toBe(1);
    for (const title of titles) expect(result.end).toContain(title);
    expect(result.end).toMatch(/allowed 0 {2}actual 1\nand 46 more$/);
  }
});

test.concurrent("a malformed or missing baseline fails", async () => {
  const repo = makeBaselinedRepo();
  repo.write(baselineFile, `{ "src/lib/old.ts": { "${anyRule}": { "count": "3" } } }`);
  const malformed = await repo.check();
  expect(malformed.status).toBe(1);
  expect(malformed.output).toContain("is not a whole number above 0");
  repo.remove(baselineFile);
  const missing = await repo.check();
  expect(missing.status).toBe(1);
  expect(missing.output).toContain(`${baselineFile} is missing`);
});

test.concurrent("each inline suppression fails: // eslint-disable-next-line, // @ts-expect-error and // deno-lint-ignore", async () => {
  const repo = makeBaselinedRepo();
  // Each on line 2 of its own file.
  const suppressions = [
    ["src/lib/old.ts", "// eslint-disable-next-line", "noInlineConfig", anys(3)],
    ["src/lib/math.ts", "// @ts-expect-error old", suppressionRule, "export const two = 2;\n"],
    ["src/lib/third.ts", "// deno-lint-ignore no-explicit-any", "no-warning-comments", "export const three = 3;\n"],
  ] as const;
  for (const [file, comment, , rest] of suppressions) repo.write(file, `${header}${comment}\n${rest}`);
  const { status, output } = await repo.check();
  expect(status).toBe(1);
  for (const [file, , rule] of suppressions) expect(output).toContain(`${file}:2:1  eslint  ${rule}`);
});

test.concurrent("an inline suppression cannot be baselined", async () => {
  const repo = makeRepo();
  repo.write("src/lib/math.ts", `// @ts-ignore\n${header}`);
  repo.baseline({ "src/lib/math.ts": { [suppressionRule]: 1 } });
  expectExcess(await repo.check(), neverAllowed, counts("src/lib/math.ts", suppressionRule, 0, 1));
});

test.concurrent("fixing fails until pruned", async () => {
  const repo = makeBaselinedRepo();
  repo.write("src/lib/old.ts", header + anys(2));
  expectExcess(await repo.check(), stale, counts("src/lib/old.ts", anyRule, 3, 2));
  expectCounts(await repo.lint(), stale, counts("src/lib/old.ts", anyRule, 3, 2));
  expect((await repo.prune()).status).toBe(0);
  expect(repo.readBaseline()).toEqual({ "src/lib/old.ts": { [anyRule]: { count: 2 } } });
  expectPass(await repo.check());
  expectLintPass(await repo.lint());
  repo.commit();
  expectLintPass(await repo.lint());
});

test.concurrent("a prune lowers counts only through ESLint's --prune-suppressions", async () => {
  const repo = makeAnysRepo();
  const wrapper = join(repo.root, "strict/eslint.ts");
  const text = readFileSync(wrapper, "utf8");
  expect(text).toContain('"--prune-suppressions"');
  // ESLint run without the flag leaves the copy of what is allowed as it was.
  writeFileSync(wrapper, text.replace('"--prune-suppressions"', '"--no-warn-ignored"'));
  repo.write("src/lib/old.ts", header + anys(2));
  const result = await repo.prune();
  expect(result.status).toBe(1);
  expect(result.output).toContain("--prune-suppressions wrote other counts than the check expects");
  expect(repo.readBaseline()).toEqual({ "src/lib/old.ts": { [anyRule]: { count: 3 } } });
});

test.concurrent("a deleted file's entry is stale until pruned", async () => {
  const repo = makeBaselinedRepo();
  repo.remove("src/lib/old.ts");
  repo.write("src/main.ts", 'import { add } from "./lib/math";\n\ndocument.title = String(add(1, 2));\n');
  expectExcess(await repo.check(), stale, counts("src/lib/old.ts", anyRule, 3, 0));
  expect((await repo.prune()).status).toBe(0);
  expect(repo.readBaseline()).toEqual({});
  expectPass(await repo.check());
});

test.concurrent("no-floating-promises and no-misused-promises in an edge function are baselined like any rule", async () => {
  const repo = makeBaselinedRepo();
  const [floating, misused] = ["@typescript-eslint/no-floating-promises", "@typescript-eslint/no-misused-promises"] as const;
  const file = "supabase/functions/hello/index.ts";
  const work = 'const work = (): Promise<string> => Promise.resolve("done");\n';
  repo.write(file, `import { text } from "../_shared/text.ts";\n\nDeno.serve(() => new Response(text));\n${work}work();\n[1].forEach(work);\n`);
  const result = await repo.check();
  for (const rule of [floating, misused]) expectExcess(result, exceeded, counts(file, rule, 0, 1));
  repo.baseline({ "src/lib/old.ts": { [anyRule]: 3 }, [file]: { [floating]: 1, [misused]: 1 } });
  expectPass(await repo.check());
});

test.concurrent("without deno every other tool still runs", async () => {
  const repo = makeBaselinedRepo();
  repo.write("src/lib/math.ts", header.replace("a + b", "String(a + b)"));
  const env = Object.fromEntries(Object.entries(process.env).filter(([name]) => name.toLowerCase() !== "path"));
  const { status, output } = await repo.check([], { ...env, PATH: makeDirectory() });
  expect(status).toBe(1);
  expect(output).toContain("deno check could not run");
  expect(output).toContain("5 tools could not run");
  expect(output).toContain("tsc src  TS2322");
});

test.concurrent("bun run lint passes on an unchanged repo, whatever the other tools find", async () => {
  const repo = makeBaselinedRepo();
  repo.write("src/lib/math.ts", header.replace("a + b", "String(a + b)"));
  expectLintPass(await repo.lint());
});

test.concurrent("bun run lint and bun run strict:prune take no arguments", () => {
  const repo = makeBaselinedRepo();
  for (const script of ["lint.ts", "prune.ts"]) {
    const { status } = spawnSync(process.execPath, [join("strict", script), "src"], { cwd: repo.root });
    expect(status).toBe(2);
  }
});

test.concurrent("bun run lint fails on a new any in a baselined file and ends with its counts", async () => {
  const repo = makeAnysRepo();
  repo.write("src/lib/old.ts", header + anys(4));
  const result = await repo.lint();
  expect(result.status).toBe(1);
  expect(result.end.endsWith(`${exceeded}\n${counts("src/lib/old.ts", anyRule, 3, 4)}`)).toBe(true);
});

test.concurrent("bun run lint fails on a new any in a new file", async () => {
  const repo = makeAnysRepo();
  repo.write("src/lib/math.ts", `export { value9 } from "./fresh";\n${header}`);
  repo.write("src/lib/fresh.ts", anys(1, 9));
  const result = await repo.lint();
  expect(result.status).toBe(1);
  expect(result.end).toMatch(new RegExp(String.raw`src/lib/fresh.ts:1:\d+  ${anyRule}`));
  expect(result.end.split(exceeded)[1]).toContain(counts("src/lib/fresh.ts", anyRule, 0, 1));
});

test.concurrent("bun run lint fails on an inline suppression, a never-allowed entry and a stale one", async () => {
  const repo = makeBaselinedRepo();
  repo.write("src/lib/old.ts", `${header}// eslint-disable-next-line\n${anys(2)}`);
  repo.baseline({ "src/lib/old.ts": { [anyRule]: 3 }, "src/lib/math.ts": { [suppressionRule]: 1 } });
  const result = await repo.lint();
  expect(result.status).toBe(1);
  expect(result.end).toContain("src/lib/old.ts:2:1  eslint");
  expect(result.end.split(neverAllowed)[1]).toContain(counts("src/lib/math.ts", suppressionRule, 0, 1));
  expect(result.end.split(stale)[1]).toContain(counts("src/lib/old.ts", anyRule, 3, 2));
});

// The comparison with the default branch, which `bun run lint` runs.

test.concurrent("a raised baseline on a branch fails, uncommitted and committed", async () => {
  const repo = makeAnysRepo();
  repo.write("src/lib/old.ts", header + anys(4));
  repo.baseline({ "src/lib/old.ts": { [anyRule]: 4 } });
  const line = counts("src/lib/old.ts", anyRule, 3, 4);
  const uncommitted = await repo.lint();
  expectCounts(uncommitted, raised, line);
  expect(uncommitted.end).not.toContain(mergeFirst);
  repo.commit();
  expectCounts(await repo.lint(), raised, line);
  expectCounts(await repo.lint([], { GIT_DIR: makeDirectory() }), raised, line);
});

test.concurrent("a baseline entry for a new file or a new rule fails", async () => {
  const repo = makeAnysRepo();
  repo.write("src/lib/old.ts", `${header + anys(3)}export const raw = eval("1") as string;\n`);
  repo.write("src/lib/math.ts", header + anys(1, 9));
  repo.baseline({ "src/lib/old.ts": { [anyRule]: 3, "no-eval": 1 }, "src/lib/math.ts": { [anyRule]: 1 } });
  const result = await repo.lint();
  expectCounts(result, raised, counts("src/lib/old.ts", "no-eval", 0, 1));
  expectCounts(result, raised, counts("src/lib/math.ts", anyRule, 0, 1));
});

test.concurrent("a raise committed on the default branch fails, also once pushed", async () => {
  const repo = makeAnysRepo();
  repo.git("switch", "-q", "main");
  repo.write("src/lib/old.ts", header + anys(4));
  repo.baseline({ "src/lib/old.ts": { [anyRule]: 4 } });
  repo.commit();
  const line = counts("src/lib/old.ts", anyRule, 3, 4);
  expectCounts(await repo.lint(), raised, line);
  repo.push();
  // What the default branch allows never rises, so its own baseline no longer covers the file.
  expectCounts(await repo.lint(), exceeded, line);
  repo.write("src/lib/old.ts", header + anys(3));
  repo.baseline({ "src/lib/old.ts": { [anyRule]: 3 } });
  repo.commit();
  repo.push();
  expectLintPass(await repo.lint());
});

test.concurrent("a raise listed in strict/raises.json passes once pruned, and holds only while it is listed", async () => {
  const repo = makeAnysRepo();
  repo.write("src/lib/old.ts", header + anys(4));
  const line = counts("src/lib/old.ts", anyRule, 3, 4);
  expectCounts(await repo.lint(), exceeded, line);
  repo.raises({ file: "src/lib/old.ts", rule: anyRule, count: 4 });
  expectCounts(await repo.lint(), low, line);
  expect((await repo.prune()).status).toBe(0);
  expect(repo.readBaseline()).toEqual({ "src/lib/old.ts": { [anyRule]: { count: 4 } } });
  expectLintPass(await repo.lint());
  repo.commit();
  expectLintPass(await repo.lint());
  land(repo);
  expectLintPass(await repo.lint());
  // What the default branch allows never rose, so without the raise its own baseline no longer covers the file.
  repo.remove(raisesFile);
  expectCounts(await repo.lint(), exceeded, line);
});

test.concurrent("a listed raise above what is found, or no more than the default branch allows, fails", async () => {
  const repo = makeAnysRepo();
  repo.write("src/lib/old.ts", header + anys(4));
  repo.baseline({ "src/lib/old.ts": { [anyRule]: 4 } });
  repo.raises({ file: "src/lib/old.ts", rule: anyRule, count: 5 });
  expectCounts(await repo.lint(), overListedTitle, counts("src/lib/old.ts", anyRule, 5, 4));
  repo.write("src/lib/old.ts", header + anys(3));
  repo.baseline({ "src/lib/old.ts": { [anyRule]: 3 } });
  repo.raises({ file: "src/lib/old.ts", rule: anyRule, count: 3 });
  expectCounts(await repo.lint(), unneededTitle, counts("src/lib/old.ts", anyRule, 3, 3));
});

test.concurrent.each([
  ['[{ "tool": "eslint", "file": "src/lib/old.ts", "rule": "no-eval", "count": 1 }]', "entry 1 has no reason"],
  ['[{ "tool": "eslint", "file": "src/lib/old.ts", "rule": "no-eval", "count": 1, "reason": " " }]', "entry 1 has no reason"],
  ['[{ "tool": "eslint", "file": "src/lib/old.ts", "rule": "no-eval", "count": 0, "reason": "r" }]', "not a whole number above 0"],
  ['[{ "tool": "eslnt", "file": "src/lib/old.ts", "rule": "no-eval", "count": 1, "reason": "r" }]', "eslnt has no baseline"],
  ['[{ "tool": "eslint", "file": "a.ts", "rule": "r", "count": 1, "reason": "r", "until": "later" }]', "has until"],
  ['{ "tool": "eslint" }', "is not a list"],
  [
    `[${Array(2).fill('{ "tool": "eslint", "file": "a.ts", "rule": "no-eval", "count": 1, "reason": "r" }').join(", ")}]`,
    "entry 2 lists no-eval in a.ts for eslint again",
  ],
])("a malformed strict/raises.json fails: %s", async (text, message) => {
  const repo = makeAnysRepo();
  repo.write(raisesFile, text);
  const { status, output } = await repo.lint();
  expect(status).toBe(1);
  expect(output).toContain(message);
});

test.concurrent("a branch behind a prune fails and is told to merge the default branch", async () => {
  const repo = makeAnysRepo();
  repo.write("e2e/one.ts", "export const one = 2;\n");
  repo.commit();
  pushCount(repo, 2);
  const behind = await repo.lint();
  expectCounts(behind, raised, counts("src/lib/old.ts", anyRule, 2, 3));
  expect(behind.end).toContain(mergeFirst);
  repo.merge("main");
  expectLintPass(await repo.lint());
});

test.concurrent("a branch with two merge bases fails", async () => {
  const repo = makeAnysRepo();
  repo.write("e2e/one.ts", "export const one = 2;\n");
  repo.commit();
  repo.git("branch", "work-tip");
  pushCount(repo, 2);
  repo.git("branch", "main-tip", "main");
  repo.merge("main-tip");
  repo.git("switch", "-q", "main");
  repo.merge("work-tip");
  repo.push();
  repo.git("switch", "-q", "work");
  expectNoComparison(await repo.lint(), "do not have one common base");
  repo.merge("main");
  expectLintPass(await repo.lint());
});

/** Runs `bun run lint` and fails if it changed the baseline file. */
async function lintKeepingBaseline(repo: Repo): Promise<Result> {
  const before = readFileSync(join(repo.root, baselineFile), "utf8");
  const result = await repo.lint();
  expect(readFileSync(join(repo.root, baselineFile), "utf8")).toBe(before);
  return result;
}

/** Merges the work branch into the default branch and pushes it, so that HEAD is the default branch's tip. */
function land(repo: Repo): void {
  repo.git("switch", "-q", "main");
  repo.merge("work");
  repo.push();
}

/** Fast-forwards the default branch to the work branch and pushes it, so that the branch's last commit is its tip. */
function fastForward(repo: Repo): void {
  repo.git("switch", "-q", "main");
  repo.git("merge", "-q", "--ff-only", "work");
  repo.push();
}

let branches = 0;

/** A new branch off the default branch with one commit of its own. */
function branchOff(repo: Repo): void {
  repo.git("switch", "-qC", "work", "main");
  branches += 1;
  repo.write("e2e/one.ts", `export const one = ${String(branches + 1)};\n`);
  repo.commit();
}

/** Runs `check` on the branch, after it lands with `origin/main` advanced, and on a branch off that. */
async function everywhere(repo: Repo, check: (result: Result) => void): Promise<void> {
  check(await lintKeepingBaseline(repo));
  land(repo);
  check(await lintKeepingBaseline(repo));
  branchOff(repo);
  check(await lintKeepingBaseline(repo));
}

/** Runs `bun run strict:prune` and expects it to write `entries`. */
async function expectPrune(repo: Repo, entries: Record<string, Record<string, number>>): Promise<void> {
  expect((await repo.prune()).status).toBe(0);
  const written = Object.entries(entries).map(([file, rules]): [string, unknown] => [
    file,
    Object.fromEntries(Object.entries(rules).map(([rule, count]) => [rule, { count }])),
  ]);
  expect(repo.readBaseline()).toEqual(Object.fromEntries(written));
}

/** One more `any` in `file` fails at `allowed`, its count before: no count rose. */
async function expectNoRise(repo: Repo, file: string, allowed: number): Promise<void> {
  const text = readFileSync(join(repo.root, file), "utf8");
  repo.write(file, text + anys(1, 90));
  expectCounts(await lintKeepingBaseline(repo), exceeded, counts(file, anyRule, allowed, allowed + 1));
  repo.write(file, text);
}

const clean = (text: string) => text.replaceAll(": any)", ": unknown)");
const newFile = "src/lib/new.ts";

test.concurrent("an unpruned rename passes, uncommitted, committed and landed, and the prune records the move", async () => {
  const repo = makeAnysRepo();
  renameOld(repo);
  expectLintPass(await lintKeepingBaseline(repo));
  repo.commit();
  await everywhere(repo, expectLintPass);
  await expectNoRise(repo, newFile, 3);
  await expectPrune(repo, { [newFile]: { [anyRule]: 3 } });
  expectLintPass(await lintKeepingBaseline(repo));
  repo.commit();
  await everywhere(repo, expectLintPass);
  await expectNoRise(repo, newFile, 3);
});

test.concurrent("an unpruned rename pruned on its branch passes, uncommitted and committed", async () => {
  const repo = makeAnysRepo();
  renameOld(repo);
  await expectPrune(repo, { [newFile]: { [anyRule]: 3 } });
  expectLintPass(await lintKeepingBaseline(repo));
  repo.commit();
  await everywhere(repo, expectLintPass);
});

test.concurrent("a rename with one more any fails at the old count, uncommitted, committed and landed", async () => {
  const repo = makeAnysRepo();
  renameOld(repo);
  repo.write(newFile, header + anys(4));
  const check = (result: Result) => {
    expectCounts(result, exceeded, counts(newFile, anyRule, 3, 4));
    expect(result.end).not.toContain(stale);
    expect(result.end).not.toContain(raised);
  };
  check(await lintKeepingBaseline(repo));
  repo.commit();
  await everywhere(repo, check);
});

test.concurrent("#58 1.1: a rename with a raise of the committed count fails as raised until pruned, and a landed raise changes nothing", async () => {
  const repo = makeAnysRepo();
  renameOld(repo);
  repo.baseline({ "src/lib/old.ts": { [anyRule]: 4 } });
  const check = (result: Result) => {
    expectCounts(result, raised, counts(newFile, anyRule, 3, 4));
    expect(result.end).toContain(`${raised}: run bun run strict:prune`);
    expect(result.end).not.toContain(exceeded);
  };
  check(await lintKeepingBaseline(repo));
  repo.commit();
  check(await lintKeepingBaseline(repo));
  // Pushed anyway: the raise is no limit, so a 4th any still fails.
  land(repo);
  expectLintPass(await lintKeepingBaseline(repo));
  await expectNoRise(repo, newFile, 3);
  branchOff(repo);
  repo.write(newFile, header + anys(4));
  repo.baseline({ [newFile]: { [anyRule]: 4 } });
  expectCounts(await lintKeepingBaseline(repo), raised, counts(newFile, anyRule, 3, 4));
  repo.write(newFile, header + anys(3));
  await expectPrune(repo, { [newFile]: { [anyRule]: 3 } });
  repo.commit();
  await everywhere(repo, expectLintPass);
});

test.concurrent("a fix without a prune fails as stale, also once landed, and with a prune it passes", async () => {
  const repo = makeAnysRepo();
  repo.write("src/lib/old.ts", header + anys(2));
  repo.commit();
  await everywhere(repo, (result) => {
    expectCounts(result, stale, counts("src/lib/old.ts", anyRule, 3, 2));
  });
  await expectPrune(repo, { "src/lib/old.ts": { [anyRule]: 2 } });
  repo.commit();
  await everywhere(repo, expectLintPass);
  await expectNoRise(repo, "src/lib/old.ts", 2);
});

test.concurrent("a baseline below what is found fails until pruned", async () => {
  const repo = makeAnysRepo();
  repo.baseline({ "src/lib/old.ts": { [anyRule]: 2 } });
  const title = "Baseline below the problems found, within what the default branch allows: run bun run strict:prune";
  expectCounts(await lintKeepingBaseline(repo), title, counts("src/lib/old.ts", anyRule, 2, 3));
  repo.commit();
  expectCounts(await lintKeepingBaseline(repo), title, counts("src/lib/old.ts", anyRule, 2, 3));
  await expectPrune(repo, { "src/lib/old.ts": { [anyRule]: 3 } });
  expectLintPass(await lintKeepingBaseline(repo));
});

// The cases of the blocking reviews on #58 and #61, by review round and finding.

test.concurrent("#58 1.2: a rename committed with a prune of another file passes, also once landed", async () => {
  const fixed = "src/lib/other.ts";
  const repo = makeAnysRepo(
    { [fixed]: header + anys(2, 5), "src/lib/math.ts": `export { value5 } from "./other";\n${header}` },
    { [fixed]: { [anyRule]: 2 } },
  );
  repo.write(fixed, clean(header + anys(2, 5)));
  await expectPrune(repo, { "src/lib/old.ts": { [anyRule]: 3 } });
  renameOld(repo);
  repo.commit();
  await everywhere(repo, expectLintPass);
  await expectNoRise(repo, newFile, 3);
  await expectPrune(repo, { [newFile]: { [anyRule]: 3 } });
  expectLintPass(await lintKeepingBaseline(repo));
});

const cleanAtOld = clean(header + anys(3, 20));

test.concurrent("#58 2.1: a pruned rename with a clean file at the old path passes, also when its commit is the default branch's tip", async () => {
  const repo = makeAnysRepo();
  renameOld(repo);
  repo.write("src/lib/old.ts", cleanAtOld);
  await expectPrune(repo, { [newFile]: { [anyRule]: 3 } });
  expectLintPass(await lintKeepingBaseline(repo));
  repo.commit();
  expectLintPass(await lintKeepingBaseline(repo));
  fastForward(repo);
  expectLintPass(await lintKeepingBaseline(repo));
  branchOff(repo);
  expectLintPass(await lintKeepingBaseline(repo));
  land(repo);
  expectLintPass(await lintKeepingBaseline(repo));
  await expectNoRise(repo, newFile, 3);
  await expectNoRise(repo, "src/lib/old.ts", 0);
});

test.concurrent("#58 2.2: a clean file renamed over a baselined file, plus three new anys, fails, also when its commit is the default branch's tip", async () => {
  const replacement = clean(header + anys(6, 10));
  const repo = makeAnysRepo({ "src/lib/replacement.ts": replacement });
  repo.git("mv", "-f", "src/lib/replacement.ts", "src/lib/old.ts");
  repo.write("src/lib/old.ts", replacement + anys(3, 30));
  const main = readFileSync(join(repo.root, "src/main.ts"), "utf8");
  repo.write("src/main.ts", main.replaceAll("value0", "value10"));
  const check = (result: Result) => {
    expectCounts(result, exceeded, counts("src/lib/old.ts", anyRule, 0, 3));
    expect(result.end).not.toContain(raised);
  };
  check(await lintKeepingBaseline(repo));
  repo.commit();
  check(await lintKeepingBaseline(repo));
  fastForward(repo);
  check(await lintKeepingBaseline(repo));
  branchOff(repo);
  check(await lintKeepingBaseline(repo));
  // Pruned, it fails the same way.
  await expectPrune(repo, {});
  check(await lintKeepingBaseline(repo));
});

test.concurrent("#58 known gap: an unpruned rename with a new file at the old path passes once landed, and the new file starts at zero", async () => {
  const repo = makeAnysRepo();
  renameOld(repo);
  repo.write("src/lib/old.ts", cleanAtOld);
  repo.commit();
  await everywhere(repo, expectLintPass);
  await expectNoRise(repo, "src/lib/old.ts", 0);
  await expectNoRise(repo, newFile, 3);
  await expectPrune(repo, { [newFile]: { [anyRule]: 3 } });
  repo.commit();
  await everywhere(repo, expectLintPass);
});

const other = "src/lib/other.ts";

/** Like makeBaselinedRepo, with five `any`s allowed in other.ts, which has five. */
const makeOtherRepo = () => makeAnysRepo({ [other]: header + anys(5, 40) }, { [other]: { [anyRule]: 5 } });

/** Renames old.ts over other.ts and points main.ts at it. */
function renameOldOverOther(repo: Repo): void {
  repo.git("mv", "-f", "src/lib/old.ts", other);
  const main = readFileSync(join(repo.root, "src/main.ts"), "utf8");
  repo.write("src/main.ts", main.replace("./lib/old", "./lib/other"));
}

/** Renames other.ts to new.ts and points main.ts at it. */
function renameOtherToNew(repo: Repo): void {
  repo.rename(other, newFile);
  const main = readFileSync(join(repo.root, "src/main.ts"), "utf8");
  repo.write("src/main.ts", main.replace("./lib/other", "./lib/new"));
}

test.concurrent("#61 1.1: a raise of the entry of a file another file replaced fails as raised until pruned", async () => {
  const repo = makeOtherRepo();
  renameOldOverOther(repo);
  repo.baseline({ "src/lib/old.ts": { [anyRule]: 3 }, [other]: { [anyRule]: 99 } });
  const check = (result: Result) => {
    expectCounts(result, raised, counts(other, anyRule, 3, 99));
    expect(result.end).toContain(`${raised}: run bun run strict:prune`);
    expect(result.end).not.toContain(exceeded);
  };
  check(await lintKeepingBaseline(repo));
  repo.commit();
  check(await lintKeepingBaseline(repo));
  await expectPrune(repo, { [other]: { [anyRule]: 3 } });
  repo.commit();
  await everywhere(repo, expectLintPass);
  await expectNoRise(repo, other, 3);
});

test.concurrent("#61 1.2: a baselined file renamed to the path an unpruned rename left passes, before and after the prune", async () => {
  const repo = makeOtherRepo();
  renameOld(repo);
  repo.commit();
  land(repo);
  branchOff(repo);
  repo.rename(other, "src/lib/old.ts");
  expectLintPass(await lintKeepingBaseline(repo));
  await expectPrune(repo, { [newFile]: { [anyRule]: 3 }, "src/lib/old.ts": { [anyRule]: 5 } });
  expectLintPass(await lintKeepingBaseline(repo));
  repo.commit();
  await everywhere(repo, expectLintPass);
  await expectNoRise(repo, "src/lib/old.ts", 5);
  await expectNoRise(repo, newFile, 3);
});

test.concurrent("#61 1 gap: two renames left unpruned, one to the path the other left, pass once landed and once pruned", async () => {
  const repo = makeOtherRepo();
  renameOld(repo);
  repo.commit();
  land(repo);
  branchOff(repo);
  repo.rename(other, "src/lib/old.ts");
  repo.commit();
  await everywhere(repo, expectLintPass);
  await expectNoRise(repo, "src/lib/old.ts", 5);
  await expectPrune(repo, { [newFile]: { [anyRule]: 3 }, "src/lib/old.ts": { [anyRule]: 5 } });
  repo.commit();
  await everywhere(repo, expectLintPass);
});

test.concurrent("#61 1 gap: two baselined files that swap paths pass, before and after the prune", async () => {
  const repo = makeOtherRepo();
  repo.rename("src/lib/old.ts", "src/lib/swap.ts");
  repo.rename(other, "src/lib/old.ts");
  repo.rename("src/lib/swap.ts", other);
  const main = readFileSync(join(repo.root, "src/main.ts"), "utf8");
  repo.write("src/main.ts", main.replace("./lib/old", "./lib/other"));
  expectLintPass(await lintKeepingBaseline(repo));
  await expectPrune(repo, { [other]: { [anyRule]: 3 }, "src/lib/old.ts": { [anyRule]: 5 } });
  expectLintPass(await lintKeepingBaseline(repo));
  repo.commit();
  await everywhere(repo, expectLintPass);
  await expectNoRise(repo, other, 3);
});

test.concurrent("#61 2.1: a file renamed over a baselined file and then renamed again passes, everywhere", async () => {
  const repo = makeOtherRepo();
  renameOldOverOther(repo);
  repo.commit();
  await everywhere(repo, expectLintPass);
  await expectNoRise(repo, other, 3);
  renameOtherToNew(repo);
  repo.commit();
  await everywhere(repo, expectLintPass);
  await expectNoRise(repo, newFile, 3);
  await expectPrune(repo, { [newFile]: { [anyRule]: 3 } });
  repo.commit();
  await everywhere(repo, expectLintPass);
});

test.concurrent("#61 2.2: a rename over a baselined file recorded by hand at the surviving file's path passes, everywhere", async () => {
  const repo = makeOtherRepo();
  renameOldOverOther(repo);
  repo.baseline({ [other]: { [anyRule]: 5 } });
  expectCounts(await lintKeepingBaseline(repo), raised, counts(other, anyRule, 3, 5));
  repo.baseline({ [other]: { [anyRule]: 3 } });
  expectLintPass(await lintKeepingBaseline(repo));
  repo.commit();
  await everywhere(repo, expectLintPass);
  await expectNoRise(repo, other, 3);
});

test.concurrent("#61 3: a second unpruned rename that leaves a new clean file at the replaced file's path passes, everywhere", async () => {
  const repo = makeOtherRepo();
  renameOldOverOther(repo);
  repo.commit();
  land(repo);
  branchOff(repo);
  renameOtherToNew(repo);
  repo.write(other, clean(header + anys(5, 60)));
  expectLintPass(await lintKeepingBaseline(repo));
  repo.commit();
  await everywhere(repo, expectLintPass);
  await expectNoRise(repo, other, 0);
  await expectNoRise(repo, newFile, 3);
  await expectPrune(repo, { [newFile]: { [anyRule]: 3 } });
  repo.commit();
  await everywhere(repo, expectLintPass);
});

test.concurrent("renaming a baselined file, edited a little, passes when committed before it is pruned", async () => {
  const repo = makeAnysRepo();
  renameOld(repo);
  repo.write("src/lib/new.ts", header.replaceAll("add", "sum") + anys(3));
  repo.commit();
  expect((await repo.prune()).status).toBe(0);
  expectLintPass(await repo.lint());
  repo.commit();
  expectLintPass(await repo.lint());
  repo.git("switch", "-q", "main");
  repo.git("merge", "-q", "--ff-only", "work");
  repo.push();
  expectLintPass(await repo.lint());
});

test.concurrent("renaming a baselined file only in case passes once pruned", async () => {
  const repo = makeAnysRepo();
  repo.git("mv", "src/lib/old.ts", "src/lib/Old.ts");
  const main = readFileSync(join(repo.root, "src/main.ts"), "utf8");
  repo.write("src/main.ts", main.replace("./lib/old", "./lib/Old"));
  expect((await repo.prune()).status).toBe(0);
  expect(repo.readBaseline()).toEqual({ "src/lib/Old.ts": { [anyRule]: { count: 3 } } });
  expectLintPass(await repo.lint());
});

test.concurrent("a renamed file with one more any fails, and pruning keeps it at the ceiling", async () => {
  const repo = makeAnysRepo();
  renameOld(repo);
  repo.write("src/lib/new.ts", header + anys(4));
  repo.baseline({ "src/lib/old.ts": { [anyRule]: 4, "no-eval": 1 } });
  expect((await repo.prune()).status).toBe(0);
  expect(repo.readBaseline()).toEqual({ "src/lib/new.ts": { [anyRule]: { count: 3 } } });
  expectCounts(await repo.lint(), exceeded, counts("src/lib/new.ts", anyRule, 3, 4));
  repo.baseline({ "src/lib/new.ts": { [anyRule]: 4 } });
  repo.commit();
  expectCounts(await repo.lint(), raised, counts("src/lib/new.ts", anyRule, 3, 4));
});

/** Resets the work branch to a default branch with these files and baseline. */
function pushFiles(repo: Repo, files: Record<string, string>, entries: Record<string, Record<string, number>>): void {
  repo.git("switch", "-q", "main");
  for (const [path, text] of Object.entries(files)) repo.write(path, text);
  repo.baseline(entries);
  repo.commit();
  repo.push();
  repo.git("switch", "-qC", "work");
}

test.concurrent("a file without an entry renamed over a baselined file gets no counts", async () => {
  const repo = makeAnysRepo();
  const clean = (header + anys(3)).replaceAll(": any)", ": unknown)");
  pushFiles(repo, { "src/lib/old.ts": header + anys(1), "src/lib/clean.ts": clean }, { "src/lib/old.ts": { [anyRule]: 1 } });
  repo.git("mv", "-f", "src/lib/clean.ts", "src/lib/old.ts");
  repo.write("src/lib/old.ts", clean + anys(1, 9));
  expectCounts(await repo.lint(), exceeded, counts("src/lib/old.ts", anyRule, 0, 1));
  expect((await repo.prune()).status).toBe(0);
  expect(repo.readBaseline()).toEqual({});
  expectCounts(await repo.lint(), exceeded, counts("src/lib/old.ts", anyRule, 0, 1));
});

test.concurrent("a baselined file renamed over another takes its own counts, before and after the prune", async () => {
  const repo = makeAnysRepo({ "src/lib/target.ts": anys(1, 9) + header }, { "src/lib/target.ts": { [anyRule]: 1 } });
  repo.git("mv", "-f", "src/lib/old.ts", "src/lib/target.ts");
  const main = readFileSync(join(repo.root, "src/main.ts"), "utf8");
  repo.write("src/main.ts", main.replace("./lib/old", "./lib/target"));
  expectLintPass(await lintKeepingBaseline(repo));
  expect((await repo.prune()).status).toBe(0);
  expect(repo.readBaseline()).toEqual({ "src/lib/target.ts": { [anyRule]: { count: 3 } } });
  expectLintPass(await repo.lint());
  repo.commit();
  expectLintPass(await repo.lint());
});

test.concurrent("a copy gets no counts", async () => {
  const repo = makeAnysRepo();
  cpSync(join(repo.root, "src/lib/old.ts"), join(repo.root, "src/lib/copy.ts"));
  expect((await repo.prune()).status).toBe(0);
  expect(repo.readBaseline()).toEqual({ "src/lib/old.ts": { [anyRule]: { count: 3 } } });
  expectCounts(await repo.lint(), exceeded, counts("src/lib/copy.ts", anyRule, 0, 3));
  repo.baseline({ "src/lib/old.ts": { [anyRule]: 3 }, "src/lib/copy.ts": { [anyRule]: 3 } });
  expectCounts(await repo.lint(), raised, counts("src/lib/copy.ts", anyRule, 0, 3));
});

test.concurrent("a tracked file that matches .gitignore is no rename source for a copy", async () => {
  const repo = makeAnysRepo();
  cpSync(join(repo.root, "src/lib/old.ts"), join(repo.root, "src/lib/copy.ts"));
  repo.write("src/lib/old.ts", (header + anys(3)).replaceAll(": any)", ": unknown)"));
  repo.write(".gitignore", "node_modules\nsrc/lib/old.ts\n");
  repo.baseline({ "src/lib/copy.ts": { [anyRule]: 3 } });
  expectCounts(await repo.lint(), raised, counts("src/lib/copy.ts", anyRule, 0, 3));
  repo.commit();
  expectCounts(await repo.lint(), raised, counts("src/lib/copy.ts", anyRule, 0, 3));
});

test.concurrent.each(["committed", "uncommitted"])("a new file at a renamed file's old path starts at zero, %s", async (state) => {
  const repo = makeAnysRepo();
  const save = () => {
    if (state === "committed") repo.commit();
  };
  renameOld(repo);
  save();
  repo.write("src/lib/old.ts", anys(1, 9));
  repo.write("src/lib/math.ts", `export { value9 } from "./old";\n${header}`);
  save();
  expect((await repo.prune()).status).toBe(0);
  expect(repo.readBaseline()).toEqual({ "src/lib/new.ts": { [anyRule]: { count: 3 } } });
  expectCounts(await repo.lint(), exceeded, counts("src/lib/old.ts", anyRule, 0, 1));
  repo.baseline({ "src/lib/new.ts": { [anyRule]: 3 }, "src/lib/old.ts": { [anyRule]: 1 } });
  save();
  expectCounts(await repo.lint(), raised, counts("src/lib/old.ts", anyRule, 0, 1));
});

test.concurrent("the first landing passes", async () => {
  const repo = makeRepo();
  repo.write(eslintConfig, anysOnly);
  repo.write("src/main.ts", 'import { value0 } from "./lib/math";\n\ndocument.title = value0(1);\n');
  repo.write("src/lib/math.ts", header + anys(1));
  repo.commit();
  repo.push();
  repo.git("switch", "-qc", "work");
  repo.baseline({ "src/lib/math.ts": { [anyRule]: 1 } });
  expectLintPass(await repo.lint());
  repo.commit();
  expectLintPass(await repo.lint());
  repo.push();
  expectLintPass(await repo.lint());
});

test.concurrent("a missing default branch fails", async () => {
  const repo = makeAnysRepo();
  repo.git("update-ref", "-d", "refs/remotes/origin/main");
  expectNoComparison(await repo.lint(), "refs/remotes/origin/main is missing");
  const pruned = await repo.prune();
  expect(pruned.status).toBe(1);
  expect(pruned.output).toContain("refs/remotes/origin/main is missing");
});

test.concurrent("a shallow clone fails", async () => {
  const origin = makeAnysRepo();
  origin.write("e2e/one.ts", "export const one = 2;\n");
  origin.commit();
  const directory = makeDirectory();
  origin.git("clone", "-q", "--depth=1", "--no-single-branch", pathToFileURL(origin.root).href, directory);
  expectNoComparison(await new Repo(directory).lint(), "this clone is shallow");
});

test.concurrent("the anys-only config counts the same anys as the real config", async () => {
  // The cases made with makeAnysRepo trust anysOnly to find what the real config finds. This fails when the real
  // config's no-explicit-any changes its options or files, and the shortcut would stop testing what the check does.
  const extra = `${header}${anys(2, 10)}export const cast = (value: unknown) => value as any;\nexport const list: any[] = [];\n`;
  const repo = makeBaselinedRepo({ "src/lib/extra.ts": extra });
  const anyLines = ({ output }: Result) =>
    output
      .split("\n")
      .filter((line) => line.includes(anyRule))
      .sort();
  const real = await repo.lint();
  repo.write(eslintConfig, anysOnly);
  const only = await repo.lint();
  expectCounts(real, exceeded, counts("src/lib/extra.ts", anyRule, 0, 4));
  expect(anyLines(only)).toEqual(anyLines(real));
});
