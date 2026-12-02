// Runs the real `bun run strict:presets` and `bun run strict:presets:prune` scripts in temporary git repos, where
// each of the five tools has three problems in one file, all baselined.
import { execFile, spawnSync } from "node:child_process";
import { cpSync, mkdirSync, mkdtempSync, readFileSync, renameSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { afterAll, expect, test } from "vitest";
import { zeroTolerance } from "./baseline.ts";

const strict = import.meta.dirname;
/** The edge functions' import list, which the deno configs read. */
const importList = "supabase/functions/deno.json";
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

type Entries = Record<string, Record<string, number>>;

interface Tool {
  name: string;
  baseline: string;
  rule: string;
  /** Where its problems are, and the file that imports it, so that no file is an orphan. */
  file: string;
  importer: string;
  /** A file with `count` problems, each its own. */
  text: (count: number) => string;
  /** The importer, importing `path`. */
  importing: (path: string) => string;
  /** What else it finds in the fixture, baselined too. */
  others?: Entries;
}

const numbered = (count: number, line: (name: string) => string) =>
  Array.from({ length: count }, (_, index) => line(`n${String(index)}`)).join("");
const packages = ["zod", "clsx", "sonner", "date-fns", "recharts"];
/**
 * What knip finds in the fixture besides its own file. Of the fixture's files, the real config makes entries only of
 * the edge functions, so the others are unused, and so are the exports of the other tools' edge function files.
 */
const knipOthers: Entries = {
  ...Object.fromEntries(
    [
      ...["e2e/example.ts", "e2e/old.ts", "src/main.ts", "src/lib/old.ts"],
      ...["baseline", "check-presets", "presets", "process", "prune-presets", "tools", "trace"].map((name) => `strict/${name}.ts`),
      ...["strict/dependency-cruiser.preset.js", "strict/generated.js"],
    ].map((file) => [file, { files: 1 }]),
  ),
  "supabase/functions/_shared/old.ts": { exports: 4 },
  "supabase/functions/other/old.ts": { exports: 4 },
};
const importsFrom = (path: string) => `import "./${path.replace(/^.*[/]/, "")}";\n`;
const functionImporter = (path: string) =>
  `${importsFrom(path)}import { text } from "../_shared/text.ts";\n\nDeno.serve(() => new Response(text));\n`;

const tools: Tool[] = [
  {
    name: "tsc",
    baseline: "strict/tsc-baseline.json",
    // Only "strict": true finds it: the fixture's tsconfig.app.json turns noImplicitAny off, as the repo's does.
    rule: "TS7006",
    file: "src/lib/old.ts",
    importer: "src/main.ts",
    text: (count) => `export const add = 1;\n${numbered(count, (name) => `export const ${name} = (some) => String(some);\n`)}`,
    importing: (path) => `${importsFrom(path).replace("./", "./lib/")}\ndocument.title = "app";\n`,
  },
  {
    name: "deno check",
    baseline: "strict/deno-check-baseline.json",
    rule: "TS2322",
    file: "supabase/functions/_shared/old.ts",
    importer: "supabase/functions/hello/index.ts",
    text: (count) => `export const add = 1;\n${numbered(count, (name) => `export function ${name}(): number {\n  return "${name}";\n}\n`)}`,
    importing: (path) => functionImporter(path).replace("./", "../_shared/"),
  },
  {
    name: "deno lint",
    baseline: "strict/deno-lint-baseline.json",
    rule: "no-debugger",
    file: "supabase/functions/other/old.ts",
    importer: "supabase/functions/other/index.ts",
    text: (count) => `export const add = 1;\n${numbered(count, (name) => `export function ${name}(): void {\n  debugger;\n}\n`)}`,
    importing: functionImporter,
  },
  {
    name: "dependency-cruiser",
    baseline: "strict/dependency-cruiser-baseline.json",
    // The fixture's package.json has no dependencies.
    rule: "no-non-package-json",
    file: "e2e/old.ts",
    importer: "e2e/example.ts",
    text: (count) => `export const add = 1;\n${packages.slice(0, count).map((name) => `import "${name}";\n`).join("")}`,
    importing: (path) => `${importsFrom(path)}\nexport const example = 1;\n`,
    // The fixture's own config file, which nothing imports there.
    others: { "strict/dependency-cruiser.preset.js": { "no-orphans": 1 } },
  },
  {
    name: "knip",
    baseline: "strict/knip-baseline.json",
    // An export nothing imports: the importer imports the file only for its effects.
    rule: "exports",
    file: "supabase/functions/knip/old.ts",
    importer: "supabase/functions/knip/index.ts",
    text: (count) => numbered(count, (name) => `export const ${name} = 0;\n`),
    importing: functionImporter,
    others: knipOthers,
  },
];

function named(name: string): Tool {
  const tool = tools.find((each) => each.name === name);
  if (tool === undefined) throw new Error(`no ${name}`);
  return tool;
}
const dependencyCruiser = named("dependency-cruiser");
const knip = named("knip");

function makeDirectory(): string {
  const directory = mkdtempSync(join(tmpdir(), "strict-test-"));
  created.push(directory);
  return directory;
}

class Repo {
  readonly root = makeDirectory();

  constructor() {
    symlinkSync(join(dirname(strict), "node_modules"), join(this.root, "node_modules"), "junction");
  }

  write(path: string, text: string): void {
    mkdirSync(dirname(join(this.root, path)), { recursive: true });
    writeFileSync(join(this.root, path), text);
  }

  read(path: string): string {
    return readFileSync(join(this.root, path), "utf8");
  }

  baseline(tool: Tool, entries: Entries): void {
    const files = Object.entries(entries).map(([file, rules]): [string, unknown] => [
      file,
      Object.fromEntries(Object.entries(rules).map(([rule, count]) => [rule, { count }])),
    ]);
    this.write(tool.baseline, `${JSON.stringify(Object.fromEntries(files), null, 2)}\n`);
  }

  readBaseline(tool: Tool): unknown {
    return JSON.parse(this.read(tool.baseline));
  }

  git(...args: string[]): void {
    const env = Object.fromEntries(Object.entries(process.env).filter(([name]) => !/^git_/i.test(name)));
    const options = { cwd: this.root, env, encoding: "utf8" } as const;
    const user = ["-c", "user.name=test", "-c", "user.email=test@example.com"];
    const { status, stderr } = spawnSync("git", ["-c", "core.autocrlf=false", ...user, ...args], options);
    if (status !== 0) throw new Error(stderr);
  }

  commit(): void {
    this.git("add", "--all");
    this.git("commit", "-qm", "change");
  }

  /** As if HEAD were pushed to the default branch. */
  push(): void {
    this.git("update-ref", "refs/remotes/origin/main", "HEAD");
  }

  private run(script: string, args: string[], env: NodeJS.ProcessEnv): Promise<Result> {
    const options = { cwd: this.root, env, maxBuffer: 1e8 };
    return new Promise((done) => {
      const child = execFile(process.execPath, [script, ...args], options, (_, stdout, stderr) => {
        const output = stdout + stderr;
        done({ status: child.exitCode, output, end: output.trimEnd().split("\n").slice(-60).join("\n") });
      });
    });
  }

  check(args: string[] = [], env: NodeJS.ProcessEnv = process.env): Promise<Result> {
    return this.run("strict/check-presets.ts", args, env);
  }

  prune(): Promise<Result> {
    return this.run("strict/prune-presets.ts", [], process.env);
  }
}

/**
 * A branch off a default branch on which each tool has three problems in its file, all baselined, and every other
 * file is clean.
 */
function makeRepo(): Repo {
  const repo = new Repo();
  for (const name of [
    ...["check-presets.ts", "prune-presets.ts", "presets.ts", "tools.ts", "baseline.ts", "process.ts", "trace.ts", "generated.js"],
    ...["deno.preset.json", "dependency-cruiser.preset.js", "knip.json"],
    ...["tsconfig.app.preset.json", "tsconfig.node.preset.json", "tsconfig.functions.preset.json"],
  ]) {
    cpSync(join(strict, name), join(repo.root, "strict", name));
  }
  cpSync(join(dirname(strict), importList), join(repo.root, importList));
  for (const name of ["tsconfig.app.json", "tsconfig.node.json"]) {
    cpSync(join(dirname(strict), name), join(repo.root, name));
  }
  repo.write("package.json", '{ "name": "fixture", "type": "module" }\n');
  repo.write(".gitignore", "node_modules\n");
  repo.write("supabase/functions/_shared/text.ts", 'export const text = "hello";\n');
  for (const tool of tools) {
    repo.write(tool.file, tool.text(3));
    repo.write(tool.importer, tool.importing(tool.file));
    repo.baseline(tool, { [tool.file]: { [tool.rule]: 3 }, ...tool.others });
  }
  repo.git("init", "-q", "-b", "main");
  repo.commit();
  repo.push();
  repo.git("switch", "-qc", "work");
  return repo;
}

/** Merges the work branch into the default branch and pushes it, so that HEAD is the default branch's tip. */
function land(repo: Repo): void {
  repo.git("switch", "-q", "main");
  repo.git("merge", "-q", "--no-ff", "--no-edit", "work");
  repo.push();
}

/** The entries a prune writes for `tool` when its file at `path` has `count` problems. */
function entries(tool: Tool, path: string, count: number): Entries {
  return { ...(count > 0 ? { [path]: { [tool.rule]: count } } : {}), ...tool.others };
}

function expectPass({ status, output }: Result): void {
  expect(output).not.toContain("allowed");
  expect(output).not.toContain("could not");
  expect(status).toBe(0);
}

/** The counts are in the last 60 lines, under the title. */
function expectCounts(result: Result, title: string, line: string): void {
  expect(result.status).toBe(1);
  expect(result.end).toContain(title);
  expect(result.end.split(title)[1]).toContain(line);
}

async function expectPrune(repo: Repo, tool: Tool, written: Entries): Promise<void> {
  expect((await repo.prune()).status).toBe(0);
  const rules = Object.entries(written).map(([file, counts]): [string, unknown] => [
    file,
    Object.fromEntries(Object.entries(counts).map(([rule, count]) => [rule, { count }])),
  ]);
  expect(repo.readBaseline(tool)).toEqual(Object.fromEntries(rules));
}

const exceeded = "More problems than the baseline allows";
const stale = "Fewer problems than the baseline allows: run bun run strict:presets:prune";
const low = "Baseline below the problems found, within what the default branch allows";
const counts = (tool: Tool, file: string, allowed: number, actual: number) =>
  `${file}  ${tool.name} ${tool.rule}  allowed ${String(allowed)}  actual ${String(actual)}`;
const newFile = (tool: Tool) => tool.file.replace("old.ts", "new.ts");

test.concurrent("an unchanged repo passes and the check leaves the repo as it was", async () => {
  const repo = makeRepo();
  const result = await repo.check();
  expectPass(result);
  for (const tool of tools) {
    const others = Object.values(tool.others ?? {}).flatMap((rules) => Object.values(rules));
    const total = others.reduce((sum, count) => sum + count, 3);
    expect(result.output).toContain(`${tool.name}: ${String(total)} problems, 0 counts above`);
  }
  repo.git("diff", "--exit-code", "HEAD");
  repo.git("diff", "--exit-code", "--cached", "HEAD");
});

test.concurrent("an argument is an error", async () => {
  const repo = makeRepo();
  for (const result of [await repo.check(["src"])]) {
    expect(result.status).toBe(2);
    expect(result.output).toContain("takes no arguments");
  }
});

test.concurrent.each(tools)("$name: one new problem fails, in a baselined file and in a new file", async (tool) => {
  const repo = makeRepo();
  repo.write(tool.file, tool.text(4));
  expectCounts(await repo.check(), exceeded, counts(tool, tool.file, 3, 4));
  repo.write(tool.file, tool.text(3));
  const fresh = tool.file.replace("old.ts", "fresh.ts");
  repo.write(fresh, tool.text(1));
  const [importFresh = ""] = tool.importing(fresh).split("\n");
  repo.write(tool.importer, `${tool.importing(tool.file)}${importFresh}\n`);
  expectCounts(await repo.check(), exceeded, counts(tool, fresh, 0, 1));
});

/**
 * Stale, raise and rename are strict/baseline.ts's rules, the same code for every tool (strict/prune-presets.ts prunes
 * them all in one loop), so they run for one tool. What is each tool's own, finding its problems per file and rule, is
 * the new-problem case above, for every tool.
 */
const oneTool = [named("deno lint")];

test.concurrent.each(oneTool)("$name: a fix without a prune fails as stale, also committed, and passes after the prune", async (tool) => {
  const repo = makeRepo();
  repo.write(tool.file, tool.text(2));
  expectCounts(await repo.check(), stale, counts(tool, tool.file, 3, 2));
  repo.commit();
  expectCounts(await repo.check(), stale, counts(tool, tool.file, 3, 2));
  await expectPrune(repo, tool, entries(tool, tool.file, 2));
  expectPass(await repo.check());
  repo.commit();
  expectPass(await repo.check());
  // Once landed, the prune lowered the limit.
  land(repo);
  repo.write(tool.file, tool.text(3));
  expectCounts(await repo.check(), exceeded, counts(tool, tool.file, 2, 3));
});

test.concurrent.each(tools.filter(({ name }) => zeroTolerance.includes(name)))(
  "$name: a raise listed in strict/raises.json fails, since it allows no problems",
  async (tool) => {
    const repo = makeRepo();
    repo.write(tool.file, tool.text(4));
    repo.write("strict/raises.json", JSON.stringify([{ tool: tool.name, file: tool.file, rule: tool.rule, count: 4, reason: "an upgrade raised it" }]));
    const { status, output } = await repo.check();
    expect(status).toBe(1);
    expect(output).toContain(`${tool.name} allows no problems, so it takes no raise: fix the error instead`);
  },
);

test.concurrent.each(oneTool)("$name: a raise listed in strict/raises.json passes once pruned, also landed", async (tool) => {
  const repo = makeRepo();
  repo.write(tool.file, tool.text(4));
  const raise = (name: string, rule: string, count: number) => ({ tool: name, file: tool.file, rule, count, reason: "an upgrade raised it" });
  // Each problem in an edge function's file is an export too, which knip counts.
  const knipExports = knipOthers[tool.file]?.["exports"];
  const raises = [raise(tool.name, tool.rule, 4), ...(knipExports === undefined ? [] : [raise("knip", "exports", knipExports + 1)])];
  repo.write("strict/raises.json", JSON.stringify(raises));
  expectCounts(await repo.check(), low, counts(tool, tool.file, 3, 4));
  await expectPrune(repo, tool, entries(tool, tool.file, 4));
  expectPass(await repo.check());
  repo.commit();
  land(repo);
  expectPass(await repo.check());
  repo.write(tool.file, tool.text(5));
  expectCounts(await repo.check(), exceeded, counts(tool, tool.file, 4, 5));
});

test.concurrent.each(oneTool)("$name: a rename passes without a prune, uncommitted, committed and landed", async (tool) => {
  const repo = makeRepo();
  const path = newFile(tool);
  renameSync(join(repo.root, tool.file), join(repo.root, path));
  repo.write(tool.importer, tool.importing(path));
  expectPass(await repo.check());
  repo.commit();
  expectPass(await repo.check());
  land(repo);
  expectPass(await repo.check());
  // The counts moved with the file, and no higher.
  repo.write(path, tool.text(4));
  expectCounts(await repo.check(), exceeded, counts(tool, path, 3, 4));
  repo.write(path, tool.text(3));
  await expectPrune(repo, tool, entries(tool, path, 3));
  expectPass(await repo.check());
});

test.concurrent("a missing or malformed baseline fails", async () => {
  const repo = makeRepo();
  const tool = named("tsc");
  repo.write(tool.baseline, `{ "${tool.file}": { "${tool.rule}": { "count": "3" } } }`);
  const malformed = await repo.check();
  expect(malformed.status).toBe(1);
  expect(malformed.end).toContain("is not a whole number above 0");
  rmSync(join(repo.root, tool.baseline));
  const missing = await repo.check();
  expect(missing.status).toBe(1);
  expect(missing.end).toContain(`${tool.baseline} is missing`);
});

test.concurrent("a tool that cannot run fails, and the prune then writes no baseline", async () => {
  const repo = makeRepo();
  repo.write("strict/deno.preset.json", "{");
  const result = await repo.check();
  expect(result.status).toBe(1);
  expect(result.end).toContain("deno check could not run");
  expect(result.end).toContain("deno lint could not run");
  expect(result.end).toContain("dependency-cruiser: 4 problems, 0 counts above");
  const tool = dependencyCruiser;
  repo.write(tool.file, tool.text(2));
  const before = repo.read(tool.baseline);
  const pruned = await repo.prune();
  expect(pruned.status).toBe(1);
  // Both tools that read the broken config are reported, whichever failed first.
  expect(pruned.output).toContain("deno check could not run");
  expect(pruned.output).toContain("deno lint could not run");
  expect(repo.read(tool.baseline)).toBe(before);
});

test.concurrent("tsc: after a syntax error, which leaves every type unchecked, tsc could not run", async () => {
  const repo = makeRepo();
  const tool = named("tsc");
  repo.write(tool.file, `${tool.text(3)}export const broken = (;\n`);
  const result = await repo.check();
  expect(result.status).toBe(1);
  expect(result.end).toContain("tsc could not run");
  expect(result.end).not.toContain(stale);
});

test.concurrent("dependency-cruiser: an import missing from package.json fails, in an edge function as in the app", () => {
  const repo = new Repo();
  for (const name of ["tools.ts", "process.ts", "trace.ts", "generated.js", "dependency-cruiser.preset.js", "tsconfig.functions.preset.json"]) {
    cpSync(join(strict, name), join(repo.root, "strict", name));
  }
  cpSync(join(dirname(strict), "tsconfig.app.json"), join(repo.root, "tsconfig.app.json"));
  repo.write("strict/imports.ts", 'import { imports } from "./tools.ts";\n\nconsole.log(JSON.stringify(await imports("strict/dependency-cruiser.preset.js")));\n');
  repo.write("package.json", '{ "name": "fixture", "type": "module", "devDependencies": { "@supabase/supabase-js": "*" } }\n');
  // The function imports a library package.json lists, and one it doesn't.
  const edgeFunction = "supabase/functions/new-function/index.ts";
  repo.write(
    edgeFunction,
    'import { createClient } from "@supabase/supabase-js";\nimport { zipSync } from "fflate";\n\nDeno.serve(() => new Response(typeof createClient + typeof zipSync));\n',
  );
  repo.write("src/main.ts", 'import { clsx } from "clsx";\n\ndocument.title = clsx("app");\n');
  repo.write("e2e/example.ts", "export const example = 1;\n");
  const { status, stdout, stderr } = spawnSync(process.execPath, ["strict/imports.ts"], { cwd: repo.root, encoding: "utf8" });
  expect(stderr).toBe("");
  expect(status).toBe(0);
  // The fixture's node_modules links to the repo's, so a package's path is the repo's.
  const problems = (JSON.parse(stdout) as { files: string[]; rule: string; message: string }[]).map(({ files, rule, message }) => [
    files[0],
    rule,
    message.replace(/ -> .*node_modules[/]([^/]+)[/].*$/, " -> $1"),
  ]);
  expect(problems.filter(([file]) => file === edgeFunction)).toEqual([[edgeFunction, "no-non-package-json", `${edgeFunction} -> fflate`]]);
  expect(problems.filter(([file]) => file === "src/main.ts")).toEqual([["src/main.ts", "no-non-package-json", "src/main.ts -> clsx"]]);
});

test.concurrent("knip: a new file that nothing imports fails", async () => {
  const repo = makeRepo();
  const path = "supabase/functions/knip/unused.ts";
  repo.write(path, "export const unused = 0;\n");
  expectCounts(await repo.check(), exceeded, `${path}  ${knip.name} files  allowed 0  actual 1`);
});
