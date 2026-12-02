// The e2e specs as parts of the check, in throwaway repos with an app of a shell and two pages.
import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { afterAll, expect, test } from "vitest";
import { mapProblems, NEW_SPEC_RUNS, worktreeFiles, type SpecMap } from "./e2e-specs.ts";
import { checkOf } from "./parts.ts";
import { partKeys } from "./passes.ts";

const created: string[] = [];

afterAll(() => {
  for (const directory of created) rmSync(directory, { recursive: true, force: true, maxRetries: 5 });
});

const map: SpecMap = {
  shared: ["src/main.tsx", "e2e/test.ts"],
  specs: { "e2e/a.spec.ts": ["src/pages/A.tsx"], "e2e/b.spec.ts": ["src/pages/B.tsx"] },
};

const app: Record<string, string> = {
  "package.json": '{ "name": "fixture", "type": "module" }\n',
  "src/main.tsx": 'import App from "./App";\nimport "./index.css";\n',
  "src/index.css": "body {}\n",
  "src/App.tsx": 'import A from "@/pages/A";\nimport B from "@/pages/B";\nimport { Shell } from "@/components/layout/Shell";\n',
  "src/components/layout/Shell.tsx": 'import { Button } from "../ui/button";\n',
  "src/components/ui/button.tsx": "export const Button = 1;\n",
  "src/pages/A.tsx": 'import { Widget } from "@/components/a/Widget";\n',
  "src/components/a/Widget.tsx": "export const Widget = 1;\n",
  "src/pages/B.tsx": 'import { Button } from "@/components/ui/button";\nconst Lazy = () => import("../components/b/Lazy");\n',
  "src/components/b/Lazy.tsx": "export default 1;\n",
  "src/pages/A.test.tsx": 'import A from "./A";\n',
  "e2e/test.ts": "export const test = 1;\n",
  "e2e/a.spec.ts": 'import { test } from "./test";\n',
  "e2e/b.spec.ts": 'import { test } from "./test";\n',
  "e2e/signed-in.spec.ts": "export {};\n",
};

class Repo {
  readonly root = mkdtempSync(join(tmpdir(), "e2e-specs-test-"));

