// Runs the fake browser tests, so that what runs in Node can reach the app and nothing else.
// `pnpm test:e2e [playwright test arguments]`, and `pnpm test:e2e:ui`.
//
// The test code runs in Playwright's processes, all under Node's permission model with
// e2e/isolation/preload.ts loaded first: no process they start can be anything but Node, under the same
// guard. What has to start other programs runs here, outside them: the app server, and the browser, which
// the workers reach through a browser server and which finds no host but the app.
import { spawn, type ChildProcess } from "node:child_process";
import { createRequire } from "node:module";
import { chromium } from "@playwright/test";
import { loadEnv } from "vite";
import { ALLOWED_PORTS, BROWSER_ENDPOINT, LIVE_URL } from "./names.ts";

const port = Number(process.env.E2E_PORT ?? 8390);
const args = process.argv.slice(2);
const guard = new URL("preload.ts", import.meta.url).href;
// The warning says that what is allowed below weakens the permission model: the guard takes it from there.
const fs = ["--permission", "--allow-fs-read=*", "--allow-fs-write=*", "--disable-warning=SecurityWarning"];
const children: ChildProcess[] = [];

// An interrupted run leaves no server or runner behind.
for (const signal of ["SIGINT", "SIGTERM", "SIGHUP"] as const) {
  process.once(signal, () => {
    for (const child of children) child.kill();
    process.exit(130);
  });
}

function start(command: string[], env: NodeJS.ProcessEnv): ChildProcess {
  const child = spawn(process.execPath, command, { stdio: "inherit", env: { ...process.env, ...env } });
  children.push(child);
  return child;
}

const exited = (child: ChildProcess) =>
  new Promise<number>((resolve) => child.once("exit", (code, signal) => resolve(code ?? (signal === null ? 0 : 1))));

async function untilServed(server: ChildProcess): Promise<void> {
  const deadline = Date.now() + 120_000;
  const state = { stopped: false };
  void exited(server).then(() => (state.stopped = true));
  while (Date.now() < deadline) {
    if (state.stopped) throw new Error("the app server stopped before it served the app");
    try {
      if ((await fetch(`http://127.0.0.1:${String(port)}`)).ok) return;
    } catch {
      // Not yet listening.
    }
    await new Promise((resolve) => setTimeout(resolve, 250));
  }
  throw new Error(`the app was not served on port ${String(port)} within 2 minutes`);
}

let code = 1;
try {
  // Vite's bundler is a native addon, which the permission model refuses unless it is allowed. Vite also
  // starts a program on Windows, and goes on without it: the guard refuses it as if it were not there.
  const server = start(
    [...fs, "--allow-addons", "--allow-child-process", `--import=${guard}`, "e2e/serve.ts", String(port)],
    {
      NODE_OPTIONS: "",
      [ALLOWED_PORTS]: "",
    },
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
    const cli = createRequire(import.meta.url).resolve("@playwright/test/cli");
    const runner = start([cli, "test", ...args, ...extra], {
      NODE_OPTIONS: [...fs, "--allow-child-process", `--import=${guard}`].join(" "),
      [ALLOWED_PORTS]: [port, new URL(endpoint).port].join(","),
      [BROWSER_ENDPOINT]: endpoint,
      [LIVE_URL]: loadEnv("production", process.cwd(), "VITE_").VITE_SUPABASE_URL ?? "",
      E2E_PORT: String(port),
    });
    code = await exited(runner);
  } finally {
    await browser.close();
  }
} catch (error) {
  console.error(error);
} finally {
  for (const child of children) child.kill();
}
process.exit(code);
