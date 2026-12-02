// What `bun run check` runs, part by part, and which tracked paths each part reads.
import { findRenames } from "./baseline.ts";
import { e2eSpecs, worktreeFiles, type E2eSpecs, type SpecMap } from "./e2e-specs.ts";
import { gitOutput, type Check, type Part } from "./passes.ts";
import { strictSuite } from "./strict-suite.ts";

const under =
  (...folders: string[]) =>
  (path: string) =>
    folders.some((folder) => path.startsWith(`${folder}/`));

const oneOf = (...files: string[]) => {
  const set = new Set(files);
  return (path: string) => set.has(path);
};

const any =
  (...tests: ((path: string) => boolean)[]) =>
  (path: string) =>
    tests.some((test) => test(path));

const app = any(under("src", "public"), oneOf("index.html", "vite.config.ts", "tailwind.config.ts", "postcss.config.js", ".env"));
const browser = any(app, under("e2e"), oneOf("playwright.config.ts"));

const isBaseline = (path: string) => /^strict\/[^/]+-baseline\.json$/.test(path);

/** One commit of `git log --raw -z`: its renames and baseline changes, with their contents, or "" for neither. */
function stepOf(entry: string): string {
  const fields = entry.split("\0").filter((field) => field.trim() !== "");
  const kept: string[] = [];
  for (let at = 0; at < fields.length; ) {
    const meta = fields[at] ?? "";
    const status = meta.split(" ").at(-1) ?? "";
    const count = /^[RC]/.test(status) ? 2 : 1;
    const paths = fields.slice(at + 1, at + 1 + count);
    if (count === 2 || paths.some(isBaseline)) kept.push(`${meta} ${paths.join(" ")}`);
    at += 1 + count;
  }
  return kept.join("\t");
}

/**
 * What the baselines' comparison reads from the default branch (strict/baseline.ts): the common base, which fixes the
 * history up to it, and each first-parent commit since that renames a file or changes a baseline, with the contents.
 * A commit that does neither leaves the limits as they were, so it leaves the key alone.
 */
function defaultBranch(root: string): string {
  const main = gitOutput(root, ["rev-parse", "--verify", "--quiet", "refs/remotes/origin/main"]);
  if (main === undefined) return "default branch missing";
  const bases = gitOutput(root, ["merge-base", "--all", "HEAD", main]) ?? "";
  const [base = ""] = bases.split("\n");
  if (base === "") return `default branch ${main}, no common base`;
  const format = ["--first-parent", "--diff-merges=first-parent", "--raw", "-z", "--no-abbrev", "--format=%x01"];
  const log = gitOutput(root, ["log", ...format, ...findRenames, `${base}..${main}`]);
  if (log === undefined) return `default branch ${main}, unreadable`;
  const steps = log.split("\u0001").map(stepOf).filter((step) => step !== "");
  return `bases ${bases.split("\n").join(" ")}\n${steps.join("\n")}`;
}

/** The paths a spec could read, not their contents: the map test checks each spec is in the map and each entry names one. */
const browserFileNames = (root: string) => worktreeFiles(root).filter(browser).join("\n");

const MAP_TEST = "e2e/spec-map.test.ts";

// No part runs `bun run typecheck`: the presets run tsc and deno check over the same files, stricter, and allow no
// problems (strict/types-covered.test.ts).
const parts: Part[] = [
  {
    name: "lint and presets",
    command: [
      ["bun", "run", "lint"],
      ["bun", "run", "strict:presets"],
    ],
    // ESLint, deno lint, dependency-cruiser and knip read every source file, and the baselines say what may stay.
    reads: any(
      under("src", "e2e", "strict", "supabase/functions"),
      oneOf(
        "eslint.config.js",
        "vite.config.ts",
        "vitest.config.ts",
        "playwright.config.ts",
        "playwright.signed-in.config.ts",
        "tailwind.config.ts",
        "postcss.config.js",
        "index.html",
      ),
    ),
    inputs: defaultBranch,
  },
  { name: "build", command: [["bun", "run", "build"]], reads: app },
  {
    name: "unit tests",
    command: [["bun", "run", "test", "--allowOnly=false", "--exclude", MAP_TEST]],
    reads: any(under("src"), oneOf("vitest.config.ts", ".env")),
  },
  { ...strictSuite, reusedWhenFull: true },
  { name: "functions tests", command: [["bun", "run", "test:functions"]], reads: under("supabase/functions") },
];

/**
 * The isolation tests run the runner on smoke.spec.ts and `bun run proof` on proof.spec.ts, each whole: those specs
 * get no part of their own unless the branch adds or edits them (strict/e2e-specs.ts).
 */
const RUN_BY_ISOLATION_TESTS = ["e2e/smoke.spec.ts", "e2e/proof.spec.ts"];

/** They read what those specs read, besides their own folder and the proof command. */
function isolationTests(specs: E2eSpecs): Part {
  const name = "isolation tests";
  const command: Part["command"] = [
    ["bun", "run", "test:e2e:browser"],
    ["bun", "run", "test:isolation"],
  ];
  const own = specs.closureOf(["e2e/isolation/", "strict/proof.ts"]);
  const runs = RUN_BY_ISOLATION_TESTS.map(specs.readsOf);
  const known = runs.filter((reads) => reads !== undefined);
  if (known.length < runs.length) return { name, command, reads: browser };
  return { name, command, reads: (path) => own.has(path) || known.some((reads) => reads(path)) };
}

/** After the e2e parts, so that a spec missing from the map has run before this fails on it. */
const mapTest: Part = {
  name: "spec map",
  command: [["bun", "run", "test", "--allowOnly=false", MAP_TEST]],
  reads: any(under("src/test"), oneOf("vitest.config.ts", "e2e/spec-map.ts", MAP_TEST)),
  inputs: browserFileNames,
};

/** The parts above, the isolation tests, one part per e2e spec (strict/e2e-specs.ts), and the map test. */
const partsWith = (specs: E2eSpecs): Part[] => [...parts, isolationTests(specs), ...specs.parts, mapTest];

/** The check of the worktree at `root`. */
export const checkOf = (root: string, map: SpecMap): Check => ({
  parts: partsWith(e2eSpecs(root, map, browser, RUN_BY_ISOLATION_TESTS)),
  // The packages, the tsconfigs every tool reads, the toolchain pins (in the workflow) and the check itself.
  global: any(
    oneOf(
      "package.json",
      "bun.lock",
      ".orchestrator.json",
      ".github/workflows/check.yml",
      "strict/check.ts",
      "strict/parts.ts",
      "strict/passes.ts",
      "strict/process.ts",
      "strict/strict-suite.ts",
      "strict/e2e-specs.ts",
    ),
    (path) => /^(strict\/)?tsconfig[^/]*\.json$/.test(path),
  ),
  affectsNoCheck: any(
    under("docs", "supabase/migrations", ".lovable"),
    (path) => /^[^/]+\.md$/.test(path),
    oneOf(
      "supabase/config.toml",
      ".github/dependabot.yml",
      ".github/workflows/dependabot-automerge.yml",
      ".env.example",
      ".gitignore",
      "components.json",
    ),
  ),
});
