// Lets Node in the fake run reach the local app and nothing else: not the live project, not any host.
// playwright.config.ts installs it in the runner and preloads it, through NODE_OPTIONS, into every
// process the run starts: the workers (and so the `request` fixture and setup code) and the app server.
import dgram from "node:dgram";
import dns from "node:dns";
import net from "node:net";

/** Says which port the app is on, for the processes that preload this file. */
export const APP_PORT_VARIABLE = "E2E_APP_PORT";
export const BLOCKED = "the fake run blocks Node from reaching";

const LOOPBACK = new Set(["localhost", "127.0.0.1", "::1", "[::1]"]);
const installed = Symbol.for("campaign-forge.e2e.no-network");

interface Target {
  host?: unknown;
  port?: unknown;
  path?: unknown;
}

/** Where `socket.connect(...)` goes, however it was called. `net.connect` passes its arguments as one array. */
function targetOf(args: unknown[]): Target {
  const first: unknown = Array.isArray(args[0]) ? (args[0] as unknown[])[0] : args[0];
  if (typeof first === "object" && first !== null) return first as Target;
  if (typeof first === "number" || (typeof first === "string" && /^\d+$/.test(first))) {
    return { port: first, host: typeof args[1] === "string" ? args[1] : "localhost" };
  }
  return { path: first };
}

function blockedError(where: string, port: number): Error {
  return Object.assign(new Error(`${BLOCKED} ${where}: only the app at localhost:${String(port)} may be reached`), {
    code: "E2E_NO_NETWORK",
  });
}

export function blockNetwork(appPort: number): void {
  const scope = globalThis as Record<symbol, unknown>;
  if (scope[installed] === true) return;
  scope[installed] = true;

  const connect = net.Socket.prototype.connect as (this: net.Socket, ...args: unknown[]) => net.Socket;
  net.Socket.prototype.connect = function (this: net.Socket, ...args: unknown[]): net.Socket {
    const { host = "localhost", port, path } = targetOf(args);
    // A named pipe or Unix socket stays on this machine.
    if (typeof path === "string") return connect.apply(this, args);
    if (typeof host === "string" && LOOPBACK.has(host) && Number(port) === appPort) return connect.apply(this, args);
    const error = blockedError(`${String(host)}:${String(port)}`, appPort);
    process.nextTick(() => this.destroy(error));
    return this;
  } as typeof net.Socket.prototype.connect;

  for (const name of ["send", "connect"] as const) {
    dgram.Socket.prototype[name] = function (): never {
      throw blockedError("anything over UDP", appPort);
    };
  }

  // Asking a name server is traffic too. `net` does not ask for the app: it is on localhost.
  const lookups: [Record<string, unknown>, boolean][] = [
    [dns as unknown as Record<string, unknown>, false],
    [dns.Resolver.prototype as unknown as Record<string, unknown>, false],
    [dns.promises as unknown as Record<string, unknown>, true],
    [dns.promises.Resolver.prototype as unknown as Record<string, unknown>, true],
  ];
  for (const [target, promised] of lookups) {
    for (const name of new Set([...Object.keys(target), ...Object.getOwnPropertyNames(target)])) {
      if (!/^(lookup|resolve)/.test(name) || typeof target[name] !== "function") continue;
      const original = target[name] as (...args: unknown[]) => unknown;
      target[name] = function (this: unknown, ...args: unknown[]): unknown {
        if (typeof args[0] === "string" && LOOPBACK.has(args[0])) return original.apply(this, args);
        const error = blockedError(`the name server, for ${String(args[0])}`, appPort);
        if (promised) return Promise.reject(error);
        throw error;
      };
    }
  }
}

const preloaded = process.env[APP_PORT_VARIABLE];
if (preloaded !== undefined) blockNetwork(Number(preloaded));
