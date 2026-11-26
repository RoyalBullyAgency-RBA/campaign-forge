import type { BrowserContext, Route, WebSocketRoute } from "@playwright/test";
import { existsSync } from "node:fs";
import { extname, join } from "node:path";
import { FakeAuth } from "./auth";
import { FakeDatabase } from "./database";
import { BackendError, UnknownRequest } from "./errors";
import { defaultAnswers, edgeFunction, type Answers } from "./functions";
import { builtApp, FAKE_HOST, FAKE_PUBLISHABLE_KEY } from "./host";
import { json, readObject, type FakeRequest, type FakeResponse } from "./http";
import { tableRequest } from "./postgrest";
import { FakeRealtime, type Socket } from "./realtime";
import { callFunction } from "./rpc";
import { FakeStorage } from "./storage";
import { triggers } from "./triggers";

const cors = {
  "access-control-allow-origin": "*",
  "access-control-allow-headers": "*",
  "access-control-allow-methods": "*",
  // Auth and PostgREST expose these. Edge functions expose nothing.
  "access-control-expose-headers": "content-range, x-supabase-api-version",
};

/** The app's only request to another host besides its backend. Answered here, with no fonts in it. */
const FONTS =
  "https://fonts.googleapis.com/css2?family=Inter:wght@300;400;500;600;700;800&family=JetBrains+Mono:wght@400;500&display=swap";

interface FunctionCall {
  name: string;
  body: Record<string, unknown>;
}

/** Everything one test's app talks to. Whatever it does not know, it records as a problem. */
export class FakeBackend {
  readonly db = new FakeDatabase(triggers);
  readonly auth = new FakeAuth(this.db);
  readonly storage = new FakeStorage();
  readonly realtime = new FakeRealtime(this.db);
  readonly answers: Answers = defaultAnswers();
  readonly problems: string[] = [];
  /** What the test expects the page to print and throw. */
  readonly consoleErrors: string[] = [];
  readonly pageErrors: string[] = [];
  /** The edge functions the app called, in order. */
  readonly functionCalls: FunctionCall[] = [];
  readonly #failures = new Map<string, FakeResponse>();
  readonly #pages = new Set<string>();
  readonly #app: URL;
  #lastRequest = 0;

  constructor(app: URL) {
    this.#app = app;
  }

  /** Makes one edge function, or the requests to one table (`GET campaigns`), fail as the real backend would. */
  fail(what: string, status: number, message: string): void {
    this.#failures.set(what, json({ error: message, message }, status));
  }

  /** Lets the app leave for a page on another host, which stays blank. */
  allowPage(url: string): void {
    this.#pages.add(url);
  }

  callsTo(name: string): Record<string, unknown>[] {
    return this.functionCalls.filter((call) => call.name === name).map(({ body }) => body);
  }

  /** Waits until the app has asked for nothing for a moment, so that nothing it asks for goes unseen. */
  async settle(): Promise<void> {
    const limit = Date.now() + 3000;
    while (Date.now() - this.#lastRequest < 150 && Date.now() < limit) {
      await new Promise((done) => setTimeout(done, 50));
    }
  }

