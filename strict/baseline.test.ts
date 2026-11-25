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

  commit(): void {
    this.git("add", "--all");
    this.git("-c", "user.name=test", "-c", "user.email=test@example.com", "commit", "-qm", "change");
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
const anys = (count: number, from = 0) =>
  Array.from({ length: count }, (_, index) => {
    const name = `value${String(from + index)}`;
    return `export const ${name} = (input: any): string => {\n  return typeof input === "string" ? input : "${name}";\n};\n`;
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

function renameOld(repo: Repo): void {
  repo.rename("src/lib/old.ts", "src/lib/new.ts");
  const main = readFileSync(join(repo.root, "src/main.ts"), "utf8");
  repo.write("src/main.ts", main.replace("./lib/old", "./lib/new"));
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

test.concurrent("a raise pushed to the default branch fails, also under a later commit, until it is undone", async () => {
  const repo = makeBaselinedRepo();
  repo.git("switch", "-q", "main");
  repo.write("src/lib/old.ts", header + anys(4));
  repo.baseline({ "src/lib/old.ts": { [anyRule]: 4 } });
  repo.commit();
  const line = counts("src/lib/old.ts", anyRule, 3, 4);
  expectExcess(await repo.check(), raised, line);
  repo.push();
  expectExcess(await repo.check(), raised, line);
  repo.write("e2e/one.ts", "export const one = 2;\n");
  repo.commit();
  repo.push();
  expectExcess(await repo.check(), raised, line);
  repo.write("src/lib/old.ts", header + anys(3));
  repo.baseline({ "src/lib/old.ts": { [anyRule]: 3 } });
  repo.commit();
  repo.push();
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

test.concurrent("a rename that was pushed without its entry can still be moved", async () => {
  const repo = makeBaselinedRepo();
  renameOld(repo);
  repo.commit();
  repo.push();
  repo.git("switch", "-qc", "fix");
  expect((await repo.prune()).status).toBe(0);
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
  expect(output).toContain("merge the default branch");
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
