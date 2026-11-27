// Lets Node reach the local ports it is given and nothing else: no other port, no host, no name server.
import dgram from "node:dgram";
import dns from "node:dns";
import net from "node:net";

export const BLOCKED = "the fake run blocks Node from reaching";

const LOOPBACK = new Set(["localhost", "127.0.0.1", "::1", "[::1]"]);

/** Connection options that only tune the socket. The rest, such as `lookup`, `family` or `localAddress`, can redirect it. */
const TUNING = ["noDelay", "keepAlive", "keepAliveInitialDelay", "autoSelectFamily", "autoSelectFamilyAttemptTimeout"];

const isLoopback = (address: string) => /^127\./.test(address) || address === "::1";

interface Target {
  host?: unknown;
  port?: unknown;
  path?: unknown;
}

/** The callback `socket.connect(...)` was given, however it was called. */
function callbackOf(args: unknown[]): unknown {
  const [head] = args;
  const all: unknown[] = Array.isArray(head) ? head : args;
  return all.find((arg) => typeof arg === "function");
}

/** Where `socket.connect(...)` goes, however it was called. `net.connect` passes its arguments as one array. */
function targetOf(args: unknown[]): Target {
  const [head] = args;
  const first: unknown = Array.isArray(head) ? head[0] : head;
  if (typeof first === "object" && first !== null) return first;
  if (typeof first === "number" || (typeof first === "string" && /^\d+$/.test(first))) {
    return { port: first, host: typeof args[1] === "string" ? args[1] : "localhost" };
  }
  return { path: first };
}

function blocked(where: string, ports: readonly number[]): Error {
  const allowed =
    ports.length === 0 ? "nothing may be reached" : `only localhost:${ports.join(", localhost:")} may be reached`;
  return Object.assign(new Error(`${BLOCKED} ${where}: ${allowed}`), { code: "E2E_NO_NETWORK" });
}

export function blockNetwork(ports: readonly number[]): void {
  const lookup = dns.lookup.bind(dns);
  /** Looks up `localhost` with the system's resolver, never the caller's, and accepts only loopback answers. */
  const loopbackLookup = (hostname: string, options: dns.LookupOptions, callback: (...answer: unknown[]) => void) => {
    lookup(hostname, { ...options, all: true }, (error, addresses) => {
      const outside = error ? undefined : addresses.find(({ address }) => !isLoopback(address));
      if (error) callback(error);
      else if (outside !== undefined || addresses.length === 0) {
        callback(blocked(`${hostname} at ${outside?.address ?? "no address"}`, ports));
      } else if (options.all === true) callback(null, addresses);
      else callback(null, addresses[0]?.address, addresses[0]?.family);
    });
  };
  const connect = Reflect.get(net.Socket.prototype, "connect") as (this: net.Socket, ...args: unknown[]) => net.Socket;
  net.Socket.prototype.connect = function (this: net.Socket, ...args: unknown[]): net.Socket {
    const target = targetOf(args);
    const { host: given, port, path } = target;
    const host = given ?? "localhost";
    // As Node decides: a path that is set is a pipe or Unix socket.
    const pipe = typeof path === "string" && path !== "";
    if (!pipe && typeof host === "string" && LOOPBACK.has(host) && ports.includes(Number(port))) {
      // Only the port, a loopback host and the socket's tuning go on: nothing the caller gave can send it elsewhere.
      const kept = Object.fromEntries(TUNING.filter((key) => key in target).map((key) => [key, Reflect.get(target, key)]));
      const trusted = { ...kept, port: Number(port), host: host === "[::1]" ? "::1" : host, lookup: loopbackLookup };
      return connect.call(this, trusted, callbackOf(args));
    }
    // A pipe or Unix socket is refused too: a Windows pipe can name another machine.
    const error = blocked(
      pipe ? path : `${typeof host === "string" ? host : JSON.stringify(host)}:${String(port)}`,
      ports,
    );
    process.nextTick(() => this.destroy(error));
    return this;
  };

  for (const name of ["send", "connect", "addMembership", "addSourceSpecificMembership"] as const) {
    dgram.Socket.prototype[name] = function (): never {
      throw blocked("anything over UDP", ports);
    };
  }

  // Asking a name server is traffic too. Only the names of this machine are looked up.
  const lookups: [object, boolean][] = [
    [dns, false],
    [dns.Resolver.prototype, false],
    [dns.promises, true],
    [dns.promises.Resolver.prototype, true],
  ];
  for (const [target, promised] of lookups) {
    for (const name of new Set([...Object.keys(target), ...Object.getOwnPropertyNames(target)])) {
      const original: unknown = Reflect.get(target, name);
      if (!/^(lookup|resolve|reverse)/.test(name) || typeof original !== "function") continue;
      const local = name === "lookup";
      Reflect.set(target, name, function (this: unknown, ...args: unknown[]): unknown {
        if (local && typeof args[0] === "string" && LOOPBACK.has(args[0])) {
          const answer: unknown = Reflect.apply(original, this, args);
          return answer;
        }
        const error = blocked(`the name server, for ${String(args[0])}`, ports);
        if (promised) return Promise.reject(error);
        throw error;
      });
    }
  }
}
