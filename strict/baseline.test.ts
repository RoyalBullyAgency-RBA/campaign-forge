// Runs the real `pnpm strict` script in temporary repos.
import { execFile } from "node:child_process";
import { cpSync, mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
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

  private run(script: string, args: string[], env = process.env): Promise<Result> {
    const options = { cwd: this.root, env, maxBuffer: 1e8 };
    return new Promise((done) => {
      const child = execFile(process.execPath, [script, ...args], options, (_, stdout, stderr) => {
        const output = stdout + stderr;
        done({ status: child.exitCode, output, end: output.trimEnd().split("\n").slice(-60).join("\n") });
      });
    });
  }

  check(args: string[] = [], env = process.env): Promise<Result> {
    return this.run("strict/run.ts", args, env);
  }

  /** `pnpm lint`, which the one check runs. */
  lint(args: string[] = []): Promise<Result> {
    return this.run("strict/lint.ts", args);
  }

  /** Runs the command the check names, with the repo's own ESLint. */
  prune({ output }: Result): Promise<Result> {
    const command = /run pnpm exec eslint (.+)$/m.exec(output)?.[1];
    if (command === undefined) throw new Error(`no command to prune with in:\n${output}`);
    return this.run("node_modules/eslint/bin/eslint.js", command.split(" "));
  }
}

const header = "export const add = (a: number, b: number): number => a + b;\n";
const anys = (count: number, from = 0) =>
  Array.from({ length: count }, (_, index) => {
    const name = `value${String(from + index)}`;
    return `export const ${name} = (someText: any): string => {\n  return typeof someText === "string" ? someText : "${name}";\n};\n`;
  }).join("");

/** A repo in which every other tool passes, with no baseline yet. */
function makeRepo(): Repo {
  const repo = new Repo(makeDirectory());
  for (const name of [
    ...["run.ts", "lint.ts", "process.ts", "eslint.ts", "baseline.ts"],
    ...["generated.js", "eslint.config.js", "dependency-cruiser.js", "deno.json"],
    ...["tsconfig.app.json", "tsconfig.base.json", "tsconfig.functions.json", "tsconfig.node.json"],
  ]) {
    cpSync(join(strict, name), join(repo.root, "strict", name));
  }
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
  return repo;
}

