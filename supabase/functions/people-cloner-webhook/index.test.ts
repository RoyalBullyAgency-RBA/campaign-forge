// Pins what people-cloner-webhook does today: a preflight gets the shared
// CORS headers and anything but POST is 405. Without
// PEOPLE_CLONER_WEBHOOK_SECRET the receiver is off (503). A delivery must carry
// a `v1=` HMAC-SHA256 signature of `v1:<timestamp>:<raw body>`, an event id of
// at most 200 characters and a timestamp within five minutes; each refusal is
// answered with its code and logged with only that code. A signed body that
// isn't JSON is 400. Types other than person.access_revoked and
// connection.revoked, and events whose person or token prefix matches no
// connection, are acknowledged as ignored. Otherwise the revocation is
// recorded through people_profile_record_revocations, keyed by the event id so
// a retry is deduplicated, the revocation cleanup runs and the answer is
// { ok: true }; a failed record is 500. The deliveries are signed with a
// made-up secret set in the test env; the database is faked at fetch, behind
// the real Supabase client.

import { assertEquals } from "https://deno.land/std@0.224.0/assert/mod.ts";
import { signPayload } from "../_shared/peopleClonerWebhookAuth.ts";
import { loadFunction, type RecordedRequest, type Route } from "../_shared/testing/functionHarness.ts";
import { corsHeaders } from "../_shared/utils.ts";

const URL_BASE = "https://project.example";
const REST = `${URL_BASE}/rest/v1`;
const SECRET = "made-up-people-cloner-webhook-secret";
const ENV = {
  SUPABASE_URL: URL_BASE,
  SUPABASE_ANON_KEY: "anon-key",
  SUPABASE_SERVICE_ROLE_KEY: "service-role-key",
  PEOPLE_CLONER_WEBHOOK_SECRET: SECRET,
};
const PERSON_ID = "a3b4c5d6-e7f8-4a9b-8c0d-e1f2a3b4c5d6";
const CONNECTION_ID = "b4c5d6e7-f8a9-4b0c-9d1e-f2a3b4c5d6e7";
const EVENT_ID = "evt_0001";

const fn = await loadFunction("people-cloner-webhook", ENV);

type Row = Record<string, unknown>;

function isRecord(value: unknown): value is Row {
  return typeof value === "object" && value !== null;
}

interface Delivery {
  body?: string;
  timestamp?: number | string;
  eventId?: string | null;
  /** The signature header as sent; signed with SECRET by default. */
  signature?: string | null;
  secret?: string;
}

async function delivery(options: Delivery = {}): Promise<Request> {
  const body = options.body ?? JSON.stringify({ type: "person.access_revoked", external_person_id: PERSON_ID });
  const timestamp = options.timestamp ?? Math.floor(Date.now() / 1000);
  const headers = new Headers({ "Content-Type": "application/json", "X-PeopleCloner-Timestamp": String(timestamp) });
  const eventId = options.eventId === undefined ? EVENT_ID : options.eventId;
  if (eventId !== null) headers.set("X-PeopleCloner-Event-Id", eventId);
  const signature = options.signature === undefined
    ? `v1=${await signPayload(options.secret ?? SECRET, Number(timestamp), body)}`
    : options.signature;
  if (signature !== null) headers.set("X-PeopleCloner-Signature", signature);
  return new Request(`${URL_BASE}/functions/v1/people-cloner-webhook`, { method: "POST", headers, body });
}

interface World {
  person?: Route["respond"];
  prefix?: Route["respond"];
  record?: Route["respond"];
}

function routes(world: World = {}): Route[] {
  const rest = (method: string, path: string, respond: Route["respond"]): Route => ({ method, url: `${REST}/${path}`, respond });
  return [
    rest("GET", "people_profiles", world.person ?? (() => Response.json([{ connection_id: CONNECTION_ID }]))),
    rest("GET", "people_profile_connections", world.prefix ?? (() => Response.json([{ id: CONNECTION_ID }]))),
    rest("POST", "rpc/people_profile_record_revocations", world.record ?? (() => Response.json(1))),
    rest("GET", "people_profile_revocation_events", () => Response.json([])),
  ];
}

function summary(requests: RecordedRequest[]) {
  return requests.map((r) => `${r.method} ${decodeURIComponent(r.url)}`);
}

function logged(logs: Array<{ level: string; args: unknown[] }>) {
  return logs.map((line) => [line.level, ...line.args]);
}

function bodyOf(request: RecordedRequest | undefined): Row {
  const body: unknown = JSON.parse(request?.body ?? "null");
  if (!isRecord(body)) throw new Error(`not a JSON object: ${String(request?.body)}`);
  return body;
}

