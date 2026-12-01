// Runs one edge function's index.ts, unchanged, inside `deno test`.
//
// How the next function test uses it (see kick-worker/index.test.ts):
//
//   const fn = await loadFunction("my-function", { SUPABASE_URL: "https://project.example", ... });
//   const { response, requests, logs } = await fn.call(
//     new Request("https://project.example/functions/v1/my-function", { method: "POST", ... }),
//     [{ method: "GET", url: "https://project.example/auth/v1/user", respond: () => Response.json(user) }],
//   );
//
// `loadFunction` imports the function's index.ts as a fresh module and takes the
// handler it gives `Deno.serve` or std's `serve`, without opening a port. `call`
// sends one request through that handler with the env set, `fetch` answered only
// by the given routes, and `EdgeRuntime.waitUntil` collected; it waits for the
// background work and for the whole body, so a streamed answer written by work
// the function keeps running after it answers is read while `fetch` is still
// faked, then returns the response, its body read in full, with every outgoing
// request and console line in order. Each route answers in the exact shape the real service
// returns (Supabase REST, auth and storage, AI or publishing APIs), read from
// that service's client code. A request no route matches rejects inside the
// function and makes `call` throw, even when the function catches the error,
// so nothing reaches the network.

/** One faked endpoint: requests with this method to this URL, ignoring its query, get `respond`'s answer. */
export interface Route {
  method: string;
  url: string;
  respond: (request: Request) => Response | Promise<Response>;
}

export interface RecordedRequest {
  method: string;
  url: string;
  headers: Record<string, string>;
  body: string;
}

interface LogLine {
  level: "log" | "info" | "warn" | "error";
  args: unknown[];
}

interface CallResult {
  response: Response;
  requests: RecordedRequest[];
  logs: LogLine[];
}

export interface LoadedFunction {
  call(request: Request, routes?: Route[]): Promise<CallResult>;
}

/** The variables the shared clients read: each is unset for a function unless its test gives it. */
const SUPABASE_ENV = [
  "SUPABASE_URL",
  "SUPABASE_ANON_KEY",
  "SUPABASE_SERVICE_ROLE_KEY",
  "SUPABASE_PUBLISHABLE_KEY",
  "SUPABASE_PUBLISHABLE_KEYS",
  "INTERNAL_FUNCTION_SECRET",
];

type Handler = (request: Request, info: unknown) => Response | Promise<Response>;
type ErrorHandler = (error: unknown) => Response | Promise<Response>;
type Fetch = (input: string | URL | Request, init?: RequestInit) => Promise<Response>;

let loads = 0;

/** A server handler can only be checked to be a function; its answer is checked when it comes. */
function isHandler(value: unknown): value is Handler {
  return typeof value === "function";
}

function isErrorHandler(value: unknown): value is ErrorHandler {
  return typeof value === "function";
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

/** Sets each variable, deleting those given as undefined, and returns a function that puts the old values back. */
function setEnv(values: Record<string, string | undefined>): () => void {
  const apply = (name: string, value: string | undefined) => {
    if (value === undefined) Deno.env.delete(name);
    else Deno.env.set(name, value);
  };
  const before = Object.keys(values).map((name) => ({ name, value: Deno.env.get(name) }));
  for (const [name, value] of Object.entries(values)) apply(name, value);
  return () => {
    for (const { name, value } of before) apply(name, value);
  };
}

/** Replaces `target[key]` with a plain value property and returns a function that puts the original property back. */
function override(target: object, key: string, value: unknown): () => void {
  const original = Object.getOwnPropertyDescriptor(target, key);
  Object.defineProperty(target, key, { value, writable: true, configurable: true });
  return () => {
    if (original) Object.defineProperty(target, key, original);
    else Reflect.deleteProperty(target, key);
  };
}

/** Sends console output to `logs` instead of the terminal, until the returned function is called. */
function captureConsole(logs: LogLine[]): () => void {
  const levels = ["log", "info", "warn", "error"] as const;
  const restores = levels.map((level) =>
    override(console, level, (...args: unknown[]) => {
      logs.push({ level, args });
    })
  );
  return () => {
    for (const restore of restores) restore();
  };
}

/** Deno's own answer when a `Deno.serve` handler throws. */
function defaultOnError(error: unknown): Response {
  console.error(error);
  return new Response("Internal Server Error", { status: 500 });
}

const ADDR = { transport: "tcp", hostname: "0.0.0.0", port: 8000 };

/** A promise that never settles, for what a fake server never finishes or accepts. */
const never = () => new Promise<never>(() => undefined);

/**
 * Fakes `Deno.serve`, and the `Deno.listen` and `Deno.serveHttp` that std's
 * `serve` uses, so loading the module hands over its handler instead of
 * listening. Resolves with a function that runs one request through it.
 */
function captureServer(): { served: Promise<(request: Request) => Promise<Response>>; restore: () => void } {
  const { promise: served, resolve: resolveServed } = Promise.withResolvers<(request: Request) => Promise<Response>>();

  const denoServe = (...args: unknown[]) => {
    const options = args.find(isRecord);
    const handler = args.find(isHandler) ?? (isHandler(options?.["handler"]) ? options["handler"] : undefined);
    if (!handler) throw new Error("Deno.serve was called without a handler");
    const onError = isErrorHandler(options?.["onError"]) ? options["onError"] : defaultOnError;
    resolveServed(async (request) => {
      try {
        const response: unknown = await handler(request, { remoteAddr: ADDR, completed: Promise.resolve() });
        if (!(response instanceof Response)) throw new TypeError("the handler did not return a Response");
        return response;
      } catch (error) {
        return await onError(error);
      }
    });
    return {
      addr: ADDR,
      finished: never(),
      ref: () => undefined,
      unref: () => undefined,
      shutdown: () => Promise.resolve(),
    };
  };

  // std's Server accepts one connection from the fake listener and then reads
  // requests from the fake HTTP connection: each `call` is one request event.
  const waiting: ((event: unknown) => void)[] = [];
  const queued: unknown[] = [];
  const nextRequest = () =>
    new Promise<unknown>((resolve) => {
      const event = queued.shift();
      if (event) resolve(event);
      else waiting.push(resolve);
    });
  const deliver = (request: Request) =>
    new Promise<Response>((resolve) => {
      const event = {
        request,
        respondWith: async (response: Response | Promise<Response>) => { resolve(await response); },
      };
      const reader = waiting.shift();
      if (reader) reader(event);
      else queued.push(event);
    });
  const conn = { localAddr: ADDR, remoteAddr: ADDR, close: () => undefined };
  let accepted = false;
  const listener = {
    addr: ADDR,
    accept: () => {
      if (accepted) return never();
      accepted = true;
      return Promise.resolve(conn);
    },
    close: () => undefined,
  };
  const serveHttp = () => {
    resolveServed(deliver);
    return { nextRequest, close: () => undefined };
  };

  const restores = [
    override(Deno, "serve", denoServe),
    override(Deno, "listen", () => listener),
    override(Deno, "serveHttp", serveHttp),
  ];
  return {
    served,
    restore: () => {
      for (const restore of restores) restore();
    },
  };
}

/**
 * Reads the whole body, so work that writes a streamed body after the handler
 * answers runs while the call's fakes are in place, and gives it back unread.
 */
async function readWhole(response: Response): Promise<Response> {
  if (response.body === null) return response;
  const body = await response.arrayBuffer();
  return new Response(body, { status: response.status, statusText: response.statusText, headers: response.headers });
}

/** Waits for a timer tick, so work started without `await` gets to run. */
function tick(): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, 0));
}

