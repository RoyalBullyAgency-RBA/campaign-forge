// The only way a browser test reaches the app. Every spec imports `test` and `expect` from here.
//
// The Supabase project is answered in this file, and only for the requests listed below. Anything
// else that leaves the dev server's own address is refused, recorded, and fails the test when it
// ends, so a live call can't slip through. Nothing here talks to a network.
import { existsSync, readFileSync, readdirSync } from "node:fs";
import { test as base, expect, type BrowserContext, type Request, type Route } from "@playwright/test";
import { loadEnv } from "vite";

const env = loadEnv("development", process.cwd(), "VITE_");
const SUPABASE = new URL(env.VITE_SUPABASE_URL);
// supabase-js names its stored session after the first part of the project's host.
const SESSION_KEY = `sb-${SUPABASE.hostname.split(".")[0]}-auth-token`;
const FONTS = /^https:\/\/fonts\.googleapis\.com\/css2\?/;

/** The made-up staff member every signed-in test is. */
export const STAFF = {
  id: "00000000-0000-4000-8000-000000000001",
  email: "casey.sample@example.com",
  password: "made-up-password",
  name: "Casey Sample",
};

type Answer = (route: Route) => Promise<void> | void;

export type FakeBackend = {
  /** Requests nobody expected, as "METHOD address". Any left when a test ends fail it. */
  unexpected: string[];
  /** Everything the pages tried to send, to any address, to prove what was never sent. */
  sent: { method: string; url: string; body: string; headers: string }[];
  /** Answers one more Supabase request in this test, written "POST /functions/v1/name". */
  allow: (request: string, answer: Answer) => void;
  /** Answers what the old app's dashboard asks for. Any test that opens /dashboard needs it. */
  allowOldDashboard: () => void;
};

const USER = {
  id: STAFF.id,
  aud: "authenticated",
  role: "authenticated",
  email: STAFF.email,
  user_metadata: { full_name: STAFF.name },
  app_metadata: {},
  created_at: "2026-01-01T00:00:00Z",
};

const PROFILE = {
  id: STAFF.id,
  email: STAFF.email,
  full_name: STAFF.name,
  role: "user",
  avatar_url: null,
  notification_preferences: {},
  active_team_id: null,
};

const session = () => ({
  access_token: "made-up-access-token",
  token_type: "bearer",
  expires_in: 36_000,
  expires_at: Math.floor(Date.now() / 1000) + 36_000,
  refresh_token: "made-up-refresh-token",
  user: USER,
});

const json =
  (body: unknown): Answer =>
  (route) =>
    route.fulfill({ json: body });

const noRows: Answer = (route) =>
  route.fulfill({
    headers: { "content-range": "*/0", "access-control-expose-headers": "content-range" },
  });

function bodyOf(route: Route): Record<string, unknown> {
  try {
    return (route.request().postDataJSON() ?? {}) as Record<string, unknown>;
  } catch {
    return {};
  }
}

// Signed-in pages: who is signed in, and signing out. /v2 makes no other Supabase request.
function answerSignedIn(answers: Map<string, Answer>, refuse: Answer) {
  answers.set("GET /rest/v1/profiles", (route) => {
    const { searchParams } = new URL(route.request().url());
    const asked = [...searchParams.keys()].sort().join();
    return asked === "id,select" && searchParams.get("id") === `eq.${STAFF.id}`
      ? route.fulfill({ json: PROFILE })
      : refuse(route);
  });
  answers.set("POST /auth/v1/logout", (route) => route.fulfill({ status: 204 }));
}

/** A page, or one of the app's own files: the app asks its own address for nothing else. */
function isAppFile(request: Request, path: string): boolean {
  if (request.method() !== "GET") return false;
  if (["fetch", "xhr", "ping", "eventsource"].includes(request.resourceType())) return false;
  if (request.resourceType() === "document") return true;
  return /^\/(src|node_modules|@[^/]+)\//.test(path) || /^\/@/.test(path) || existsSync(`public${path}`);
}

const installed = new WeakMap<BrowserContext, FakeBackend>();