  async attach(context: BrowserContext): Promise<void> {
    await context.route(/.*/, (route) => this.#route(route));
    await context.routeWebSocket(/.*/, (socket) => {
      this.#connect(socket);
    });
  }

  async #route(route: Route): Promise<void> {
    const request = route.request();
    this.#lastRequest = Date.now();
    const url = new URL(request.url());
    if (url.origin === this.#app.origin) {
      // Read from disk as the server would: a busy machine sometimes refuses a connection to it.
      const directory = builtApp(this.#app.port);
      const file = join(directory, decodeURIComponent(url.pathname));
      const isPage = extname(file) === "" || !existsSync(file);
      await route.fulfill({ path: isPage ? join(directory, "index.html") : file });
      return;
    }
    if (request.isNavigationRequest() && this.#pages.has(url.href)) {
      await route.fulfill({ status: 200, contentType: "text/html", body: "" });
      return;
    }
    if (url.href === FONTS) {
      await route.fulfill({ status: 200, contentType: "text/css", body: "" });
      return;
    }
    if (url.host !== FAKE_HOST) {
      this.#problem(`request to another host: ${request.method()} ${url.href}`);
      await route.abort();
      return;
    }
    const answer = this.#answer({
      method: request.method(),
      url,
      headers: await request.allHeaders(),
      body: request.postDataBuffer(),
    });
    if (answer === undefined) await route.abort();
    else await route.fulfill(toFulfil(answer));
  }

  /** Undefined when the request is a problem. */
  #answer(request: FakeRequest): FakeResponse | undefined {
    const [, service = "", path = ""] = /^\/(\w+)\/v1\/(.+)$/.exec(decodeURIComponent(request.url.pathname)) ?? [];
    const rest = service === "rest";
    try {
      const caller = this.auth.caller(request, FAKE_PUBLISHABLE_KEY);
      this.db.actor = rest ? caller : null;
      if (service === "functions") this.functionCalls.push({ name: path, body: readObject(request) });
      const failure = this.#failures.get(service === "functions" ? path : `${request.method} ${path}`);
      if (failure !== undefined) return failure;
      switch (service) {
        case "auth":
          return this.auth.handle(path, request, caller);
        case "storage":
          return this.storage.handle(path, request, caller);
        case "functions":
          return edgeFunction(this, path, request, caller);
        case "rest": {
          const [, name] = /^rpc\/(\w+)$/.exec(path) ?? [];
          if (name !== undefined) return this.#call(name, request, caller);
          if (caller === null) throw new UnknownRequest(`${request.method} ${path}, signed out`);
          return tableRequest(this.db, path, request);
        }
        default:
          throw new UnknownRequest(`${request.method} ${request.url.pathname}`);
      }
    } catch (error) {
      if (error instanceof BackendError) return toErrorResponse(service, error);
      const what =
        error instanceof UnknownRequest ? error.message : String(error instanceof Error ? error.stack : error);
      this.#problem(`the fake backend does not know: ${what}`);
      return undefined;
    } finally {
      this.db.actor = null;
    }
  }

  #call(name: string, request: FakeRequest, caller: string | null): FakeResponse {
    if (request.method !== "POST") throw new UnknownRequest(`${request.method} rpc/${name}`);
    const result = callFunction(this.db, name, readObject(request), caller);
    return result === undefined ? { status: 204 } : json(result);
  }

  #connect(route: WebSocketRoute): void {
    const url = new URL(route.url());
    if (
      url.host !== FAKE_HOST ||
      url.pathname !== "/realtime/v1/websocket" ||
      url.searchParams.get("vsn") !== "2.0.0"
    ) {
      this.#problem(`socket the fake backend does not know: ${url.href}`);
      void route.close();
      return;
    }
    const socket: Socket = {
      send: (message) => {
        route.send(message);
      },
    };
    route.onMessage((message) => {
      try {
        this.realtime.receive(socket, message.toString());
      } catch (error) {
        this.#problem(`the fake backend does not know: ${error instanceof Error ? error.message : String(error)}`);
      }
    });
    route.onClose(() => {
      this.realtime.close(socket);
    });
  }

  #problem(problem: string): void {
    if (!this.problems.includes(problem)) this.problems.push(problem);
  }
}

function toErrorResponse(service: string, { status, code, message, details }: BackendError): FakeResponse {
  if (service === "auth") {
    const answer = json({ code, message }, status);
    return { ...answer, headers: { ...answer.headers, "x-supabase-api-version": "2024-01-01" } };
  }
  if (service === "storage") {
    return json({ statusCode: code === "Duplicate" ? "409" : "404", error: code, message }, status);
  }
  return json({ code, details, hint: null, message }, status);
}

function toFulfil({ status, headers, body = "" }: FakeResponse) {
  return { status, headers: { ...cors, ...headers }, body };
}
