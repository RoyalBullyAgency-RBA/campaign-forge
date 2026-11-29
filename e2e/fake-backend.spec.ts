// What the fake does not know must fail the test, and say so.
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import type { Page } from "@playwright/test";
import { FAKE_URL } from "./fake/host";
import { LIVE_URL } from "./isolation/names";
import { seedAvatar } from "./seed";
import { expect, test } from "./test";

/** A request from the page as the signed-in user. Null when it gets no answer. */
async function ask(page: Page, path: string, method = "GET", body?: unknown): Promise<unknown> {
  return page.evaluate(
    async ({ url, init }) => {
      const key = Object.keys(localStorage).find((name) => name.endsWith("-auth-token")) ?? "";
      const { access_token } = JSON.parse(localStorage.getItem(key) ?? "{}") as { access_token?: string };
      try {
        const headers = { authorization: `Bearer ${access_token ?? ""}`, prefer: "return=representation" };
        const response = await fetch(url, { ...init, headers });
        return (await response.json()) as unknown;
      } catch {
        return null;
      }
    },
    {
      url: new URL(path, FAKE_URL).href,
      init: { method, ...(body === undefined ? {} : { body: JSON.stringify(body) }) },
    },
  );
}

const UNANSWERED = "Failed to load resource: net::ERR_FAILED";
const doesNotKnow = (what: string) => `the fake backend does not know: ${what}`;

const unknown: [string, { path: string; method?: string; body?: unknown }, string][] = [
  ["another host", { path: "https://example.com/pixel" }, "request to another host: GET https://example.com/pixel"],
  ["a table", { path: "/rest/v1/invoices" }, doesNotKnow("table invoices")],
  [
    "a selected column",
    { path: "/rest/v1/avatars?select=id,shoe_size" },
    doesNotKnow("avatars has no column shoe_size"),
  ],
  ["a cast", { path: "/rest/v1/avatars?select=id::text" }, doesNotKnow("select id::text of avatars")],
  [
    "an embedded table",
    { path: "/rest/v1/avatars?select=teams(id)" },
    doesNotKnow("avatars has no relationship to teams"),
  ],
  ["a filtered column", { path: "/rest/v1/avatars?shoe_size=eq.43" }, doesNotKnow("avatars has no column shoe_size")],
  ["a filter", { path: "/rest/v1/avatars?name=fts.bella" }, doesNotKnow("filter name=fts.bella on avatars")],
  [
    "a filter in an or",
    { path: "/rest/v1/avatars?or=(name.fts.bella)" },
    doesNotKnow("filter name=fts.bella on avatars"),
  ],
  ["an ordered column", { path: "/rest/v1/avatars?order=shoe_size" }, doesNotKnow("avatars has no column shoe_size")],
  ["an order", { path: "/rest/v1/avatars?order=name.sideways" }, doesNotKnow("order=name.sideways on avatars")],
  [
    "a written column",
    { path: "/rest/v1/avatars", method: "POST", body: { shoe_size: 43 } },
    doesNotKnow("avatars has no column shoe_size"),
  ],
  ["a way to write", { path: "/rest/v1/avatars", method: "PUT" }, doesNotKnow("PUT on table avatars")],
  [
    "a database function",
    { path: "/rest/v1/rpc/drop_everything", method: "POST", body: {} },
    doesNotKnow("database function drop_everything"),
  ],
  [
    "a database function only the server calls",
    { path: "/rest/v1/rpc/pick_next_job", method: "POST", body: { worker_id: "w" } },
    doesNotKnow("database function pick_next_job"),
  ],
  [
    "an argument",
    { path: "/rest/v1/rpc/delete_user_job", method: "POST", body: { p_job: "1" } },
    doesNotKnow("database function delete_user_job: unknown argument p_job"),
  ],
  [
    "an edge function",
    { path: "/functions/v1/automation-worker", method: "POST", body: {} },
    doesNotKnow("POST edge function automation-worker"),
  ],
  ["a bucket", { path: "/storage/v1/object/attic/x.png", method: "POST", body: {} }, doesNotKnow("bucket attic")],
  [
    "a storage request",
    { path: "/storage/v1/object/list/avatar-files", method: "POST", body: {} },
    doesNotKnow("bucket list"),
  ],
  ["an auth request", { path: "/auth/v1/factors" }, doesNotKnow("GET auth/v1/factors")],
  ["a service", { path: "/graphql/v1/query" }, doesNotKnow("GET /graphql/v1/query")],
];

for (const [what, { path, method, body }, problem] of unknown) {
  test(`${what} it does not know gets no answer and is named`, async ({ app, backend, consoleErrors }) => {
    await app.goto("/avatars");
    await expect(app.getByRole("heading", { name: "Avatars", exact: true })).toBeVisible();
    consoleErrors.push(UNANSWERED);
    expect(await ask(app, path, method, body)).toBeNull();
    // Taken out, so that it does not fail this test too.
    expect(backend.problems.splice(0)).toEqual([problem]);
  });
}

test("a request it does not know fails the test", async ({ app }) => {
  test.fail();
  await app.goto("/avatars");
  expect(await ask(app, "/rest/v1/invoices")).toBeNull();
});

