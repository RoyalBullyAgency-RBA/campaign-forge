// Runs the real `pnpm strict` and `pnpm strict:prune` scripts in temporary git repos.
import { execFile, spawnSync } from "node:child_process";
import { cpSync, mkdirSync, mkdtempSync, readFileSync, renameSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { pathToFileURL } from "node:url";
import { afterAll, expect, test } from "vitest";

const strict = import.meta.dirname;
const baselineFile = "strict/eslint-baseline.json";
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

  readBaseline(): unknown {
    return JSON.parse(readFileSync(join(this.root, baselineFile), "utf8"));
  }

  git(...args: string[]): void {
    const env = Object.fromEntries(Object.entries(process.env).filter(([name]) => !name.startsWith("GIT_")));
    const { status, stderr } = spawnSync("git", args, { cwd: this.root, env, encoding: "utf8" });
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

  /** Replaces the first landing, so that no earlier baseline limits this one. */
  reland(): void {
    this.commit("--amend");
    this.git("branch", "-qf", "main");
    this.push();
  }

  /** As if HEAD were pushed to the default branch. */
  push(): void {
    this.git("update-ref", "refs/remotes/origin/main", "HEAD");
  }

  private run(script: string, args: string[], env: NodeJS.ProcessEnv): Promise<Result> {
    const options = { cwd: this.root, env: { ...process.env, ...env }, maxBuffer: 1e8 };
    return new Promise((done) => {
      const child = execFile(process.execPath, [join("strict", script), ...args], options, (_, stdout, stderr) => {
        const output = stdout + stderr;
        done({ status: child.exitCode, output, end: output.trimEnd().split("\n").slice(-60).join("\n") });
      });
    });
  }

  check(args: string[] = [], env: NodeJS.ProcessEnv = {}): Promise<Result> {
    return this.run("run.ts", args, env);
  }

  prune(): Promise<Result> {
    return this.run("prune.ts", [], {});
  }
}

const header = "export const add = (a: number, b: number): number => a + b;\n";
/** Three of these are over 400 bytes, below which git breaks no file. No line is over 64, where git splits it. */
const anys = (count: number, from = 0) =>
  Array.from({ length: count }, (_, index) => {
    const name = `value${String(from + index)}`;
    return `export const ${name} = (someText: any): string => {\n  return typeof someText === "string" ? someText : "${name}";\n};\n`;
  }).join("");

/** A repo in which every other tool passes, with no baseline yet. */
function makeRepo(): Repo {
  const repo = new Repo(makeDirectory());
  for (const name of [
    ...["run.ts", "prune.ts", "process.ts", "eslint.ts", "baseline.ts"],
    ...["generated.js", "knip-hints.js", "eslint.config.js", "dependency-cruiser.js", "deno.json"],
    ...["tsconfig.app.json", "tsconfig.base.json", "tsconfig.functions.json", "tsconfig.node.json"],
  ]) {
    cpSync(join(strict, name), join(repo.root, "strict", name));
  }
  // What the fixture does not use must not be reported as unused.
  repo.write(
    "strict/knip.config.js",
    'export default { entry: ["**/*.{ts,js}"], project: ["**/*.{ts,js}"], ignoreIssues: { "**": ["unlisted", "binaries", "unresolved"] } };\n',
  );
  for (const name of ["tsconfig.app.json", "tsconfig.node.json"]) {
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

/** A branch off a default branch that allows three `any`s in old.ts, which has three. */
function makeBaselinedRepo(): Repo {
  const repo = makeRepo();
  repo.write("src/lib/old.ts", header + anys(3));
  repo.write(
    "src/main.ts",
    'import { add } from "./lib/math";\nimport { value0 } from "./lib/old";\n\ndocument.title = value0(add(1, 2));\n',
  );
  repo.baseline({ "src/lib/old.ts": { [anyRule]: 3 } });
  repo.commit();
  repo.push();
  repo.git("switch", "-qc", "work");
  return repo;
}

/** Pushes a main where old.ts has `count` anys, and returns to the work branch. */
function pushCount(repo: Repo, count: number): void {
  repo.git("switch", "-q", "main");
  repo.write("src/lib/old.ts", header + anys(count));
  repo.baseline({ "src/lib/old.ts": { [anyRule]: count } });
  repo.commit();
  repo.push();
  repo.git("switch", "-q", "work");
}

function renameOld(repo: Repo, name = "new"): void {
  repo.rename("src/lib/old.ts", `src/lib/${name}.ts`);
  const main = readFileSync(join(repo.root, "src/main.ts"), "utf8");
  repo.write("src/main.ts", main.replace("./lib/old", `./lib/${name}`));
}

/** Puts another file where old.ts was. */
function takeOldPath(repo: Repo, text: string): void {
  repo.write("src/lib/old.ts", text);
  repo.write("src/lib/math.ts", `export { value9 } from "./old";\n${header}`);
}

function expectPass({ status, output }: Result): void {
  expect(output).toContain("0 problems in 0 files, 0 tools could not run");
  expect(status).toBe(0);
}

function expectExcess(result: Result, title: string, line: string): void {
  expect(result.status).toBe(1);
  expect(result.end).toContain(title);
  expect(result.end.split(title)[1]).toContain(line);
  expect(result.output).toContain("0 tools could not run");
}

const exceeded = "More problems than the baseline allows";
const raised = "Baseline raised above what the default branch allows";
const stale = "Fewer problems than the baseline allows";
const mergeFirst = "run git merge origin/main first";
const counts = (file: string, rule: string, allowed: number, actual: number) =>
  `${file}  ${rule}  allowed ${String(allowed)}  actual ${String(actual)}`;

test.concurrent("an unchanged branch passes and the check leaves the repo as it was", async () => {
  const repo = makeBaselinedRepo();
  const before = readFileSync(join(repo.root, baselineFile), "utf8");
  expectPass(await repo.check());
  expect(readFileSync(join(repo.root, baselineFile), "utf8")).toBe(before);
  repo.git("diff", "--exit-code", "HEAD");
});

test.concurrent("an argument is an error", async () => {
  const { status, output } = await makeBaselinedRepo().check(["src"]);
  expect(status).toBe(2);
  expect(output).toContain("takes no arguments");
});

test.concurrent("a new any in a baselined file fails", async () => {
  const repo = makeBaselinedRepo();
  repo.write("src/lib/old.ts", header + anys(4));
  expectExcess(await repo.check(), exceeded, counts("src/lib/old.ts", anyRule, 3, 4));
});

test.concurrent("a new any in a new file fails", async () => {
  const repo = makeBaselinedRepo();
  repo.write("src/lib/math.ts", `export { value9 } from "./fresh";\n${header}`);
  repo.write("src/lib/fresh.ts", anys(1, 9));
  expectExcess(await repo.check(), exceeded, counts("src/lib/fresh.ts", anyRule, 0, 1));
});

test.concurrent("many exceeded counts and the list of every problem leave the end readable", async () => {
  const repo = makeBaselinedRepo();
  repo.write("src/lib/old.ts", header + anys(200));
  for (let index = 0; index < 70; index += 1) repo.write(`src/lib/fresh${String(index)}.ts`, anys(1, index));
  const result = await repo.check();
  expect(result.status).toBe(1);
  expect(result.end).toContain(exceeded);
  expect(result.end).toMatch(/allowed 0 {2}actual 1\nand 46 more$/);
});

test.concurrent("a raised baseline fails, uncommitted and committed", async () => {
  const repo = makeBaselinedRepo();
  repo.write("src/lib/old.ts", header + anys(4));
  repo.baseline({ "src/lib/old.ts": { [anyRule]: 4 } });
  const line = counts("src/lib/old.ts", anyRule, 3, 4);
  expectExcess(await repo.check(), raised, line);
  repo.commit();
  expectExcess(await repo.check(), raised, line);
  expectExcess(await repo.check([], { GIT_DIR: makeDirectory() }), raised, line);
});

test.concurrent("a baseline entry for a new file or a new rule fails", async () => {
  const repo = makeBaselinedRepo();
  repo.write("src/lib/old.ts", `${header + anys(3)}export const raw = eval("1") as string;\n`);
  repo.write("src/lib/math.ts", header + anys(1, 9));
  repo.baseline({ "src/lib/old.ts": { [anyRule]: 3, "no-eval": 1 }, "src/lib/math.ts": { [anyRule]: 1 } });
  const result = await repo.check();
  expectExcess(result, raised, counts("src/lib/old.ts", "no-eval", 0, 1));
  expectExcess(result, raised, counts("src/lib/math.ts", anyRule, 0, 1));
});

test.concurrent("a raise pushed to the default branch fails on its own commit", async () => {
  const repo = makeBaselinedRepo();
  repo.git("switch", "-q", "main");
  repo.write("src/lib/old.ts", header + anys(4));
  repo.baseline({ "src/lib/old.ts": { [anyRule]: 4 } });
  repo.commit();
  const line = counts("src/lib/old.ts", anyRule, 3, 4);
  expectExcess(await repo.check(), raised, line);
  repo.push();
  expectExcess(await repo.check(), raised, line);
  repo.write("src/lib/old.ts", header + anys(3));
  repo.baseline({ "src/lib/old.ts": { [anyRule]: 3 } });
  repo.commit();
  repo.push();
  expectPass(await repo.check());
});

test.concurrent("a branch behind a prune fails and is told to merge the default branch", async () => {
  const repo = makeBaselinedRepo();
  repo.write("e2e/one.ts", "export const one = 2;\n");
  repo.commit();
  pushCount(repo, 2);
  const behind = await repo.check();
  expectExcess(behind, raised, counts("src/lib/old.ts", anyRule, 2, 3));
  expect(behind.end).toContain(mergeFirst);
  repo.git("checkout", "-q", "HEAD~1");
  expectExcess(await repo.check(), raised, counts("src/lib/old.ts", anyRule, 2, 3));
  repo.git("switch", "-q", "work");
  repo.merge("main");
  expectPass(await repo.check());
});

test.concurrent("a branch behind a default branch that lowered nothing passes", async () => {
  const repo = makeBaselinedRepo();
  repo.git("switch", "-q", "main");
  repo.write("e2e/one.ts", "export const one = 2;\n");
  repo.commit();
  repo.push();
  repo.git("switch", "-q", "work");
  expectPass(await repo.check());
});

test.concurrent("the tip of the default branch is the ceiling, also after a raise", async () => {
  const repo = makeBaselinedRepo();
  pushCount(repo, 4);
  repo.git("merge", "-q", "--ff-only", "main");
  const tip = await repo.check();
  expectExcess(tip, raised, counts("src/lib/old.ts", anyRule, 3, 4));
  expect(tip.output).not.toContain(mergeFirst);
  repo.write("e2e/one.ts", "export const one = 2;\n");
  repo.commit();
  expectPass(await repo.check());
  repo.write("src/lib/old.ts", header + anys(5));
  repo.baseline({ "src/lib/old.ts": { [anyRule]: 5 } });
  expectExcess(await repo.check(), raised, counts("src/lib/old.ts", anyRule, 4, 5));
});

test.concurrent("a file renamed on the default branch keeps its ceiling on a branch with the old path", async () => {
  const repo = makeBaselinedRepo();
  repo.git("switch", "-q", "main");
  renameOld(repo);
  repo.baseline({ "src/lib/new.ts": { [anyRule]: 3 } });
  repo.commit();
  repo.push();
  repo.git("switch", "-q", "work");
  expectPass(await repo.check());
  repo.write("src/lib/old.ts", header + anys(4));
  repo.baseline({ "src/lib/old.ts": { [anyRule]: 4 } });
  const result = await repo.check();
  expectExcess(result, raised, counts("src/lib/old.ts", anyRule, 3, 4));
  expect(result.end).toContain(mergeFirst);
});

test.concurrent("a file renamed on both branches keeps its ceiling", async () => {
  const repo = makeBaselinedRepo();
  renameOld(repo, "mine");
  repo.baseline({ "src/lib/mine.ts": { [anyRule]: 3 } });
  repo.commit();
  repo.git("switch", "-q", "main");
  renameOld(repo);
  repo.baseline({ "src/lib/new.ts": { [anyRule]: 3 } });
  repo.commit();
  repo.push();
  repo.git("switch", "-q", "work");
  expectPass(await repo.check());
});

test.concurrent("a file the default branch deleted gains nothing from one this branch deleted", async () => {
  const repo = makeBaselinedRepo();
  repo.write("src/lib/big.ts", header + anys(5));
  repo.baseline({ "src/lib/old.ts": { [anyRule]: 3 }, "src/lib/big.ts": { [anyRule]: 5 } });
  repo.reland();
  repo.git("switch", "-q", "main");
  repo.remove("src/lib/old.ts");
  repo.baseline({ "src/lib/big.ts": { [anyRule]: 5 } });
  repo.commit();
  repo.push();
  repo.git("switch", "-q", "work");
  repo.remove("src/lib/big.ts");
  repo.write("src/lib/old.ts", header + anys(5));
  repo.baseline({ "src/lib/old.ts": { [anyRule]: 5 } });
  const result = await repo.check();
  expectExcess(result, raised, counts("src/lib/old.ts", anyRule, 0, 5));
  expect(result.end).toContain(mergeFirst);
});

test.concurrent("an entry left behind for a deleted file does not count for a file renamed to its path", async () => {
  const repo = makeBaselinedRepo();
  repo.baseline({ "src/lib/old.ts": { [anyRule]: 3 }, "src/lib/new.ts": { [anyRule]: 9 } });
  repo.reland();
  renameOld(repo);
  repo.write("src/lib/new.ts", header + anys(4));
  repo.baseline({ "src/lib/new.ts": { [anyRule]: 4 } });
  expectExcess(await repo.check(), raised, counts("src/lib/new.ts", anyRule, 3, 4));
});

test.concurrent("moving an entry on a branch behind a prune asks for a merge and leaves the baseline alone", async () => {
  const repo = makeBaselinedRepo();
  renameOld(repo);
  repo.commit();
  pushCount(repo, 2);
  const { status, output } = await repo.prune();
  expect(status).toBe(1);
  expect(output).toContain(mergeFirst);
  expect(repo.readBaseline()).toEqual({ "src/lib/old.ts": { [anyRule]: { count: 3 } } });
  repo.merge("main");
  expect((await repo.prune()).status).toBe(0);
  expect(repo.readBaseline()).toEqual({ "src/lib/new.ts": { [anyRule]: { count: 2 } } });
  expectPass(await repo.check());
});

test.concurrent("a branch with two merge bases is told to merge the default branch", async () => {
  const repo = makeBaselinedRepo();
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
  const { status, output } = await repo.check();
  expect(status).toBe(1);
  expect(output).toContain("1 tools could not run");
  expect(output).toContain("run: git merge origin/main");
  repo.merge("main");
  expectPass(await repo.check());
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

test.concurrent.each([
  ["// eslint-disable-next-line", "noInlineConfig"],
  ["// @ts-expect-error old", suppressionRule],
  ["// deno-lint-ignore no-explicit-any", "no-warning-comments"],
])("the inline suppression %s fails", async (comment, rule) => {
  const repo = makeBaselinedRepo();
  repo.write("src/lib/old.ts", `${header}${comment}\n${anys(3)}`);
  const { status, output } = await repo.check();
  expect(status).toBe(1);
  expect(output).toContain(`src/lib/old.ts:2:1  eslint  ${rule}`);
});

test.concurrent("an inline suppression cannot be baselined, even on the first landing", async () => {
  const repo = makeRepo();
  repo.write("src/lib/math.ts", `// @ts-ignore\n${header}`);
  repo.baseline({ "src/lib/math.ts": { [suppressionRule]: 1 } });
  repo.commit();
  repo.push();
  expectExcess(await repo.check(), raised, counts("src/lib/math.ts", suppressionRule, 0, 1));
});

test.concurrent("fixing fails until pruned", async () => {
  const repo = makeBaselinedRepo();
  repo.write("src/lib/old.ts", header + anys(2));
  const unpruned = await repo.check();
  expectExcess(unpruned, stale, counts("src/lib/old.ts", anyRule, 3, 2));
  expect(unpruned.end).toContain("pnpm strict:prune");
  expect((await repo.prune()).status).toBe(0);
  expect(repo.readBaseline()).toEqual({ "src/lib/old.ts": { [anyRule]: { count: 2 } } });
  expectPass(await repo.check());
});

test.concurrent("a deleted file's entry is stale until pruned", async () => {
  const repo = makeBaselinedRepo();
  repo.remove("src/lib/old.ts");
  repo.write("src/main.ts", 'import { add } from "./lib/math";\n\ndocument.title = String(add(1, 2));\n');
  expectExcess(await repo.check(), stale, counts("src/lib/old.ts", anyRule, 3, 0));
  expect((await repo.prune()).status).toBe(0);
  expectPass(await repo.check());
});

test.concurrent("pruning never raises a count", async () => {
  const repo = makeBaselinedRepo();
  repo.write("src/lib/old.ts", header + anys(5));
  repo.write("src/lib/math.ts", header + anys(1, 9));
  expect((await repo.prune()).status).toBe(0);
  expect(repo.readBaseline()).toEqual({ "src/lib/old.ts": { [anyRule]: { count: 3 } } });
});

test.concurrent("pruning leaves the baseline alone when a file cannot be parsed", async () => {
  const repo = makeBaselinedRepo();
  repo.write("src/lib/old.ts", "const = ;\n");
  expect((await repo.prune()).status).toBe(1);
  expect(repo.readBaseline()).toEqual({ "src/lib/old.ts": { [anyRule]: { count: 3 } } });
});

test.concurrent("renaming a baselined file passes once its entry is moved, uncommitted", async () => {
  const repo = makeBaselinedRepo();
  renameOld(repo);
  expectExcess(await repo.check(), exceeded, counts("src/lib/new.ts", anyRule, 0, 3));
  expect((await repo.prune()).status).toBe(0);
  expect(repo.readBaseline()).toEqual({ "src/lib/new.ts": { [anyRule]: { count: 3 } } });
  expectPass(await repo.check());
});

test.concurrent("renaming a baselined file, edited a little, passes when committed before its entry is moved", async () => {
  const repo = makeBaselinedRepo();
  renameOld(repo);
  repo.write("src/lib/new.ts", header.replaceAll("add", "sum") + anys(3));
  repo.commit();
  expect((await repo.prune()).status).toBe(0);
  expectPass(await repo.check());
  repo.commit();
  expectPass(await repo.check());
  repo.git("switch", "-q", "main");
  repo.git("merge", "-q", "--ff-only", "work");
  repo.push();
  expectPass(await repo.check());
});

test.concurrent("renaming a baselined file only in case passes once its entry is moved", async () => {
  const repo = makeBaselinedRepo();
  repo.git("mv", "src/lib/old.ts", "src/lib/Old.ts");
  const main = readFileSync(join(repo.root, "src/main.ts"), "utf8");
  repo.write("src/main.ts", main.replace("./lib/old", "./lib/Old"));
  expect((await repo.prune()).status).toBe(0);
  expect(repo.readBaseline()).toEqual({ "src/lib/Old.ts": { [anyRule]: { count: 3 } } });
  expectPass(await repo.check());
});

test.concurrent.each(["committed", "uncommitted"])("a new file at a renamed file's old path starts at zero, %s", async (state) => {
  const repo = makeBaselinedRepo();
  const save = () => {
    if (state === "committed") repo.commit();
  };
  renameOld(repo);
  save();
  takeOldPath(repo, anys(1, 9));
  save();
  const unmoved = await repo.check();
  expectExcess(unmoved, raised, counts("src/lib/old.ts", anyRule, 0, 3));
  expectExcess(unmoved, exceeded, counts("src/lib/new.ts", anyRule, 0, 3));

  repo.baseline({ "src/lib/old.ts": { [anyRule]: 1 }, "src/lib/new.ts": { [anyRule]: 3 } });
  save();
  const edited = await repo.check();
  expectExcess(edited, raised, counts("src/lib/old.ts", anyRule, 0, 1));
  expect(edited.output).toContain("1 problems in 1 files");

  repo.baseline({ "src/lib/new.ts": { [anyRule]: 4 } });
  expectExcess(await repo.check(), raised, counts("src/lib/new.ts", anyRule, 3, 4));

  repo.baseline({ "src/lib/old.ts": { [anyRule]: 3 } });
  expect((await repo.prune()).status).toBe(0);
  expect(repo.readBaseline()).toEqual({ "src/lib/new.ts": { [anyRule]: { count: 3 } } });
  save();
  const moved = await repo.check();
  expectExcess(moved, exceeded, counts("src/lib/old.ts", anyRule, 0, 1));
  expect(moved.output).toContain("1 problems in 1 files");
  repo.write("src/lib/old.ts", "export const value9 = 1;\n");
  expectPass(await repo.check());
});

test.concurrent("a renamed file whose old path the default branch reused keeps its ceiling on a branch behind", async () => {
  const repo = makeBaselinedRepo();
  repo.git("switch", "-q", "main");
  renameOld(repo);
  takeOldPath(repo, "export const value9 = 1;\n");
  repo.baseline({ "src/lib/new.ts": { [anyRule]: 3 } });
  repo.commit();
  repo.push();
  expectPass(await repo.check());
  repo.git("switch", "-q", "work");
  expectPass(await repo.check());
  repo.write("src/lib/old.ts", header + anys(4));
  repo.baseline({ "src/lib/old.ts": { [anyRule]: 4 } });
  expectExcess(await repo.check(), raised, counts("src/lib/old.ts", anyRule, 3, 4));
});

test.concurrent.each(["chain", "swap"])("pruning moves the entries of a %s of renames once", async (kind) => {
  const repo = makeBaselinedRepo();
  const big = anys(5, 50);
  repo.write("src/lib/big.ts", big);
  repo.write("src/lib/math.ts", `export { value50 } from "./big";\n${header}`);
  repo.baseline({ "src/lib/old.ts": { [anyRule]: 3 }, "src/lib/big.ts": { [anyRule]: 5 } });
  repo.reland();
  const other = kind === "chain" ? "new" : "big";
  repo.write(`src/lib/${other}.ts`, header + anys(3));
  repo.write("src/lib/old.ts", big);
  if (kind === "chain") repo.remove("src/lib/big.ts");
  repo.write("src/lib/math.ts", `export { value50 } from "./old";\n${header}`);
  repo.write("src/main.ts", readFileSync(join(repo.root, "src/main.ts"), "utf8").replace("./lib/old", `./lib/${other}`));
  for (let time = 0; time < 2; time += 1) {
    expect((await repo.prune()).status).toBe(0);
    expect(repo.readBaseline()).toEqual({
      [`src/lib/${other}.ts`]: { [anyRule]: { count: 3 } },
      "src/lib/old.ts": { [anyRule]: { count: 5 } },
    });
  }
  expectPass(await repo.check());
});

test.concurrent("a file rewritten in place keeps its counts", async () => {
  const repo = makeBaselinedRepo();
  repo.write("src/lib/old.ts", anys(3, 50).replaceAll("return typeof", "return  typeof") + "export const value0 = String;\n");
  expectPass(await repo.check());
  repo.commit();
  expectPass(await repo.check());
});

test.concurrent("a rename plus one more any fails", async () => {
  const repo = makeBaselinedRepo();
  renameOld(repo);
  repo.write("src/lib/new.ts", header + anys(4));
  expect((await repo.prune()).status).toBe(0);
  expectExcess(await repo.check(), exceeded, counts("src/lib/new.ts", anyRule, 3, 4));
  repo.baseline({ "src/lib/new.ts": { [anyRule]: 4 } });
  expectExcess(await repo.check(), raised, counts("src/lib/new.ts", anyRule, 3, 4));
});

test.concurrent("moving a raised entry lowers it to the ceiling", async () => {
  const repo = makeBaselinedRepo();
  renameOld(repo);
  repo.write("src/lib/new.ts", header + anys(4));
  repo.baseline({ "src/lib/old.ts": { [anyRule]: 4, "no-eval": 1 } });
  expect((await repo.prune()).status).toBe(0);
  expect(repo.readBaseline()).toEqual({ "src/lib/new.ts": { [anyRule]: { count: 3 } } });
});

test.concurrent("a copy fails", async () => {
  const repo = makeBaselinedRepo();
  cpSync(join(repo.root, "src/lib/old.ts"), join(repo.root, "src/lib/copy.ts"));
  expect((await repo.prune()).status).toBe(0);
  expectExcess(await repo.check(), exceeded, counts("src/lib/copy.ts", anyRule, 0, 3));
  repo.baseline({ "src/lib/old.ts": { [anyRule]: 3 }, "src/lib/copy.ts": { [anyRule]: 3 } });
  expectExcess(await repo.check(), raised, counts("src/lib/copy.ts", anyRule, 0, 3));
});

test.concurrent("the first landing passes", async () => {
  const repo = makeRepo();
  repo.write("src/main.ts", 'import { value0 } from "./lib/math";\n\ndocument.title = value0(1);\n');
  repo.write("src/lib/math.ts", header + anys(1));
  repo.commit();
  repo.push();
  repo.git("switch", "-qc", "work");
  repo.baseline({ "src/lib/math.ts": { [anyRule]: 1 } });
  expectPass(await repo.check());
  repo.commit();
  expectPass(await repo.check());
  repo.push();
  expectPass(await repo.check());
});

test.concurrent("a branch that does not build on the default branch's baseline is not a first landing", async () => {
  const repo = makeRepo();
  repo.commit();
  repo.git("switch", "-qc", "work");
  repo.git("switch", "-q", "main");
  repo.baseline({});
  repo.commit();
  repo.push();
  repo.git("switch", "-q", "work");
  repo.write("src/lib/math.ts", header + anys(1));
  repo.baseline({ "src/lib/math.ts": { [anyRule]: 1 } });
  const { status, output } = await repo.check();
  expect(status).toBe(1);
  expect(output).toContain(mergeFirst);
});

test.concurrent("a default branch that deleted its baseline allows nothing", async () => {
  const repo = makeBaselinedRepo();
  repo.git("switch", "-q", "main");
  repo.remove(baselineFile);
  repo.commit();
  repo.push();
  repo.git("switch", "-qc", "again");
  repo.baseline({ "src/lib/old.ts": { [anyRule]: 3 } });
  expectExcess(await repo.check(), raised, counts("src/lib/old.ts", anyRule, 0, 3));
});

test.concurrent("a missing default branch fails", async () => {
  const repo = makeBaselinedRepo();
  repo.git("update-ref", "-d", "refs/remotes/origin/main");
  const { status, output } = await repo.check();
  expect(status).toBe(1);
  expect(output).toContain("refs/remotes/origin/main is missing");
  expect(output).toContain("1 tools could not run");
});

test.concurrent("a shallow clone fails", async () => {
  const origin = makeBaselinedRepo();
  origin.write("e2e/one.ts", "export const one = 2;\n");
  origin.commit();
  const directory = makeDirectory();
  origin.git("clone", "-q", "--depth=1", "--no-single-branch", pathToFileURL(origin.root).href, directory);
  const { status, output } = await new Repo(directory).check();
  expect(status).toBe(1);
  expect(output).toContain("this clone is shallow");
});

test.concurrent("without git every other tool still runs", async () => {
  const repo = makeBaselinedRepo();
  rmSync(join(repo.root, ".git"), { recursive: true, force: true });
  repo.write("src/lib/math.ts", header + anys(1, 9));
  const { status, output } = await repo.check();
  expect(status).toBe(1);
  expect(output).toContain("baseline could not run: Error: git rev-parse");
  expect(output).toContain("1 tools could not run");
  expect(output).toContain(counts("src/lib/math.ts", anyRule, 0, 1));
});