  constructor() {
    created.push(this.root);
    this.git("init", "--quiet");
    for (const [path, text] of Object.entries(app)) this.write(path, text);
    this.commit();
    // The branch starts here.
    this.git("update-ref", "refs/remotes/origin/main", "HEAD");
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

  commit(): void {
    this.git("add", "--all");
    this.git("commit", "--quiet", "--allow-empty", "-m", "change");
  }

  /** Every part of the check, by name, in order. */
  parts(specMap = map) {
    const check = checkOf(this.root, specMap);
    const keys = partKeys(this.root, check);
    return new Map(check.parts.map((part, index) => [part.name, { ...part, key: keys[index] }]));
  }

  /** The e2e parts, by name. */
  specs(specMap = map) {
    return new Map([...this.parts(specMap)].filter(([name]) => name.startsWith("e2e ")));
  }

  /** The parts, the e2e ones unless `of` says otherwise, whose keys change with `edit`. */
  changedBy(edit: () => void, of = (specMap: SpecMap) => this.specs(specMap), specMap = map): string[] {
    const before = of(specMap);
    edit();
    const after = of(specMap);
    return [...before].filter(([name, { key }]) => after.get(name)?.key !== key).map(([name]) => name);
  }
}

test.concurrent("every spec of the fake run must be in the map, and every entry must name a file", () => {
  const files = Object.keys(app);
  expect(mapProblems(map, files)).toEqual([]);
  expect(mapProblems(map, [...files, "e2e/c.spec.ts", "e2e/c-signed-in.spec.ts"])).toEqual(["e2e/c.spec.ts is not in the map"]);
  expect(mapProblems({ ...map, specs: { ...map.specs, "e2e/b.spec.ts": ["src/pages/Gone.tsx"] } }, files)).toEqual([
    "src/pages/Gone.tsx names no file",
  ]);
});

test.concurrent("the check runs one part per spec of the fake run, without the signed-in one", () => {
  expect([...new Repo().specs().keys()]).toEqual(["e2e a.spec.ts", "e2e b.spec.ts"]);
});

test.concurrent.each([
  ["a page", "src/pages/A.tsx", ["e2e a.spec.ts"]],
  ["what a page imports", "src/components/a/Widget.tsx", ["e2e a.spec.ts"]],
  ["what a page imports lazily", "src/components/b/Lazy.tsx", ["e2e b.spec.ts"]],
  ["a spec", "e2e/b.spec.ts", ["e2e b.spec.ts"]],
  ["the app's shell", "src/App.tsx", ["e2e a.spec.ts", "e2e b.spec.ts"]],
  ["what the shell imports, though a page imports it too", "src/components/ui/button.tsx", ["e2e a.spec.ts", "e2e b.spec.ts"]],
  ["the shell's CSS", "src/index.css", ["e2e a.spec.ts", "e2e b.spec.ts"]],
  ["a shared e2e file", "e2e/test.ts", ["e2e a.spec.ts", "e2e b.spec.ts"]],
  ["a file in src that nothing imports", "src/orphan.ts", ["e2e a.spec.ts", "e2e b.spec.ts"]],
  ["a unit test", "src/pages/A.test.tsx", []],
  ["the signed-in spec", "e2e/signed-in.spec.ts", []],
])("changing %s (%s) changes the keys of %j", (_, path, specs) => {
  const repo = new Repo();
  expect(repo.changedBy(() => { repo.write(path, `${app[path] ?? ""}export const changed = 1;\n`); })).toEqual(specs);
});

test.concurrent("a spec missing from the map, or whose entry names no file, always runs and reads everything", () => {
  const repo = new Repo();
  repo.write("e2e/c.spec.ts", "export {};\n");
  const broken: SpecMap = { ...map, specs: { ...map.specs, "e2e/b.spec.ts": ["src/pages/Gone.tsx"] } };
  const specs = repo.specs(broken);
  expect(specs.get("e2e a.spec.ts")?.alwaysRuns).toBeUndefined();
  expect(specs.get("e2e b.spec.ts")?.alwaysRuns).toBe(true);
  expect(specs.get("e2e c.spec.ts")?.alwaysRuns).toBe(true);
  expect(specs.get("e2e c.spec.ts")?.reads("supabase/functions/x/index.ts")).toBe(true);
});

test.concurrent(`a spec the branch adds or edits runs ${String(NEW_SPEC_RUNS)} times, an unchanged one once`, () => {
  const repo = new Repo();
  const run = (spec: string, ...repeat: string[]) => [
    ["bun", "run", "test:e2e:browser"],
    ["bun", "run", "test:e2e", "--forbid-only", spec, ...repeat],
  ];
  const once = (spec: string) => run(spec);
  const repeated = (spec: string) => run(spec, "--repeat-each=3");
  repo.write("e2e/c.spec.ts", "export {};\n");
  // Untracked, then committed on the branch.
  expect(repo.specs({ ...map, specs: { ...map.specs, "e2e/c.spec.ts": [] } }).get("e2e c.spec.ts")?.command).toEqual(
    repeated("e2e/c.spec.ts"),
  );
  repo.commit();
  repo.write("e2e/b.spec.ts", 'import { test } from "./test";\ntest;\n');
  const specs = repo.specs({ ...map, specs: { ...map.specs, "e2e/c.spec.ts": [] } });
  expect([...specs.values()].map(({ command }) => command)).toEqual([
    once("e2e/a.spec.ts"),
    repeated("e2e/b.spec.ts"),
    repeated("e2e/c.spec.ts"),
  ]);
});

test.concurrent("the files are the worktree's as git would commit them", () => {
  const repo = new Repo();
  rmSync(join(repo.root, "src/components/b/Lazy.tsx"));
  repo.write("src/new.ts", "export {};\n");
  repo.write(".gitignore", "dist/\n");
  repo.write("dist/out.js", "\n");
  const files = worktreeFiles(repo.root);
  expect(files).toContain("src/new.ts");
  expect(files).not.toContain("src/components/b/Lazy.tsx");
  expect(files).not.toContain("dist/out.js");
});

test.concurrent.each([
  ["the page the smoke and proof specs open", "src/pages/A.tsx", true],
  ["a file of the isolation tests", "e2e/isolation/run.test.ts", true],
  ["the proof command", "strict/proof.ts", true],
  ["what the proof command imports", "strict/proof-branch.ts", true],
  ["a page neither spec opens", "src/pages/B.tsx", false],
])("changing %s (%s) changes the isolation tests' key: %s", (_, path, changes) => {
  const repo = new Repo();
  const files: Record<string, string> = {
    "e2e/smoke.spec.ts": 'import { test } from "./test";\n',
    "e2e/proof.spec.ts": 'import { test } from "./test";\n',
    "e2e/isolation/run.test.ts": "export {};\n",
    "strict/proof.ts": 'import "./proof-branch.ts";\n',
    "strict/proof-branch.ts": "export {};\n",
  };
  for (const [file, text] of Object.entries(files)) repo.write(file, text);
  repo.commit();
  const isolated: SpecMap = {
    ...map,
    specs: { ...map.specs, "e2e/smoke.spec.ts": ["src/pages/A.tsx"], "e2e/proof.spec.ts": ["src/pages/A.tsx"] },
  };
  const isolation = (specMap: SpecMap) => new Map([...repo.parts(specMap)].filter(([name]) => name === "isolation tests"));
  const edit = () => { repo.write(path, `${files[path] ?? app[path] ?? ""}export const changed = 1;\n`); };
  expect(repo.changedBy(edit, isolation, isolated)).toEqual(changes ? ["isolation tests"] : []);
});

test.concurrent("the smoke and proof specs, which the isolation tests run, get a part of their own only while the branch adds or edits them", () => {
  const repo = new Repo();
  repo.write("e2e/smoke.spec.ts", 'import { test } from "./test";\n');
  repo.write("e2e/proof.spec.ts", 'import { test } from "./test";\n');
  repo.commit();
  const isolated: SpecMap = {
    ...map,
    specs: { ...map.specs, "e2e/smoke.spec.ts": ["src/pages/A.tsx"], "e2e/proof.spec.ts": ["src/pages/A.tsx"] },
  };
  // Added on the branch.
  expect([...repo.specs(isolated).keys()]).toEqual(["e2e a.spec.ts", "e2e b.spec.ts", "e2e proof.spec.ts", "e2e smoke.spec.ts"]);
  repo.git("update-ref", "refs/remotes/origin/main", "HEAD");
  expect([...repo.specs(isolated).keys()]).toEqual(["e2e a.spec.ts", "e2e b.spec.ts"]);
  repo.write("e2e/proof.spec.ts", 'import { test } from "./test";\ntest;\n');
  expect(repo.specs(isolated).get("e2e proof.spec.ts")?.command).toEqual([
    ["bun", "run", "test:e2e:browser"],
    ["bun", "run", "test:e2e", "--forbid-only", "e2e/proof.spec.ts", `--repeat-each=${String(NEW_SPEC_RUNS)}`],
  ]);
  // Missing from the map, a spec's part runs on every check, as any spec's would.
  const unmapped: SpecMap = { ...map, specs: { ...map.specs, "e2e/proof.spec.ts": ["src/pages/A.tsx"] } };
  expect(repo.specs(unmapped).get("e2e smoke.spec.ts")?.alwaysRuns).toBe(true);
});

test.concurrent("the map test runs after every e2e part, so a spec missing from the map runs before it fails", () => {
  const repo = new Repo();
  repo.write("e2e/c.spec.ts", "export {};\n");
  const parts = [...repo.parts().values()];
  const names = parts.map(({ name }) => name);
  expect(names.at(-1)).toBe("spec map");
  expect(names.indexOf("e2e c.spec.ts")).toBeLessThan(names.indexOf("spec map"));
  expect(parts.at(-1)?.command).toEqual([["bun", "run", "test", "--allowOnly=false", "e2e/spec-map.test.ts"]]);
  expect(parts.find(({ name }) => name === "unit tests")?.command).toEqual([
    ["bun", "run", "test", "--allowOnly=false", "--exclude", "e2e/spec-map.test.ts"],
  ]);
});
