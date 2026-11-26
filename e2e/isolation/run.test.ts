// e2e/isolation/run.ts must run the tests against the server it starts, and no other.
import { spawn } from "node:child_process";
import { createServer, type Server } from "node:http";
import { describe, expect, it } from "vitest";

interface Run {
  code: number | null;
  output: string;
}

function run(port: string): Promise<Run> {
  return new Promise((resolve) => {
    const child = spawn(process.execPath, ["e2e/isolation/run.ts", "e2e/smoke.spec.ts"], {
      env: { ...process.env, E2E_PORT: port },
    });
    let output = "";
    child.stdout.on("data", (chunk: Buffer) => (output += chunk.toString()));
    child.stderr.on("data", (chunk: Buffer) => (output += chunk.toString()));
    child.once("exit", (code) => resolve({ code, output }));
  });
}

/** A server like one an earlier run left behind: it serves something on the port, and counts the requests. */
async function held(host: string, port = 0): Promise<{ server: Server; port: number; requests: () => number }> {
  let requests = 0;
  const server = createServer((_request, response) => {
    requests += 1;
    response.end("an old server");
  });
  await new Promise<void>((resolve, reject) => {
    server.once("error", reject);
    server.listen(port, host, resolve);
  });
  const address = server.address();
  if (address === null || typeof address === "string") throw new Error("no port");
  return { server, port: address.port, requests: () => requests };
}

const close = (server: Server) => new Promise((resolve) => server.close(resolve));

async function freePort(): Promise<number> {
  const { server, port } = await held("127.0.0.1");
  await close(server);
  return port;
}

const ipv6 = await held("::1").then(
  async ({ server }) => {
    await close(server);
    return true;
  },
  () => false,
);

describe("pnpm test:e2e", () => {
  for (const host of ["127.0.0.1", ...(ipv6 ? ["::1"] : [])]) {
    it(`fails before any test when a server listens on ${host} at the port`, async () => {
      const old = await held(host);
      try {
        const result = await run(String(old.port));
        expect(result.code).toBe(1);
        expect(result.output).toContain(`Port ${String(old.port)} is already in use`);
        expect(result.output).toContain("E2E_PORT");
        expect(result.output).not.toContain("Running");
        expect(old.requests()).toBe(0);
      } finally {
        await close(old.server);
      }
    });
  }

  it("fails on a port that isn't one", async () => {
    const result = await run("");
    expect(result.code).toBe(1);
    expect(result.output).toContain("E2E_PORT must be a port number");
  });

  it("passes on a free port", async () => {
    const result = await run(String(await freePort()));
    expect(result.output).toContain("2 passed");
    expect(result.code).toBe(0);
  });
});
