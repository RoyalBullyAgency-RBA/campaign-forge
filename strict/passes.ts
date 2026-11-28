// A check's passes on this machine, each named by a key of exactly what the check read and ran.
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { homedir, tmpdir } from "node:os";
import { join, resolve } from "node:path";

/** One part of the check: what it runs, and which tracked paths it reads. */
export interface Part {
  name: string;
  command: string;
  reads: (path: string) => boolean;
}

const git = (root: string, args: string[], env: NodeJS.ProcessEnv = process.env) =>
  execFileSync("git", args, { cwd: root, env, encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] });

/**
 * Each path in the worktree as git would commit it, tracked or not ignored, with its mode and object ID. Git
 * normalizes line endings as it stores a file, so a CRLF checkout and an LF copy of one file have one ID. The real
 * index is left alone: the worktree is added to a copy of it.
 */
function objectIds(root: string): { path: string; entry: string }[] {
  const directory = mkdtempSync(join(tmpdir(), "strict-index-"));
  try {
    const index = join(directory, "index");
    const realIndex = resolve(root, git(root, ["rev-parse", "--git-path", "index"]).trim());
    // Its cached file times let git rehash only the files that changed.
    if (existsSync(realIndex)) copyFileSync(realIndex, index);
    const env = { ...process.env, GIT_INDEX_FILE: index };
    git(root, ["-c", "core.safecrlf=false", "add", "--all"], env);
    return git(root, ["ls-files", "--stage", "-z"], env)
      .split("\0")
      .filter((entry) => entry !== "")
      .map((entry) => {
        const [modeAndId = "", path = ""] = entry.split("\t");
        return { path, entry: `${modeAndId} ${path}` };
      });
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
}

const version = (tool: string) => execFileSync(tool, ["--version"], { encoding: "utf8" }).split("\n")[0]?.trim();

/** The tools every part runs with, besides the packages in `bun.lock`. */
function toolVersions(): string {
  return [
    `node ${process.version}`,
    `bun ${String(version("bun"))}`,
    String(version("deno")),
    String(version("git")),
    `platform ${process.platform} ${process.arch}`,
  ].join("\n");
}

export function partKey(root: string, part: Part): string {
  const read = objectIds(root)
    .filter(({ path }) => part.reads(path))
    .map(({ entry }) => entry);
  return createHash("sha256")
    .update(`part ${part.name}\ncommand ${part.command}\n${toolVersions()}\n${read.join("\n")}\n`)
    .digest("hex")
    .slice(0, 16);
}

const passes = () => join(homedir(), ".cache", "campaign-forge", "passes");

export const hasPass = (key: string) => existsSync(join(passes(), key));

/** Written to a temporary file and renamed, so another checkout running the check never sees half a pass. */
export function recordPass(key: string): void {
  mkdirSync(passes(), { recursive: true });
  const temporary = join(passes(), `.${key}.${String(process.pid)}`);
  writeFileSync(temporary, `${new Date().toISOString()}\n`);
  renameSync(temporary, join(passes(), key));
}