/**
 * Loads `supabase/functions/<name>/index.ts` as a fresh module with `env` set
 * (every Supabase variable not given is unset), and returns its handler.
 */
export async function loadFunction(name: string, env: Record<string, string>): Promise<LoadedFunction> {
  const fullEnv = { ...Object.fromEntries(SUPABASE_ENV.map((key) => [key, undefined])), ...env };

  // The fetch the module and its clients see: it forwards to the routes of the
  // call in progress, so a client made while loading is faked too.
  const outsideCall: Fetch = (input) =>
    Promise.reject(new Error(`unfaked request outside a call: ${new Request(input).url}`));
  let current = outsideCall;
  const forward: Fetch = (input, init) => current(input, init);

  const restoreEnv = setEnv(fullEnv);
  const restoreFetch = override(globalThis, "fetch", forward);
  const restoreConsole = captureConsole([]);
  const server = captureServer();
  let handle: ((request: Request) => Promise<Response>) | undefined;
  void server.served.then((served) => {
    handle = served;
  });
  try {
    loads += 1;
    await import(new URL(`../../${name}/index.ts?load=${String(loads)}`, import.meta.url).href);
    await tick();
  } finally {
    server.restore();
    restoreConsole();
    restoreFetch();
    restoreEnv();
  }
  if (!handle) throw new Error(`${name}/index.ts did not start a server`);
  const serve = handle;

  return {
    async call(request, routes = []) {
      const requests: RecordedRequest[] = [];
      const unfaked: string[] = [];
      current = async (input, init) => {
        const outgoing = new Request(input, init);
        requests.push({
          method: outgoing.method,
          url: outgoing.url,
          headers: Object.fromEntries(outgoing.headers),
          body: await outgoing.clone().text(),
        });
        const url = new URL(outgoing.url);
        const route = routes.find((r) => r.method === outgoing.method && r.url === url.origin + url.pathname);
        if (!route) {
          const description = `${outgoing.method} ${outgoing.url}`;
          unfaked.push(description);
          throw new TypeError(`unfaked request ${description}`);
        }
        return await route.respond(outgoing);
      };

      const background: Promise<unknown>[] = [];
      const callLogs: LogLine[] = [];
      const restoreEnv = setEnv(fullEnv);
      const restoreFetch = override(globalThis, "fetch", forward);
      const restoreRuntime = override(globalThis, "EdgeRuntime", {
        waitUntil: (task: Promise<unknown>) => {
          background.push(task);
        },
      });
      const restoreConsole = captureConsole(callLogs);
      let response: Response;
      try {
        response = await readWhole(await serve(request));
        await tick();
        while (background.length > 0) {
          await Promise.allSettled(background.splice(0));
          await tick();
        }
      } finally {
        restoreConsole();
        restoreRuntime();
        restoreFetch();
        restoreEnv();
        current = outsideCall;
      }
      if (unfaked.length > 0) throw new Error(`the function made unfaked requests:\n${unfaked.join("\n")}`);
      return { response, requests, logs: callLogs };
    },
  };
}
