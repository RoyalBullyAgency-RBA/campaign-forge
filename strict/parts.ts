// What `bun run check` runs, part by part, and which tracked paths each part reads.
import { e2eParts, runsInFakeRun, worktreeFiles, type SpecMap } from "./e2e-specs.ts";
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

/**
 * The baselines are compared with the default branch: its tip gives the limits, and the common base the renames
 * (strict/baseline.ts). Each is a commit, so its ID stands for everything read from it.
 */
function defaultBranch(root: string): string {
  const main = gitOutput(root, ["rev-parse", "--verify", "--quiet", "refs/remotes/origin/main"]);
  if (main === undefined) return "default branch missing";
  const bases = gitOutput(root, ["merge-base", "--all", "HEAD", main]) ?? "";
  return `default branch ${main}\nbases ${bases.split("\n").join(" ")}`;
}

/** The spec files' paths, not their contents: the unit tests check that each is in the map. */
const specNames = (root: string) => worktreeFiles(root).filter(runsInFakeRun).join("\n");

const parts: Part[] = [
  {
    name: "types",
    command: "bun run typecheck",
    reads: any(
      under("src", "e2e", "supabase/functions"),
      oneOf("vite.config.ts", "vitest.config.ts", "playwright.config.ts", "playwright.signed-in.config.ts"),
    ),
  },
  {
    name: "lint and presets",
    command: "bun run lint && bun run strict:presets",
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
  { name: "build", command: "bun run build", reads: app },
  {
    name: "unit tests",
    command: "bun run test --allowOnly=false",
    reads: any(under("src"), oneOf("vitest.config.ts", ".env", "e2e/spec-map.ts", "e2e/spec-map.test.ts")),
    inputs: specNames,
  },
  { ...strictSuite, reusedWhenFull: true },
  { name: "functions tests", command: "bun run test:functions", reads: under("supabase/functions") },
  { name: "isolation tests", command: "bun run test:e2e:browser && bun run test:isolation", reads: browser },
];

/** The check of the worktree at `root`: the parts above, then one per e2e spec there (strict/e2e-specs.ts). */
export const checkOf = (root: string, map: SpecMap): Check => ({
  parts: [...parts, ...e2eParts(root, map, browser)],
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
    oneOf("supabase/config.toml", ".github/dependabot.yml", ".env.example", ".gitignore", "components.json"),
  ),
});
