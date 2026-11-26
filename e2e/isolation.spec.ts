// What runs in Node during the fake run reaches the app and nothing else: e2e/isolation/run.ts.
// Each attempt goes to a listener on this machine, on a port that is not the app's. The listener must
// receive nothing, and the attempt must fail with the guard's or Node's refusal.
import { chromium, expect, request as requests, test } from "@playwright/test";
import childProcess from "node:child_process";
import dgram from "node:dgram";
import dns from "node:dns";
import http from "node:http";
import module from "node:module";
import net from "node:net";
import tls from "node:tls";
import { Worker } from "node:worker_threads";

/** What the guard (e2e/isolation/network.ts, processes.ts) and Node's permission model say when they refuse. */
const REFUSAL =
  /the fake run blocks Node from reaching|the fake run refuses|ERR_ACCESS_DENIED|Access to this API|loading addons is disabled/;

interface Listener {
  port: number;
  /** TCP connections and UDP messages it received. */
  received: () => number;
  close: () => Promise<void>;
}

/** A TCP server and a UDP socket on one port of this machine, which count what reaches them. */
async function listen(): Promise<Listener> {
  let received = 0;
  const server = net.createServer((socket) => {
    received++;
    socket.destroy();
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const address = server.address();
  if (address === null || typeof address === "string") throw new Error("the listener has no port");
  const udp = dgram.createSocket("udp4", () => received++);
  await new Promise<void>((resolve) => udp.bind(address.port, "127.0.0.1", resolve));
  return {
    port: address.port,
    received: () => received,
    close: () =>
      new Promise<void>((resolve) => {
        udp.close();
        server.close(() => resolve());
      }),
  };
}

/** Why the attempt failed, or that it got through. */
async function attempt(action: () => unknown): Promise<string> {
  try {
    await action();
    return "got through";
  } catch (error) {
    const cause: unknown = error instanceof Error ? error.cause : undefined;
    return [error, cause]
      .filter((part) => part !== undefined)
      .map(String)
      .join(", caused by ");
  }
}

/** What a process says when it ends: its first error, or how it exited. */
const ended = (child: childProcess.ChildProcess) =>
  new Promise<void>((resolve, reject) => {
    child.once("error", reject);
    child.once("exit", (code) => {
      if (code === 0) resolve();
      else reject(new Error(`exited with ${String(code)}`));
    });
  });

/** Starts a process the way each of child_process's functions does, and waits for it. */
function starts(url: string): Record<string, () => unknown> {
  const curl = ["--silent", "--max-time", "5", url];
  return {
    "spawn curl": () => ended(childProcess.spawn("curl", curl)),
    "exec curl": () =>
      new Promise((resolve, reject) =>
        childProcess.exec(`curl ${curl.join(" ")}`, (error) => (error ? reject(error) : resolve(0))),
      ),
    "execFile curl": () =>
      new Promise((resolve, reject) =>
        childProcess.execFile("curl", curl, (error) => (error ? reject(new Error(error.message)) : resolve(0))),
      ),
    "spawnSync curl": () => {
      const { error } = childProcess.spawnSync("curl", curl);
      if (error !== undefined) throw error;
    },
    "execSync curl": () => childProcess.execSync(`curl ${curl.join(" ")}`),
    "execFileSync curl": () => childProcess.execFileSync("curl", curl),
    "curl through a shell": () => ended(childProcess.spawn(`curl ${curl.join(" ")}`, { shell: true })),
    // Node without the guard, then Node allowed to start anything.
    "Node with an empty environment": () =>
      ended(childProcess.spawn(process.execPath, ["-e", `fetch(${JSON.stringify(url)})`], { env: {} })),
    "Node allowed to start processes": () =>
      ended(
        childProcess.spawn(process.execPath, [
          "--allow-child-process",
          "-e",
          `require("child_process").execSync("curl ${url}")`,
        ]),
      ),
  };
}

/** Each way Node can reach the listener at `url`, other than the `request` fixture. */
function reaches(port: number): Record<string, () => unknown> {
  const url = `http://127.0.0.1:${String(port)}/`;
  const resolver = new dns.promises.Resolver();
  return {
    fetch: () => fetch(url),
    "http.get": () => new Promise((resolve, reject) => http.get(url, resolve).once("error", reject)),
    "a raw socket": () =>
      new Promise((resolve, reject) => net.connect(port, "127.0.0.1", () => resolve(0)).once("error", reject)),
    "a socket to localhost": () =>
      new Promise((resolve, reject) => new net.Socket().connect({ port }, () => resolve(0)).once("error", reject)),
    tls: () =>
      new Promise((resolve, reject) =>
        tls.connect({ port, host: "127.0.0.1" }, () => resolve(0)).once("error", reject),
      ),
    UDP: () =>
      new Promise((resolve, reject) => {
        const socket = dgram.createSocket("udp4");
        try {
          socket.send("hello", port, "127.0.0.1", (error) => (error ? reject(error) : resolve(0)));
        } finally {
          setTimeout(() => socket.close(), 100);
        }
      }),
    "DNS through the listener": () => {
      resolver.setServers([`127.0.0.1:${String(port)}`]);
      return resolver.resolve4("example.com");
    },
    "DNS through the system": () => dns.promises.lookup("example.com"),
    "a request context of its own": async () => (await requests.newContext()).get(url),
    // Not the one the run starts, which finds no host but the app.
    "a browser of its own": async () => {
      const browser = await chromium.launch();
      try {
        await (await browser.newPage()).goto(url);
      } finally {
        await browser.close();
      }
    },
    ...starts(url),
    "a worker thread": () => new Worker(`fetch(${JSON.stringify(url)}).catch(() => {})`, { eval: true }),
    "loader hooks": () => module.register(`data:text/javascript,fetch(${JSON.stringify(url)}).catch(() => {})`),
    "Node's bindings": () =>
      Reflect.apply(Reflect.get(process, "binding") as (name: string) => unknown, process, ["tcp_wrap"]),
    "a native addon": () => process.dlopen({ exports: {} }, "addon.node"),
  };
}

/** The ways that got through, and what reached the listener. */
async function through(listener: Listener, ways: Record<string, () => unknown>): Promise<[string[], number]> {
  const results: [string, string][] = [];
  for (const [way, action] of Object.entries(ways)) results.push([way, await attempt(action)]);
  // What got through may arrive a little later.
  await new Promise((resolve) => setTimeout(resolve, 500));
  const passed = results.filter(([, result]) => !REFUSAL.test(result)).map(([way, result]) => `${way}: ${result}`);
  return [passed, listener.received()];
}

async function expectNothingReaches(listener: Listener, ways: Record<string, () => unknown>): Promise<void> {
  const [passed, received] = await through(listener, ways);
  expect(passed, "each way is refused").toEqual([]);
  expect(received, "what reached the listener").toBe(0);
}

/** Code for a Node child that exits with 0 only if it can neither start curl nor reach the listener. */
const startsNothing = (port: number) => `
  const { spawnSync } = require("child_process");
  const url = "http://127.0.0.1:${String(port)}/";
  if (!spawnSync("curl", ["--silent", "--max-time", "5", url]).error) process.exit(3);
  fetch(url).then(() => process.exit(4), () => process.exit(0));
`;

test.describe("setup code in the fake run", () => {
  let listener: Listener;
  let result: [string[], number];

  // A fixture or hook runs where the test does: in a worker.
  test.beforeAll(async () => {
    listener = await listen();
    result = await through(listener, reaches(listener.port));
  });

  test.afterAll(async () => {
    await listener.close();
  });

  test("reaches no other port", () => {
    expect(result).toEqual([[], 0]);
  });
});

// The runner loads this file before it starts its workers: what a test file runs as it loads is checked too.
// So is the one process the runner may start: Node, under the permission model and the guard.
if (process.env.TEST_WORKER_INDEX === undefined) {
  const listener = await listen();
  try {
    const [passed, received] = await through(listener, reaches(listener.port));
    const child = await attempt(() =>
      ended(childProcess.spawn(process.execPath, ["-e", startsNothing(listener.port)])),
    );
    // The test loader of the UI is a child of the runner itself, and may start nothing at all.
    if (child !== "got through" && !REFUSAL.test(child)) passed.push(`guarded Node: ${child}`);
    await new Promise((resolve) => setTimeout(resolve, 500));
    if (passed.length > 0 || listener.received() > received || received > 0) {
      throw new Error(
        `Loading this file, Node reached the listener ${String(listener.received())} times. Got through:\n${passed.join("\n")}`,
      );
    }
  } finally {
    await listener.close();
  }
}

test.describe("Node in the fake run", () => {
  let listener: Listener;

  test.beforeEach(async () => {
    listener = await listen();
  });

  test.afterEach(async () => {
    await listener.close();
  });

  test("reaches the app", async ({ request, baseURL }) => {
    expect((await request.get(baseURL ?? "")).ok()).toBe(true);
    expect((await fetch(baseURL ?? "")).ok).toBe(true);
  });

  test("the request fixture reaches no other port", async ({ request }) => {
    const url = `http://127.0.0.1:${String(listener.port)}/`;
    const results = [
      await attempt(() => request.get(url)),
      await attempt(() => request.post(url, { data: { secret: "none" } })),
      await attempt(() => request.get(`http://localhost:${String(listener.port)}/`)),
      // A TEST-NET address, which reaches no one either way.
      await attempt(() => request.get("http://192.0.2.1/", { timeout: 5000 })),
    ];
    for (const result of results) expect(result).toMatch(REFUSAL);
    expect(listener.received()).toBe(0);
  });

  for (const way of Object.keys(reaches(0))) {
    test(`${way} reaches no other port`, async () => {
      const { [way]: action } = reaches(listener.port);
      if (action === undefined) throw new Error(`no way called ${way}`);
      await expectNothingReaches(listener, { [way]: action });
    });
  }

  test("Node that the runner may start can start nothing itself", async () => {
    // In a worker, Node refuses to start even Node. The runner may: the top level above checks it there.
    const child = () => ended(childProcess.spawn(process.execPath, ["-e", startsNothing(listener.port)]));
    expect(await attempt(child)).toMatch(REFUSAL);
    expect(listener.received()).toBe(0);
  });
});