const BY_PERSON = `GET ${REST}/people_profiles?select=connection_id&external_person_id=eq.${PERSON_ID}`;
const BY_PREFIX = `GET ${REST}/people_profile_connections?select=id&token_prefix=eq.pc_live_abc`;
const RECORD = `POST ${REST}/rpc/people_profile_record_revocations`;
const CLEANUP = `GET ${REST}/people_profile_revocation_events?select=id,state,retention_allowed,attempts&state=neq.completed&order=detected_at.asc&limit=25`;
const NO_CLEANUP = { eventsProcessed: 0, eventsCompleted: 0, objectsDeleted: 0, objectsPending: 0, errors: 0 };
const JSON_HEADERS = {
  "access-control-allow-origin": corsHeaders["Access-Control-Allow-Origin"],
  "access-control-allow-headers": corsHeaders["Access-Control-Allow-Headers"],
  "content-type": "application/json",
};

Deno.test("people-cloner-webhook: a preflight gets the shared CORS headers and calls nothing", async () => {
  const { response, requests } = await fn.call(new Request(`${URL_BASE}/functions/v1/people-cloner-webhook`, { method: "OPTIONS" }));
  assertEquals(response.status, 200);
  assertEquals(await response.text(), "");
  assertEquals(response.headers.get("Access-Control-Allow-Origin"), corsHeaders["Access-Control-Allow-Origin"]);
  assertEquals(response.headers.get("Access-Control-Allow-Headers"), corsHeaders["Access-Control-Allow-Headers"]);
  assertEquals(requests, []);
});

Deno.test("people-cloner-webhook: anything but POST is 405 and calls nothing", async () => {
  const { response, requests } = await fn.call(new Request(`${URL_BASE}/functions/v1/people-cloner-webhook`), routes());
  assertEquals(response.status, 405);
  assertEquals(Object.fromEntries(response.headers), JSON_HEADERS);
  assertEquals(await response.json(), { error: "Method not allowed" });
  assertEquals(requests, []);
});

Deno.test("people-cloner-webhook: without a secret the receiver is off, even for a signed delivery", async () => {
  for (const secret of [undefined, ""]) {
    const env = secret === undefined
      ? Object.fromEntries(Object.entries(ENV).filter(([name]) => name !== "PEOPLE_CLONER_WEBHOOK_SECRET"))
      : { ...ENV, PEOPLE_CLONER_WEBHOOK_SECRET: secret };
    const off = await loadFunction("people-cloner-webhook", env);
    const { response, requests, logs } = await off.call(await delivery(), routes());
    assertEquals(response.status, 503);
    assertEquals(await response.json(), { error: "webhook_not_enabled" });
    assertEquals(requests, []);
    assertEquals(logged(logs), [["log", "[people-cloner-webhook] rejected", JSON.stringify({ code: "webhook_not_enabled" })]]);
  }
});

Deno.test("people-cloner-webhook: a delivery that doesn't verify is refused with its code, logged with only that code", async () => {
  const now = Math.floor(Date.now() / 1000);
  const cases: Array<[Delivery, number, string]> = [
    [{ signature: null }, 401, "bad_signature_format"],
    [{ signature: "sha256=abc" }, 401, "bad_signature_format"],
    [{ eventId: null }, 400, "missing_event_id"],
    [{ eventId: "   " }, 400, "missing_event_id"],
    [{ eventId: "e".repeat(201) }, 400, "missing_event_id"],
    [{ timestamp: "yesterday", signature: "v1=00" }, 400, "bad_timestamp"],
    [{ timestamp: now - 302 }, 401, "timestamp_out_of_tolerance"],
    [{ timestamp: now + 305 }, 401, "timestamp_out_of_tolerance"],
    [{ secret: "another-secret" }, 401, "signature_mismatch"],
    [{ signature: "v1=" }, 401, "signature_mismatch"],
  ];
  for (const [options, status, code] of cases) {
    const { response, requests, logs } = await fn.call(await delivery(options), routes());
    assertEquals(response.status, status, code);
    assertEquals(Object.fromEntries(response.headers), JSON_HEADERS);
    assertEquals(await response.json(), { error: code });
    assertEquals(requests, []);
    assertEquals(logged(logs), [["log", "[people-cloner-webhook] rejected", JSON.stringify({ code })]]);
  }
});

Deno.test("people-cloner-webhook: a signature over a different body is refused", async () => {
  const timestamp = Math.floor(Date.now() / 1000);
  const signature = `v1=${await signPayload(SECRET, timestamp, JSON.stringify({ type: "connection.revoked" }))}`;
  const { response, requests } = await fn.call(await delivery({ timestamp, signature }), routes());
  assertEquals(response.status, 401);
  assertEquals(await response.json(), { error: "signature_mismatch" });
  assertEquals(requests, []);
});

Deno.test("people-cloner-webhook: a timestamp just inside the five minutes is accepted", async () => {
  const { response } = await fn.call(await delivery({ timestamp: Math.floor(Date.now() / 1000) - 290 }), routes());
  assertEquals(response.status, 200);
});