async function install(context: BrowserContext, baseURL: string, signedIn: boolean) {
  const app = new URL(baseURL);
  let realtime = false;
  const answers = new Map<string, Answer>();

  const backend: FakeBackend = {
    unexpected: [],
    sent: [],
    allow: (request, answer) => void answers.set(request, answer),
    allowOldDashboard: () => {
      realtime = true;
      for (const table of ["avatars", "products", "campaigns", "automation_jobs", "notifications"]) {
        answers.set(`HEAD /rest/v1/${table}`, noRows);
      }
      for (const table of ["campaigns", "automation_jobs", "notifications", "teams", "team_members"]) {
        answers.set(`GET /rest/v1/${table}`, json([]));
      }
    },
  };

  const refuse = (route: Route, request: string) => {
    backend.unexpected.push(request);
    return route.abort("blockedbyclient");
  };
  const signIn = () =>
    answerSignedIn(answers, (route) => {
      const url = new URL(route.request().url());
      return refuse(route, `${route.request().method()} ${url.pathname}${url.search}`);
    });

  // Sign-in and every protected page ask whether the app is in maintenance.
  answers.set("POST /rest/v1/rpc/get_public_app_setting", (route) =>
    bodyOf(route).p_key === "maintenance_mode"
      ? route.fulfill({ json: null })
      : refuse(route, `get_public_app_setting ${route.request().postData()}`),
  );
  answers.set("POST /auth/v1/token", (route) => {
    const { email, password } = bodyOf(route);
    const grant = new URL(route.request().url()).searchParams.get("grant_type");
    if (grant !== "password") return refuse(route, `POST /auth/v1/token ${grant}`);
    if (email !== STAFF.email || password !== STAFF.password) {
      return route.fulfill({
        status: 400,
        json: { code: "invalid_credentials", message: "Invalid login credentials" },
      });
    }
    signIn();
    return route.fulfill({ json: session() });
  });
  if (signedIn) signIn();

  context.on("request", (request) => {
    backend.sent.push({
      method: request.method(),
      url: request.url(),
      body: request.postData() ?? "",
      headers: JSON.stringify(request.headers()),
    });
    const url = new URL(request.url());
    if (url.host === app.host && !isAppFile(request, url.pathname)) {
      backend.unexpected.push(`${request.method()} ${request.url()}`);
    }
  });

  await context.route(
    (url) => url.host !== app.host,
    (route) => {
      const request = route.request();
      const url = new URL(request.url());
      const name = `${request.method()} ${url.pathname}`;
      if (url.host === SUPABASE.host) {
        const answer = answers.get(name);
        return answer ? answer(route) : refuse(route, name + url.search);
      }
      // src/index.css imports this stylesheet; system fonts stand in for it.
      if (FONTS.test(url.href)) return route.fulfill({ contentType: "text/css", body: "" });
      return refuse(route, `${request.method()} ${url.href}`);
    },
  );

  // The dev server's own socket, for reloading, is the only one let through.
  await context.routeWebSocket(
    (url) => url.host !== app.host || url.pathname !== "/" || !url.searchParams.has("token"),
    (socket) => {
      const url = new URL(socket.url());
      if (!realtime || url.host !== SUPABASE.host || url.pathname !== "/realtime/v1/websocket") {
        backend.unexpected.push(`WEBSOCKET ${url.origin}${url.pathname}`);
        void socket.close();
        return;
      }
      socket.onMessage((text) => {
        const message: unknown = JSON.parse(String(text));
        const { topic, event } = Array.isArray(message)
          ? { topic: String(message[2]), event: String(message[3]) }
          : (message as { topic: string; event: string });
        const known =
          topic === "phoenix"
            ? event === "heartbeat"
            : topic.startsWith("realtime:") && ["phx_join", "phx_leave", "access_token"].includes(event);
        if (!known) {
          backend.unexpected.push(`WEBSOCKET ${event} ${topic}`);
          void socket.close();
          return;
        }
        const payload = { status: "ok", response: {} };
        if (Array.isArray(message)) {
          const [join, ref, topic] = message as unknown[];
          socket.send(JSON.stringify([join, ref, topic, "phx_reply", payload]));
        } else {
          socket.send(JSON.stringify({ ...(message as object), event: "phx_reply", payload }));
        }
      });
    },
  );

  return backend;
}

const refuseEscape = () => {
  throw new Error("Use the test's own page or context: only they have the fake backend.");
};

/** Makes these functions refuse. Gives back what undoes it. */
function block<T extends object>(target: T, ...names: (keyof T)[]): () => void {
  const before = names.map((name) => [name, target[name]] as const);
  for (const name of names) target[name] = refuseEscape as never;
  return () => {
    for (const [name, value] of before) target[name] = value;
  };
}

type Fixtures = {
  /** `test.use({ signedIn: true })` starts the browser signed in as STAFF. */
  signedIn: boolean;
  backend: FakeBackend;
  /** The Supabase project's address, https://… */
  project: string;
  strictness: void;
};

export const test = base.extend<Fixtures>({
  signedIn: [false, { option: true }],
  // A service worker's requests would go around the fake.
  serviceWorkers: "block",
  storageState: async ({ signedIn, baseURL }, provide) => {
    const localStorage = [{ name: SESSION_KEY, value: JSON.stringify(session()) }];
    await provide({
      cookies: [],
      origins: signedIn ? [{ origin: new URL(baseURL!).origin, localStorage }] : [],
    });
  },
  // Installed with the context, so no page can exist without it.
  context: async ({ context, baseURL, signedIn }, provide) => {
    installed.set(context, await install(context, baseURL!, signedIn));
    // These go straight from Node to the network, past every route.
    context.request.fetch = refuseEscape;
    await provide(context);
  },
  backend: async ({ context }, provide) => provide(installed.get(context)!),
  project: async ({ baseURL: _ }, provide) => provide(SUPABASE.origin),
  request: async ({ baseURL: _ }, provide) => provide(new Proxy({}, { get: refuseEscape }) as never),
  strictness: [
    async ({ backend, browser, context, playwright }, provide) => {
      const undo = [
        block(browser, "newContext", "newPage"),
        // Another browser, or Node itself: neither the fake nor this browser's lock sees those.
        ...[playwright.chromium, playwright.firefox, playwright.webkit].map((type) =>
          block(type, "launch", "launchPersistentContext", "launchServer", "connect", "connectOverCDP"),
        ),
        block(playwright.request, "newContext"),
        block(globalThis, "fetch"),
      ];
      await provide();
      for (const each of undo) each();
      // A page's last requests may still be on their way to the fake.
      await Promise.all(context.pages().map((page) => page.waitForTimeout(50).catch(() => {})));
      expect(backend.unexpected, "requests the fake backend didn't expect").toEqual([]);
    },
    { auto: true },
  ],
});

export { expect };

/** Test files that could go around the fake: their own `test`, or a network library. */
export function specsWithoutTheFake(): string[] {
  return readdirSync("e2e").filter(
    (file) =>
      file.endsWith(".ts") &&
      file !== "fake-backend.ts" &&
      /import\s+(?!type\b)([^;]*from\s+)?["'](@?playwright[^"']*|undici|(node:)?(https?|http2|net|tls))["']|\b(import|require)\(/.test(
        readFileSync(`e2e/${file}`, "utf8"),
      ),
  );
}
