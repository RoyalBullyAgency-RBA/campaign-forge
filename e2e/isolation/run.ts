// Runs the fake browser tests, so that what runs in Node can reach the app and nothing else.
// `bun run test:e2e [playwright test arguments]`, and `bun run test:e2e:ui`.
//
// The test code runs in Playwright's processes, all under Node's permission model with
// e2e/isolation/preload.ts loaded first: no process they start can be anything but Node, under the same
// guard. What has to start other programs runs here, outside them: the app server, and the browser, which
// the workers reach through a browser server and which finds no host but the app.
import { spawn, type ChildProcess, type StdioOptions } from "node:child_process";
import { createRequire } from "node:module";
import { connect } from "node:net";
import { chromium } from "@playwright/test";
import { loadEnv } from "vite";
import { buildKey } from "../build-key.ts";
import { appPort } from "../port.ts";
import { ALLOWED_PORTS, BROWSER_ENDPOINT, LIVE_URL } from "./names.ts";

// `E2E_PORT`, or a free port of this machine, so two checkouts can run their tests at once.
let port: number;
try {
  port = appPort();
} catch (error) {
  console.error(error instanceof Error ? error.message : error);
  process.exit(1);
}
const args = process.argv.slice(2);
const guard = new URL("preload.ts", import.meta.url).href;
// The warning says that what is allowed below weakens the permission model: the guard takes it from there.
// Since Node 26 the permission model also controls the network, and each process here listens or connects.
// --allow-net is all-or-nothing: Node can't limit it to a host or port. So blockNetwork(ports), which
// preload.ts installs, stays the only network filter, as on Node 24, whose permission model left the
// network alone.
const permissions = [
  "--permission",
  "--allow-fs-read=*",
  "--allow-fs-write=*",
  "--allow-net",
  "--disable-warning=SecurityWarning",
];
const children: ChildProcess[] = [];

// An interrupted run leaves no server or runner behind.
for (const signal of ["SIGINT", "SIGTERM", "SIGHUP"] as const) {
  process.once(signal, () => {
    for (const child of children) child.kill();
    process.exit(130);
  });
}

function start(command: string[], env: NodeJS.ProcessEnv, ipc = false): ChildProcess {
  const stdio: StdioOptions = ipc ? ["inherit", "inherit", "inherit", "ipc"] : "inherit";
  const child = spawn(process.execPath, command, { stdio, env: { ...process.env, ...env } });
  children.push(child);
  return child;
}

const exited = (child: ChildProcess) =>
  new Promise<number>((resolve) => child.once("exit", (code, signal) => { resolve(code ?? (signal === null ? 0 : 1)); }));

/** Whether something accepts a connection on the port at this address. One that doesn't answer counts as busy. */
const answers = (host: string) =>
  new Promise<boolean>((resolve) => {
    const socket = connect({ host, port });
    const done = (busy: boolean) => {
      socket.destroy();
      resolve(busy);
    };
    socket.setTimeout(2_000, () => { done(true); });
    socket.once("connect", () => { done(true); });
    // Refused, or no such address on this machine (::1 without IPv6).
    socket.once("error", () => { done(false); });
  });

/**
 * A server already on the port, such as one left by a killed run or another checkout's, would get the tests:
 * the browser reaches 127.0.0.1, and Node may reach localhost on ::1 first.
 */
async function ensureFree(): Promise<void> {
  const busy = await Promise.all(["127.0.0.1", "::1"].map(answers));
  if (busy.includes(true)) {
    throw new Error(
      `Port ${String(port)} is already in use: stop what listens on it (perhaps a server an earlier run left), ` +
        "or set E2E_PORT to a free port.",
    );
  }
}

/** Waits for the server started here to say it serves the app, not for whatever answers on the port. */
function untilServed(server: ChildProcess): Promise<void> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      reject(new Error(`the app was not served on port ${String(port)} within 2 minutes`));
    }, 120_000);
    server.once("message", (message) => {
      clearTimeout(timer);
      if (message === "served") resolve();
      else reject(new Error(`the app server sent ${JSON.stringify(message)}`));
    });
    server.once("exit", () => {
      clearTimeout(timer);
      reject(new Error(`the app server stopped before it served the app on port ${String(port)}`));
    });
  });
}

/** Starts the Playwright runner under the guard, allowed to reach only these ports. */
function runner(extra: string[], ports: number[], env: NodeJS.ProcessEnv = {}): ChildProcess {
  const cli = createRequire(import.meta.url).resolve("@playwright/test/cli");
  return start([cli, "test", ...args, ...extra], {
    NODE_OPTIONS: [...permissions, "--allow-child-process", `--import=${guard}`].join(" "),
    [ALLOWED_PORTS]: ports.join(","),
    [LIVE_URL]: loadEnv("production", process.cwd(), "VITE_")["VITE_SUPABASE_URL"] ?? "",
    E2E_PORT: String(port),
    ...env,
  });
}

let code = 1;
try {
  if (args.includes("--list")) {
    // Listing loads the test files, so it runs under the guard, but it runs no test: no app, no browser.
    code = await exited(runner([], []));
  } else {
    code = await runTests();
  }
} catch (error) {
  console.error(error);
} finally {
  for (const child of children) child.kill();
}
process.exit(code);

async function runTests(): Promise<number> {
  await ensureFree();
  // Vite's bundler is a native addon, which the permission model refuses unless it is allowed. Vite also
  // starts a program on Windows, and goes on without it: the guard refuses it as if it were not there.
  const server = start(
    [...permissions, "--allow-addons", "--allow-child-process", `--import=${guard}`, "e2e/serve.ts", String(port), buildKey(process.cwd())],
    {
      NODE_OPTIONS: "",
      [ALLOWED_PORTS]: "",
    },
    true,
  );
  await untilServed(server);

  const headed = args.includes("--headed") || args.includes("--debug") || args.includes("--ui");
  const browser = await chromium.launchServer({
    headless: !headed,
    args: [`--host-resolver-rules=MAP localhost:${String(port)} 127.0.0.1:${String(port)}, MAP * ~NOTFOUND`],
  });
  try {
    const endpoint = browser.wsEndpoint();
    const ui = args.includes("--ui") && !args.some((arg) => arg.startsWith("--ui-port") || arg.startsWith("--ui-host"));
    // The UI is served, not opened in a browser of Playwright's own: the runner may start no browser.
    const extra = ui ? ["--ui-host=127.0.0.1", "--ui-port=0"] : [];
    return await exited(runner(extra, [port, Number(new URL(endpoint).port)], { [BROWSER_ENDPOINT]: endpoint }));
  } finally {
    await browser.close();
  }
}
