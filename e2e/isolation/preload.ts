// Preloaded with --import into every Node process of the fake run (e2e/isolation/run.ts): the Playwright
// runner, its workers (so the `request` fixture, fixtures and hooks), its test loader, and the app server.
// Each may reach only the ports in E2E_ALLOWED_PORTS on this machine, and may start only Node with this guard.
import { blockNetwork } from "./network.ts";
import { ALLOWED_PORTS, INSTALLED } from "./names.ts";
import { guardProcesses } from "./processes.ts";

if (Reflect.get(globalThis, INSTALLED) !== true) {
  Reflect.set(globalThis, INSTALLED, true);
  const ports = (process.env[ALLOWED_PORTS] ?? "")
    .split(",")
    .filter((port) => /^\d+$/.test(port))
    .map(Number);
  blockNetwork(ports);
  guardProcesses(import.meta.url);
  // The runner may start its workers. What it starts may start nothing.
  const options = process.env["NODE_OPTIONS"] ?? "";
  process.env["NODE_OPTIONS"] = options.replace(/(^|\s)--allow-child-process(?=\s|$)/g, "").trim();
}
