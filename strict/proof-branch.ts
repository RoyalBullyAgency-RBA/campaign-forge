// Commits screenshots to the orphan branch `proof` of a remote, without touching
// the checkout, its index or any other branch, and never force-pushing.
import { spawnSync } from "node:child_process";
import { randomBytes } from "node:crypto";
import { existsSync, mkdtempSync, readdirSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { basename, join } from "node:path";

export const proofBranch = "proof";
const attempts = 3;

export interface Screenshot {
  /** The file name in the commit, under `directory`. */
  name: string;
  /** Where the file is now. */
  path: string;
}

export interface Proof {
  /** The repo whose objects the commit is written to. */
  cwd: string;
  /** A remote's name, URL or path. */
  remote: string;
  /** Where in the branch the screenshots go. */
  directory: string;
  screenshots: Screenshot[];
  message: string;
}

/**
 * A directory name of this run's own, for its Playwright output and in the branch. The random
 * suffix keeps two runs started in the same second at the same commit apart.
 */
export function runDirectory(head: string, now: Date = new Date()): string {
  const stamp = now.toISOString().replace(/[-:]/g, "").replace("T", "-").slice(0, 15);
  return `${stamp}-${head}-${randomBytes(4).toString("hex")}`;
}

/** Every PNG under `output`, in name order. */
export function screenshotsIn(output: string): Screenshot[] {
  if (!existsSync(output)) return [];
  return readdirSync(output, { recursive: true, encoding: "utf8" })
    .filter((path) => path.endsWith(".png"))
    .sort()
    .map((path) => ({ name: basename(path), path: join(output, path) }));
}

function git(cwd: string, args: string[], env: NodeJS.ProcessEnv = process.env): string {
  const { status, stdout, stderr, error } = spawnSync("git", args, { cwd, env, encoding: "utf8" });
  if (error !== undefined) throw error;
  if (status !== 0) throw new Error(`git ${args.join(" ")} exited ${String(status)}\n${stderr}`);
  return stdout.trim();
}

/** The branch's commit on the remote, fetched, or undefined while it does not exist. */
function fetchBranch(cwd: string, remote: string): string | undefined {
  if (git(cwd, ["ls-remote", remote, `refs/heads/${proofBranch}`]) === "") return undefined;
  git(cwd, ["fetch", "--quiet", "--no-tags", remote, `refs/heads/${proofBranch}`]);
  return git(cwd, ["rev-parse", "FETCH_HEAD"]);
}

function commitOnto(proof: Proof, parent: string | undefined): string {
  const directory = mkdtempSync(join(tmpdir(), "proof-index-"));
  try {
    const env = { ...process.env, GIT_INDEX_FILE: join(directory, "index") };
    const { cwd } = proof;
    git(cwd, parent === undefined ? ["read-tree", "--empty"] : ["read-tree", parent], env);
    for (const { name, path } of proof.screenshots) {
      const blob = git(cwd, ["hash-object", "-w", "--no-filters", path]);
      git(cwd, ["update-index", "--add", "--cacheinfo", `100644,${blob},${proof.directory}/${name}`], env);
    }
    const tree = git(cwd, ["write-tree"], env);
    const parents = parent === undefined ? [] : ["-p", parent];
    return git(cwd, ["commit-tree", tree, ...parents, "-m", proof.message], env);
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
}

/** Returns the pushed commit. Someone else's push in between is built on, not overwritten. */
export function publishProof(proof: Proof): string {
  for (let attempt = 1; ; attempt += 1) {
    const commit = commitOnto(proof, fetchBranch(proof.cwd, proof.remote));
    const { status, stderr } = spawnSync("git", ["push", "--quiet", proof.remote, `${commit}:refs/heads/${proofBranch}`], {
      cwd: proof.cwd,
      encoding: "utf8",
    });
    if (status === 0) return commit;
    if (attempt === attempts) throw new Error(`could not push to ${proofBranch}\n${stderr}`);
  }
}

/** The repo's page on GitHub, from a remote's URL, or the URL itself if it is not on GitHub. */
export function webBase(url: string): string {
  const match = /github\.com[:/]([^/]+)\/(.+?)(?:\.git)?\/?$/.exec(url);
  return match === null ? url : `https://github.com/${match[1] ?? ""}/${match[2] ?? ""}`;
}

/** Markdown for a PR that shows each screenshot. */
export function markdown(base: string, commit: string, { directory, screenshots }: Proof, title: string): string {
  const images = screenshots.map(
    ({ name }) => `![${name.replace(/[.]png$/, "")}](${base}/blob/${commit}/${directory}/${encodeURIComponent(name)}?raw=true)`,
  );
  return [`### Screenshots`, "", title, "", ...images].join("\n");
}