/** A repo whose baseline allows three `any`s in old.ts, which has three. */
function makeBaselinedRepo(): Repo {
  const repo = makeRepo();
  repo.write("src/lib/old.ts", header + anys(3));
  repo.write(
    "src/main.ts",
    'import { add } from "./lib/math";\nimport { value0 } from "./lib/old";\n\ndocument.title = value0(add(1, 2));\n',
  );
  repo.baseline({ "src/lib/old.ts": { [anyRule]: 3 } });
  return repo;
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
const neverAllowed = "Never allowed in the baseline";
const stale = "Fewer problems than the baseline allows";
const counts = (file: string, rule: string, allowed: number, actual: number) =>
  `${file}  ${rule}  allowed ${String(allowed)}  actual ${String(actual)}`;

test.concurrent("an unchanged repo passes and the check leaves the repo as it was", async () => {
  const repo = makeBaselinedRepo();
  const before = readFileSync(join(repo.root, baselineFile), "utf8");
  expectPass(await repo.check());
  expect(readFileSync(join(repo.root, baselineFile), "utf8")).toBe(before);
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

test.concurrent("many exceeded, stale and never-allowed counts and the list of every problem leave the end readable", async () => {
  const repo = makeBaselinedRepo();
  repo.write("src/lib/old.ts", header + anys(200));
  for (let index = 0; index < 70; index += 1) repo.write(`src/lib/fresh${String(index)}.ts`, anys(1, index));
  const entries = Array.from({ length: 70 }, (_, index): [string, Record<string, number>] => [
    `src/lib/gone${String(index)}.ts`,
    { [suppressionRule]: 1 },
  ]);
  repo.baseline({ "src/lib/old.ts": { [anyRule]: 3 }, ...Object.fromEntries(entries) });
  const result = await repo.check();
  expect(result.status).toBe(1);
  expect(result.end).toContain(stale);
  expect(result.end).toContain(neverAllowed);
  expect(result.end).toContain(exceeded);
  expect(result.end).toMatch(/allowed 0 {2}actual 1\nand 46 more$/);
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

test.concurrent("an inline suppression cannot be baselined", async () => {
  const repo = makeRepo();
  repo.write("src/lib/math.ts", `// @ts-ignore\n${header}`);
  repo.baseline({ "src/lib/math.ts": { [suppressionRule]: 1 } });
  expectExcess(await repo.check(), neverAllowed, counts("src/lib/math.ts", suppressionRule, 0, 1));
});

test.concurrent("fixing fails until pruned", async () => {
  const repo = makeBaselinedRepo();
  repo.write("src/lib/old.ts", header + anys(2));
  const unpruned = await repo.check();
  expectExcess(unpruned, stale, counts("src/lib/old.ts", anyRule, 3, 2));
  expect((await repo.prune(unpruned)).status).toBe(0);
  expect(repo.readBaseline()).toEqual({ "src/lib/old.ts": { [anyRule]: { count: 2 } } });
  expectPass(await repo.check());
});

test.concurrent("a deleted file's entry is stale until pruned", async () => {
  const repo = makeBaselinedRepo();
  repo.remove("src/lib/old.ts");
  repo.write("src/main.ts", 'import { add } from "./lib/math";\n\ndocument.title = String(add(1, 2));\n');
  const unpruned = await repo.check();
  expectExcess(unpruned, stale, counts("src/lib/old.ts", anyRule, 3, 0));
  expect((await repo.prune(unpruned)).status).toBe(0);
  expectPass(await repo.check());
});

test.concurrent.each(["no-floating-promises", "no-misused-promises"])("%s in an edge function is baselined like any rule", async (name) => {
  const repo = makeBaselinedRepo();
  const rule = `@typescript-eslint/${name}`;
  const file = "supabase/functions/hello/index.ts";
  const work = 'const work = (): Promise<string> => Promise.resolve("done");\n';
  const problem = name === "no-floating-promises" ? "work();\n" : "[1].forEach(work);\n";
  repo.write(file, `import { text } from "../_shared/text.ts";\n\nDeno.serve(() => new Response(text));\n${work}${problem}`);
  expectExcess(await repo.check(), exceeded, counts(file, rule, 0, 1));
  repo.baseline({ "src/lib/old.ts": { [anyRule]: 3 }, [file]: { [rule]: 1 } });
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

const lintPass = "ESLint: 0 problems the baseline does not cover";

test.concurrent("pnpm lint passes on an unchanged repo, whatever the other tools find", async () => {
  const repo = makeBaselinedRepo();
  repo.write("src/lib/math.ts", header.replace("a + b", "String(a + b)"));
  const { status, output } = await repo.lint();
  expect(output).toContain(lintPass);
  expect(status).toBe(0);
});

test.concurrent("pnpm lint takes no arguments", async () => {
  const { status, output } = await makeBaselinedRepo().lint(["src"]);
  expect(status).toBe(2);
  expect(output).toContain("takes no arguments");
});

test.concurrent("pnpm lint fails on a new any in a baselined file and ends with its counts", async () => {
  const repo = makeBaselinedRepo();
  repo.write("src/lib/old.ts", header + anys(4));
  const result = await repo.lint();
  expect(result.status).toBe(1);
  expect(result.end.endsWith(`${exceeded}\n${counts("src/lib/old.ts", anyRule, 3, 4)}`)).toBe(true);
});

test.concurrent("pnpm lint fails on a new any in a new file", async () => {
  const repo = makeBaselinedRepo();
  repo.write("src/lib/math.ts", `export { value9 } from "./fresh";\n${header}`);
  repo.write("src/lib/fresh.ts", anys(1, 9));
  const result = await repo.lint();
  expect(result.status).toBe(1);
  expect(result.end).toMatch(new RegExp(String.raw`src/lib/fresh.ts:1:\d+  ${anyRule}`));
  expect(result.end.split(exceeded)[1]).toContain(counts("src/lib/fresh.ts", anyRule, 0, 1));
});

test.concurrent("pnpm lint fails on an inline suppression, a never-allowed entry and a stale one", async () => {
  const repo = makeBaselinedRepo();
  repo.write("src/lib/old.ts", `${header}// eslint-disable-next-line\n${anys(2)}`);
  repo.baseline({ "src/lib/old.ts": { [anyRule]: 3 }, "src/lib/math.ts": { [suppressionRule]: 1 } });
  const result = await repo.lint();
  expect(result.status).toBe(1);
  expect(result.end).toContain("src/lib/old.ts:2:1  eslint");
  expect(result.end.split(neverAllowed)[1]).toContain(counts("src/lib/math.ts", suppressionRule, 0, 1));
  expect(result.end.split(stale)[1]).toContain(counts("src/lib/old.ts", anyRule, 3, 2));
});
