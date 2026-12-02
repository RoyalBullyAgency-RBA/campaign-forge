// Whether CI already passed this exact code. A run that passes records the tree it tested as a commit status
// (`context` below) on the commit it ran for. A run whose tree matches one recorded on its commit or a parent skips
// the parts: a fast-forward of main to a PR's head, or a merge of an up-to-date PR, is the code its PR run passed.
// Usage, in .github/workflows/check.yml: node strict/tested-code.ts >> "$GITHUB_OUTPUT", with GH_TOKEN, REPO and
// RUN_ATTEMPT set. Prints tree=<the tested tree> and skip=true|false.
import { execFileSync } from "node:child_process";

export const context = "Check: tested code";

export interface Status {
  context: string;
  state: string;
  description: string | null;
}

/** A rerun runs whole, so it can be used to run the parts again on purpose. */
export function skips(tree: string, statuses: readonly Status[], attempt: number): boolean {
  if (attempt !== 1) return false;
  return statuses.some((status) => status.context === context && status.state === "success" && status.description === tree);
}

const git = (...args: string[]) => execFileSync("git", args, { encoding: "utf8" }).trim();

/** The statuses of HEAD and its parents. Any failure to read them counts as none, so the parts run. */
function statusesNearHead(repo: string): Status[] {
  const commits = [git("rev-parse", "HEAD"), ...git("rev-parse", "HEAD^@").split("\n").filter(Boolean)];
  return commits.flatMap((sha) => {
    try {
      const json = execFileSync("gh", ["api", `repos/${repo}/commits/${sha}/statuses?per_page=100`], { encoding: "utf8" });
      return JSON.parse(json) as Status[];
    } catch {
      return [];
    }
  });
}

if (import.meta.main) {
  const tree = git("rev-parse", "HEAD^{tree}");
  const repo = process.env["REPO"] ?? "";
  const attempt = Number(process.env["RUN_ATTEMPT"] ?? "1");
  const skip = repo !== "" && skips(tree, statusesNearHead(repo), attempt);
  console.error(skip ? `this code (tree ${tree}) already passed: the parts are skipped` : `tree ${tree}: the parts run`);
  console.log(`tree=${tree}`);
  console.log(`skip=${String(skip)}`);
}
