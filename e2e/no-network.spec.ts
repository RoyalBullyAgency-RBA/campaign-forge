// Node in the fake run, as well as the browser, reaches the app and nothing else.
import { spawn } from "node:child_process";
import dgram from "node:dgram";
import dns from "node:dns/promises";
import http from "node:http";
import net from "node:net";
import { BLOCKED } from "./no-network";
import { expect, test } from "./test";

/** A server on this machine that is not the app. It counts who reaches it. */
async function bystander(attempt: (url: string) => Promise<void>): Promise<number> {
  let reached = 0;
  const server = net.createServer((socket) => {
    reached += 1;
    socket.destroy();
  });
  await new Promise<void>((done) => server.listen(0, "127.0.0.1", done));
  const { port } = server.address() as net.AddressInfo;
  try {
    await attempt(`http://127.0.0.1:${String(port)}/rest/v1/campaigns`);
  } finally {
    await new Promise((done) => server.close(done));
  }
  return reached;
}

const message = (error: unknown): string =>
  error instanceof Error ? `${error.message} ${message(error.cause)}` : "";

test("the request fixture reaches no host", async ({ request }) => {
  await expect(request.get("https://192.0.2.1/rest/v1/campaigns")).rejects.toThrow(BLOCKED);
  const reached = await bystander(async (url) => {
    await expect(request.get(url)).rejects.toThrow(BLOCKED);
    await expect(request.post(url, { data: { name: "seed" } })).rejects.toThrow(BLOCKED);
  });
  expect(reached).toBe(0);
});

test("fetch, http, sockets and UDP in a test reach no host", async () => {
  const reached = await bystander(async (url) => {
    expect(message(await fetch(url).catch((error: unknown) => error))).toContain(BLOCKED);
    const viaHttp = await new Promise<unknown>((done) => http.get(url, done).on("error", done));
    expect(message(viaHttp)).toContain(BLOCKED);
    const { port } = new URL(url);
    const socket = await new Promise<unknown>((done) => net.connect(Number(port), "127.0.0.1").on("error", done));
    expect(message(socket)).toContain(BLOCKED);
    const udp = dgram.createSocket("udp4");
    expect(() => {
      udp.send("hello", Number(port), "127.0.0.1");
    }).toThrow(BLOCKED);
    udp.close();
  });
  expect(reached).toBe(0);
  await expect(dns.lookup("supabase.co")).rejects.toThrow(BLOCKED);
});

/** Runs `script` in Node the way e2e/ may start a process at all (see strict/no-spawn.js), and returns its output. */
async function inNode(script: string, url: string): Promise<string> {
  const child = spawn(process.execPath, ["--permission", "--allow-fs-read=*", "-e", script, url], {
    stdio: ["ignore", "pipe", "inherit"],
  });
  let output = "";
  child.stdout.on("data", (chunk: Buffer) => (output += chunk.toString()));
  await new Promise((done) => child.on("close", done));
  return output;
}

test("a process the test starts reaches no host", async () => {
  const reached = await bystander(async (url) => {
    const output = await inNode(
      "fetch(process.argv[1]).then(() => console.log('reached'), (e) => console.log(e.cause?.message))",
      url,
    );
    expect(output).toContain(BLOCKED);
  });
  expect(reached).toBe(0);
});

test("a process the test starts cannot start a native client such as curl", async () => {
  const reached = await bystander(async (url) => {
    const output = await inNode(
      `try { require("node:child_process").spawnSync("curl", ["-s", "-X", "POST", process.argv[1]]); console.log("started") }
       catch (e) { console.log(e.code) }`,
      url,
    );
    expect(output).toContain("ERR_ACCESS_DENIED");
  });
  expect(reached).toBe(0);
});

test("the app is still reached", async ({ request, baseURL }) => {
  const response = await request.get(baseURL ?? "");
  expect(response.ok()).toBe(true);
});