/** Throws in the page once the test has moved on, as an error from a callback does. */
async function throwLater(app: Page): Promise<void> {
  await app.evaluate(() => {
    setTimeout(() => {
      throw new Error("thrown in the page");
    });
  });
}

test("an error in the page fails the test", async ({ app }) => {
  test.fail();
  await app.goto("/avatars");
  await throwLater(app);
});

test("an error in the page the test expects is let through", async ({ app, pageErrors }) => {
  pageErrors.push("Error: thrown in the page");
  await app.goto("/avatars");
  await throwLater(app);
});

test("an error on the console fails the test", async ({ app }) => {
  test.fail();
  await app.goto("/avatars");
  await app.evaluate(() => {
    console.error("printed by the page");
  });
});

test("a socket to another host is closed and named", async ({ app, backend }) => {
  await app.goto("/avatars");
  await app.evaluate(
    () =>
      new Promise((done) => {
        new WebSocket("wss://example.com/live").onclose = done;
      }),
  );
  expect(backend.problems.splice(0)).toEqual(["socket the fake backend does not know: wss://example.com/live"]);
});

test("a realtime table or filter it does not know is named", async ({ app, backend }) => {
  await app.goto("/avatars");
  await app.evaluate(
    async ({ url, bindings }) => {
      const socket = new WebSocket(`${url}/realtime/v1/websocket?vsn=2.0.0`);
      await new Promise((done) => (socket.onopen = done));
      for (const [ref, binding] of bindings.entries()) {
        const payload = { config: { postgres_changes: [{ event: "*", schema: "public", ...binding }] } };
        socket.send(JSON.stringify(["1", String(ref), "realtime:test", "phx_join", payload]));
      }
    },
    {
      url: FAKE_URL.replace("http", "ws"),
      bindings: [{ table: "invoices" }, { table: "campaigns", filter: "name=like.S*" }],
    },
  );
  await expect.poll(() => backend.problems.length).toBe(2);
  expect(backend.problems.splice(0)).toEqual([
    doesNotKnow('realtime binding {"event":"*","schema":"public","table":"invoices"}'),
    doesNotKnow('realtime filter "name=like.S*" on campaigns'),
  ]);
});

test("without the fake no host is reached", async ({ app, consoleErrors }) => {
  await app.goto("/avatars");
  await expect(app.getByRole("heading", { name: "Avatars", exact: true })).toBeVisible();
  await app.context().unrouteAll({ behavior: "wait" });
  consoleErrors.push("Failed to load resource: net::ERR_NAME_NOT_RESOLVED");
  expect(await ask(app, "/rest/v1/avatars")).toBeNull();
  expect(await ask(app, "https://example.com/")).toBeNull();
});

test("without the fake no other port of this machine is reached", async ({ app, baseURL }) => {
  let connections = 0;
  const other = createServer((_, response) => response.end("reached"));
  other.on("connection", () => (connections += 1));
  await new Promise<void>((done) => other.listen(0, "localhost", done));
  try {
    const { port } = other.address() as AddressInfo;
    await app.context().unrouteAll({ behavior: "wait" });
    expect((await app.goto(new URL("/robots.txt", baseURL).href))?.status()).toBe(200);
    await expect(app.goto(`http://localhost:${String(port)}/`)).rejects.toThrow("net::ERR_NAME_NOT_RESOLVED");
    expect(connections).toBe(0);
  } finally {
    other.closeAllConnections();
    await new Promise((done) => other.close(done));
  }
});

test("the app knows only the fake host", async ({ app }) => {
  // Read by e2e/isolation/run.ts: Vite's bundler is a native addon, which the tests may not load.
  const live = new URL(process.env[LIVE_URL] ?? "").host;
  const scripts: Promise<string>[] = [];
  app.on("response", (response) => {
    if (response.request().resourceType() === "script") scripts.push(response.text());
  });
  await app.goto("/avatars");
  const sources = await Promise.all(scripts);
  expect(sources.some((source) => source.includes(FAKE_URL))).toBe(true);
  expect(sources.filter((source) => source.includes(live))).toEqual([]);
});

test("a write is read back, with the defaults and constraints of the database", async ({ app, backend, user }) => {
  await app.goto("/avatars");
  const created = await ask(app, "/rest/v1/avatars?select=id,name,pain_points,notes", "POST", {
    user_id: user.id,
    name: "Written",
  });
  const { id } = backend.db.one("avatars", { name: "Written" });
  expect(created).toEqual([{ id, name: "Written", pain_points: [], notes: null }]);
  expect(await ask(app, `/rest/v1/avatars?select=name&id=eq.${id}`)).toEqual([{ name: "Written" }]);
});

test("a row that breaks a constraint is refused as Postgres does", async ({ app, backend, consoleErrors, user }) => {
  seedAvatar(backend, user);
  await app.goto("/avatars");
  consoleErrors.push("Failed to load resource: the server responded with a status of 409 (Conflict)");
  const body = { user_id: user.id, name: "x", avatar_id: user.id, product_id: user.id };
  expect(await ask(app, "/rest/v1/campaigns", "POST", body)).toMatchObject({
    code: "23503",
    message: 'insert or update on table "campaigns" violates foreign key constraint "campaigns_avatar_id_fkey"',
  });
  expect(backend.db.rows("campaigns")).toEqual([]);
});