Deno.test("people-cloner-webhook: a signed body that isn't JSON is 400 and calls nothing", async () => {
  const { response, requests } = await fn.call(await delivery({ body: "not json" }), routes());
  assertEquals(response.status, 400);
  assertEquals(await response.json(), { error: "invalid_json" });
  assertEquals(requests, []);
});

Deno.test("people-cloner-webhook: another event type is acknowledged as ignored and calls nothing", async () => {
  for (const body of [JSON.stringify({ type: "person.updated", external_person_id: PERSON_ID }), "{}"]) {
    const { response, requests } = await fn.call(await delivery({ body }), routes());
    assertEquals(response.status, 200);
    assertEquals(await response.json(), { ok: true, ignored: true });
    assertEquals(requests, []);
  }
});

Deno.test("people-cloner-webhook: a person's revoked access is recorded on their connection, keyed by the event, and cleaned up", async () => {
  const { response, requests, logs } = await fn.call(await delivery(), routes());
  assertEquals(response.status, 200);
  assertEquals(Object.fromEntries(response.headers), JSON_HEADERS);
  assertEquals(await response.json(), { ok: true });
  assertEquals(summary(requests), [BY_PERSON, RECORD, CLEANUP]);
  for (const request of requests) {
    assertEquals([request.headers.authorization, request.headers.apikey], ["Bearer service-role-key", "service-role-key"]);
  }
  assertEquals(bodyOf(requests[1]), {
    p_connection_id: CONNECTION_ID,
    p_person_ids: [PERSON_ID],
    p_trigger: "webhook",
    p_connection_revoked: false,
    p_event_key: `webhook:${EVENT_ID}`,
  });
  assertEquals(logged(logs), [[
    "log",
    "[people-cloner-webhook] processed",
    JSON.stringify({ type: "person.access_revoked", connection_id: CONNECTION_ID, cleanup: NO_CLEANUP }),
  ]]);
});

Deno.test("people-cloner-webhook: a revoked connection is found by its token prefix and recorded as revoked", async () => {
  const body = JSON.stringify({ type: "connection.revoked", token_prefix: "pc_live_abc" });
  const { response, requests } = await fn.call(await delivery({ body, eventId: "  evt_0002  " }), routes());
  assertEquals(response.status, 200);
  assertEquals(await response.json(), { ok: true });
  assertEquals(summary(requests), [BY_PREFIX, RECORD, CLEANUP]);
  assertEquals(bodyOf(requests[1]), {
    p_connection_id: CONNECTION_ID,
    p_person_ids: [],
    p_trigger: "webhook",
    p_connection_revoked: true,
    p_event_key: "webhook:evt_0002",
  });
});

Deno.test("people-cloner-webhook: a person id that isn't a UUID falls back to the token prefix", async () => {
  const body = JSON.stringify({ type: "person.access_revoked", external_person_id: "person-1", token_prefix: "pc_live_abc" });
  const { response, requests } = await fn.call(await delivery({ body }), routes());
  assertEquals(response.status, 200);
  assertEquals(summary(requests), [BY_PREFIX, RECORD, CLEANUP]);
  assertEquals(bodyOf(requests[1]).p_person_ids, []);
});

Deno.test("people-cloner-webhook: an event that names no known connection is acknowledged as ignored", async () => {
  const cases: Array<[string, World, string[]]> = [
    [JSON.stringify({ type: "person.access_revoked", external_person_id: PERSON_ID }), { person: () => Response.json([]) }, [BY_PERSON]],
    [JSON.stringify({ type: "connection.revoked", token_prefix: "pc_live_abc" }), { prefix: () => Response.json([]) }, [BY_PREFIX]],
    [
      JSON.stringify({ type: "person.access_revoked", external_person_id: PERSON_ID }),
      { person: () => Response.json({ code: "42501", details: null, hint: null, message: "denied" }, { status: 400 }) },
      [BY_PERSON],
    ],
    [JSON.stringify({ type: "connection.revoked" }), {}, []],
  ];
  for (const [body, world, reads] of cases) {
    const { response, requests } = await fn.call(await delivery({ body }), routes(world));
    assertEquals(response.status, 200, body);
    assertEquals(await response.json(), { ok: true, ignored: true });
    assertEquals(summary(requests), reads);
  }
});

Deno.test("people-cloner-webhook: a failed record is 500 'processing_failed' and nothing is cleaned up", async () => {
  const record = () => Response.json({ code: "P0001", details: null, hint: null, message: "boom" }, { status: 400 });
  const { response, requests, logs } = await fn.call(await delivery(), routes({ record }));
  assertEquals(response.status, 500);
  assertEquals(await response.json(), { error: "processing_failed" });
  assertEquals(summary(requests), [BY_PERSON, RECORD]);
  assertEquals(logs, []);
});
