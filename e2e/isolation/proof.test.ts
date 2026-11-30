// `bun run proof` must run a fake-backend spec as `bun run test:e2e` does, and publish what it saved.
import { execFileSync, spawn } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { createServer } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, expect, it } from "vitest";

const remote = mkdtempSync(join(tmpdir(), "proof-remote-"));
afterAll(() => {
  rmSync(remote, { recursive: true, force: true, maxRetries: 5 });
});

const git = (...args: string[]) => execFileSync("git", args, { cwd: remote, encoding: "utf8" }).trim();

function freePort(): Promise<number> {
  return new Promise((resolve, reject) => {
    const server = createServer();
    server.once("error", reject);
    server.listen(0, "127.0.0.1", () => {
      const address = server.address();
      server.close(() => {
        if (address === null || typeof address === "string") reject(new Error("no port"));
        else resolve(address.port);
      });
    });
  });
}

function proof(spec: string, port: number): Promise<{ code: number | null; output: string }> {
  return new Promise((resolve) => {
    const child = spawn(process.execPath, ["strict/proof.ts", spec], {
      // Its own identity for the proof commit, since GitHub's runners have none.
      env: {
        ...process.env,
        E2E_PORT: String(port),
        PROOF_REMOTE: remote,
        GIT_AUTHOR_NAME: "Test",
        GIT_AUTHOR_EMAIL: "test@example.com",
        GIT_COMMITTER_NAME: "Test",
        GIT_COMMITTER_EMAIL: "test@example.com",
      },
    });
    let output = "";
    child.stdout.on("data", (chunk: Buffer) => (output += chunk.toString()));
    child.stderr.on("data", (chunk: Buffer) => (output += chunk.toString()));
    child.once("exit", (code) => { resolve({ code, output }); });
  });
}

it("runs a fake-backend spec through the isolation runner and pushes its screenshot to proof", async () => {
  git("init", "--quiet", "--bare");
  const result = await proof("e2e/proof.spec.ts", await freePort());
  expect(result.output).not.toContain("Run the fake browser tests with");
  expect(result.output).toContain("1 passed");
  expect(result.code).toBe(0);
  const files = git("ls-tree", "-r", "--name-only", "proof").split("\n");
  expect(files).toHaveLength(1);
  expect(files[0]).toMatch(/^\d{8}-\d{6}-[0-9a-f]+-[0-9a-f]{8}\/sign-in\.png$/);
  const commit = git("rev-parse", "proof");
  expect(result.output).toContain(`/blob/${commit}/${files[0] ?? ""}?raw=true`);
});
