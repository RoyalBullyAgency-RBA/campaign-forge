// Pins what people-cloner-reconcile does today: a preflight gets the shared
// CORS headers; any other method runs it. Only the service-role key or the
// internal secret may run it, never the anon or a publishable key, and a
// missing encryption key or base URL is 503 "not_configured". Each connection
// that is connected, errored or syncing is checked with its own stored token:
// one with no token, or one that won't decrypt, is marked errored as
// credential_unavailable and skipped; a 401 from People Cloner revokes the
// connection; a failed or unreadable list only stamps the error code; a
// complete list revokes every known person missing from it, or stamps the
// check as clean. Then the revocation cleanup runs, the summary without the
// per-connection results is logged, and the answer is the full result and the
// cleanup's counts. The cleanup's own branches are pinned in
// _shared/peopleProfileRevocation.test.ts. The database and People Cloner's
// API are faked at fetch, behind the real Supabase client.

import { assert, assertEquals } from "https://deno.land/std@0.224.0/assert/mod.ts";
import { encryptCredential } from "../_shared/peopleClonerCrypto.ts";
import { loadFunction, type RecordedRequest, type Route } from "../_shared/testing/functionHarness.ts";
import { corsHeaders } from "../_shared/utils.ts";

const URL_BASE = "https://project.example";
const REST = `${URL_BASE}/rest/v1`;
const PEOPLE_CLONER = "https://people-cloner.example";
const ENCRYPTION_KEY = "made-up-people-cloner-credential-key";
const ENV = {
  SUPABASE_URL: URL_BASE,
  SUPABASE_ANON_KEY: "anon-key",
  SUPABASE_SERVICE_ROLE_KEY: "service-role-key",
  SUPABASE_PUBLISHABLE_KEY: "publishable-key",
  INTERNAL_FUNCTION_SECRET: "internal-secret",
  PEOPLE_CLONER_BASE_URL: PEOPLE_CLONER,
  PEOPLE_CLONER_CREDENTIAL_ENCRYPTION_KEY: ENCRYPTION_KEY,
};
const CONNECTION_ID = "c5d6e7f8-a9b0-4c1d-8e2f-a3b4c5d6e7f8";
const SECOND_CONNECTION_ID = "d6e7f8a9-b0c1-4d2e-9f3a-b4c5d6e7f8a9";
const PERSON_ID = "e7f8a9b0-c1d2-4e3f-a04b-c5d6e7f8a9b0";
const GONE_PERSON_ID = "f8a9b0c1-d2e3-4f4a-b15c-d6e7f8a9b0c1";
const TOKEN = "pc_live_storedToken0987654321";

const fn = await loadFunction("people-cloner-reconcile", ENV);
const secret = await encryptCredential(TOKEN, ENCRYPTION_KEY);

type Row = Record<string, unknown>;

function isRecord(value: unknown): value is Row {
  return typeof value === "object" && value !== null;
}

function reconcileRequest(authorization: string | null = "Bearer service-role-key", method = "POST") {
  const headers = new Headers();
  if (authorization !== null) headers.set("Authorization", authorization);
  return new Request(`${URL_BASE}/functions/v1/people-cloner-reconcile`, { method, headers });
}

const noContent = () => new Response(null, { status: 204 });

interface World {
  connections?: Row[];
  /** Replaces the connection-list read, for its failures. */
  connectionsRead?: Route["respond"];
  /** The stored token of a connection, by id. */
  secret?: (connectionId: string) => Response;
  list?: Route["respond"];
  known?: Row[];
  revocations?: Route["respond"];
}

function routes(world: World = {}): Route[] {
  const rest = (method: string, path: string, respond: Route["respond"]): Route => ({ method, url: `${REST}/${path}`, respond });
  return [
    rest(
      "GET",
      "people_profile_connections",
      world.connectionsRead ?? (() => Response.json(world.connections ?? [{ id: CONNECTION_ID, status: "connected" }])),
    ),
    rest("GET", "people_profile_connection_secrets", (request) => {
      const id = (new URL(request.url).searchParams.get("connection_id") ?? "").replace(/^eq\./, "");
      const respond = world.secret ?? (() => Response.json([{ credential_ciphertext: secret.ciphertext, credential_iv: secret.iv }]));
      return respond(id);
    }),
    rest("PATCH", "people_profile_connections", noContent),
    rest("GET", "people_profiles", () => Response.json(world.known ?? [{ external_person_id: PERSON_ID }])),
    rest("POST", "rpc/people_profile_record_revocations", world.revocations ?? (() => Response.json(1))),
    rest("GET", "people_profile_revocation_events", () => Response.json([])),
    {
      method: "GET",
      url: `${PEOPLE_CLONER}/api/integrations/v1/people`,
      respond: world.list ?? (() => Response.json({ people: [{ id: PERSON_ID, display_name: "Robin Example" }] })),
    },
  ];
}

function summary(requests: RecordedRequest[]) {
  return requests.map((r) => `${r.method} ${decodeURIComponent(r.url)}`);
}

function bodyOf(request: RecordedRequest | undefined): Row {
  const body: unknown = JSON.parse(request?.body ?? "null");
  if (!isRecord(body)) throw new Error(`not a JSON object: ${String(request?.body)}`);
  return body;
}

/** Checks last_checked_at is a timestamp in [from, to] and puts NOW in its place. */
function stamped(row: Row, from: number, to: number): Row {
  const at = Date.parse(String(row["last_checked_at"]));
  assert(at >= from && at <= to, String(row["last_checked_at"]));
  return { ...row, last_checked_at: "NOW" };
}

const CONNECTIONS = `GET ${REST}/people_profile_connections?select=id,status&status=in.(connected,error,syncing)`;
const SECRET = (id = CONNECTION_ID) =>
  `GET ${REST}/people_profile_connection_secrets?select=credential_ciphertext,credential_iv&connection_id=eq.${id}`;
const LIST = `GET ${PEOPLE_CLONER}/api/integrations/v1/people`;
const KNOWN = (id = CONNECTION_ID) => `GET ${REST}/people_profiles?select=external_person_id&connection_id=eq.${id}&availability=eq.active`;
const STAMP = (id = CONNECTION_ID) => `PATCH ${REST}/people_profile_connections?id=eq.${id}`;
const RECORD = `POST ${REST}/rpc/people_profile_record_revocations`;
const CLEANUP = `GET ${REST}/people_profile_revocation_events?select=id,state,retention_allowed,attempts&state=neq.completed&order=detected_at.asc&limit=25`;
const NO_CLEANUP = { eventsProcessed: 0, eventsCompleted: 0, objectsDeleted: 0, objectsPending: 0, errors: 0 };
const JSON_HEADERS = {
  "access-control-allow-origin": corsHeaders["Access-Control-Allow-Origin"],
  "access-control-allow-headers": corsHeaders["Access-Control-Allow-Headers"],
  "content-type": "application/json",
};

function result(results: Row[], counts: Partial<Record<"connectionsChecked" | "connectionsRevoked" | "peopleRevoked" | "retryableFailures", number>>) {
  return { connectionsChecked: 0, connectionsRevoked: 0, peopleRevoked: 0, retryableFailures: 0, ...counts, results };
}

Deno.test("people-cloner-reconcile: a preflight gets the shared CORS headers and calls nothing", async () => {
  const { response, requests } = await fn.call(reconcileRequest(null, "OPTIONS"));
  assertEquals(response.status, 200);
  assertEquals(await response.text(), "");
  assertEquals(response.headers.get("Access-Control-Allow-Origin"), corsHeaders["Access-Control-Allow-Origin"]);
  assertEquals(requests, []);
});

Deno.test("people-cloner-reconcile: callers without the service-role key or internal secret get 401 and nothing runs", async () => {
  const cases: [string | null, string][] = [
    [null, "Missing Authorization"],
    // A header value loses its trailing space, so "Bearer " arrives as the token "Bearer".
    ["Bearer ", "Unauthorized"],
    ["Bearer anon-key", "Publishable/anon keys are not accepted for internal functions"],
    ["Bearer publishable-key", "Publishable/anon keys are not accepted for internal functions"],
    ["Bearer some-user-jwt", "Unauthorized"],
  ];
  for (const [authorization, error] of cases) {
    const { response, requests } = await fn.call(reconcileRequest(authorization), routes());
    assertEquals(response.status, 401, String(authorization));
    assertEquals(Object.fromEntries(response.headers), JSON_HEADERS);
    assertEquals(await response.json(), { error });
    assertEquals(requests, []);
  }
});

Deno.test("people-cloner-reconcile: a missing encryption key or base URL is 503 'not_configured' and nothing runs", async () => {
  for (const missing of [{ PEOPLE_CLONER_CREDENTIAL_ENCRYPTION_KEY: "" }, { PEOPLE_CLONER_BASE_URL: "" }]) {
    const unconfigured = await loadFunction("people-cloner-reconcile", { ...ENV, ...missing });
    const { response, requests } = await unconfigured.call(reconcileRequest(), routes());
    assertEquals(response.status, 503);
    assertEquals(Object.fromEntries(response.headers), JSON_HEADERS);
    assertEquals(await response.json(), { error: "not_configured" });
    assertEquals(requests, []);
  }
});

Deno.test("people-cloner-reconcile: a connection whose list matches is stamped clean, and the run is answered and logged", async () => {
  const before = Date.now();
  const { response, requests, logs } = await fn.call(reconcileRequest(), routes());
  const after = Date.now();
  assertEquals(response.status, 200);
  assertEquals(Object.fromEntries(response.headers), JSON_HEADERS);
  const reconcile = result([{ connectionId: CONNECTION_ID, outcome: "ok", revokedPeople: 0, errorCode: null }], { connectionsChecked: 1 });
  assertEquals(await response.json(), { reconcile, cleanup: NO_CLEANUP });
  assertEquals(summary(requests), [CONNECTIONS, SECRET(), LIST, KNOWN(), STAMP(), CLEANUP]);
  for (const request of requests.filter((r) => r.url.startsWith(REST))) {
    assertEquals([request.headers["authorization"], request.headers["apikey"]], ["Bearer service-role-key", "service-role-key"]);
  }
  assertEquals(requests.find((r) => r.url.startsWith(PEOPLE_CLONER))?.headers["authorization"], `Bearer ${TOKEN}`);
  assertEquals(stamped(bodyOf(requests[4]), before, after), { last_checked_at: "NOW", last_error_code: null });
  assertEquals(logs, [{
    level: "log",
    args: ["[people-cloner-reconcile]", JSON.stringify({ reconcile: { ...reconcile, results: undefined }, cleanup: NO_CLEANUP })],
  }]);
});

Deno.test("people-cloner-reconcile: the internal secret may run it too", async () => {
  const { response } = await fn.call(reconcileRequest("Bearer internal-secret"), routes());
  assertEquals(response.status, 200);
});

Deno.test("people-cloner-reconcile: a known person missing from a complete list is revoked", async () => {
  const known = [{ external_person_id: PERSON_ID }, { external_person_id: GONE_PERSON_ID }];
  const { response, requests } = await fn.call(reconcileRequest(), routes({ known, revocations: () => Response.json(1) }));
  assertEquals(response.status, 200);
  assertEquals(await response.json(), {
    reconcile: result([{ connectionId: CONNECTION_ID, outcome: "people_revoked", revokedPeople: 1, errorCode: null }], {
      connectionsChecked: 1,
      peopleRevoked: 1,
    }),
    cleanup: NO_CLEANUP,
  });
  assertEquals(summary(requests), [CONNECTIONS, SECRET(), LIST, KNOWN(), RECORD, CLEANUP]);
  assertEquals(bodyOf(requests[4]), {
    p_connection_id: CONNECTION_ID,
    p_person_ids: [GONE_PERSON_ID],
    p_trigger: "absent_from_list",
    p_connection_revoked: false,
  });
});

Deno.test("people-cloner-reconcile: a 401 from People Cloner revokes the connection", async () => {
  const { response, requests } = await fn.call(
    reconcileRequest(),
    routes({ list: () => Response.json({ error: "invalid_token" }, { status: 401 }), revocations: () => Response.json(4) }),
  );
  assertEquals(response.status, 200);
  assertEquals(await response.json(), {
    reconcile: result([{ connectionId: CONNECTION_ID, outcome: "connection_revoked", revokedPeople: 4, errorCode: "provider_unauthorized" }], {
      connectionsChecked: 1,
      connectionsRevoked: 1,
      peopleRevoked: 4,
    }),
    cleanup: NO_CLEANUP,
  });
  assertEquals(summary(requests), [CONNECTIONS, SECRET(), LIST, RECORD, CLEANUP]);
  assertEquals(bodyOf(requests[3]), { p_connection_id: CONNECTION_ID, p_person_ids: [], p_trigger: "provider_401", p_connection_revoked: true });
});

Deno.test("people-cloner-reconcile: an unavailable or unreadable list only stamps its error code", async () => {
  const cases: [Route["respond"], string][] = [
    [() => new Response("Bad Gateway", { status: 502 }), "provider_unavailable"],
    [() => Promise.reject(new TypeError("error sending request")), "network_or_timeout"],
    [() => new Response("<html></html>"), "invalid_json"],
  ];
  for (const [list, code] of cases) {
    const before = Date.now();
    const { response, requests } = await fn.call(reconcileRequest(), routes({ list }));
    const after = Date.now();
    assertEquals(response.status, 200, code);
    assertEquals(await response.json(), {
      reconcile: result([{ connectionId: CONNECTION_ID, outcome: "retryable", revokedPeople: 0, errorCode: code }], {
        connectionsChecked: 1,
        retryableFailures: 1,
      }),
      cleanup: NO_CLEANUP,
    });
    assertEquals(summary(requests), [CONNECTIONS, SECRET(), LIST, STAMP(), CLEANUP]);
    assertEquals(stamped(bodyOf(requests[3]), before, after), { last_checked_at: "NOW", last_error_code: code });
  }
});

Deno.test("people-cloner-reconcile: a connection with no stored token, or one that won't decrypt, is marked errored and skipped", async () => {
  const other = await encryptCredential("pc_live_otherToken1234567890", ENCRYPTION_KEY);
  const secrets: ((id: string) => Response)[] = [
    () => Response.json([]),
    () => Response.json([{ credential_ciphertext: other.ciphertext, credential_iv: secret.iv }]),
  ];
  for (const unreadable of secrets) {
    const before = Date.now();
    const { response, requests } = await fn.call(reconcileRequest(), routes({ secret: unreadable }));
    const after = Date.now();
    assertEquals(response.status, 200);
    assertEquals(await response.json(), {
      reconcile: result([{ connectionId: CONNECTION_ID, outcome: "skipped", revokedPeople: 0, errorCode: "credential_unavailable" }], {}),
      cleanup: NO_CLEANUP,
    });
    assertEquals(summary(requests), [CONNECTIONS, SECRET(), STAMP(), CLEANUP]);
    assertEquals(stamped(bodyOf(requests[2]), before, after), { status: "error", last_error_code: "credential_unavailable", last_checked_at: "NOW" });
  }
});

Deno.test("people-cloner-reconcile: each connection is checked in turn with its own token, and none means only the cleanup runs", async () => {
  const connections = [{ id: CONNECTION_ID, status: "connected" }, { id: SECOND_CONNECTION_ID, status: "error" }];
  const secretFor = (id: string) =>
    id === CONNECTION_ID ? Response.json([]) : Response.json([{ credential_ciphertext: secret.ciphertext, credential_iv: secret.iv }]);
  const { response, requests } = await fn.call(reconcileRequest(), routes({ connections, secret: secretFor }));
  assertEquals(response.status, 200);
  assertEquals(await response.json(), {
    reconcile: result([
      { connectionId: CONNECTION_ID, outcome: "skipped", revokedPeople: 0, errorCode: "credential_unavailable" },
      { connectionId: SECOND_CONNECTION_ID, outcome: "ok", revokedPeople: 0, errorCode: null },
    ], { connectionsChecked: 1 }),
    cleanup: NO_CLEANUP,
  });
  assertEquals(summary(requests), [
    CONNECTIONS,
    SECRET(),
    STAMP(),
    SECRET(SECOND_CONNECTION_ID),
    LIST,
    KNOWN(SECOND_CONNECTION_ID),
    STAMP(SECOND_CONNECTION_ID),
    CLEANUP,
  ]);

  const none = await fn.call(reconcileRequest(), routes({ connections: [] }));
  assertEquals(await none.response.json(), { reconcile: result([], {}), cleanup: NO_CLEANUP });
  assertEquals(summary(none.requests), [CONNECTIONS, CLEANUP]);
});

Deno.test("people-cloner-reconcile: a failed connection-list read checks nothing, still runs the cleanup and answers 200 with an empty summary", async () => {
  const connectionsRead = () =>
    Response.json({ code: "PGRST000", message: "Could not connect to the database", details: null, hint: null }, { status: 503 });
  const { response, requests, logs } = await fn.call(reconcileRequest(), routes({ connectionsRead }));
  assertEquals(response.status, 200);
  const reconcile = result([], {});
  assertEquals(await response.json(), { reconcile, cleanup: NO_CLEANUP });
  assertEquals(summary(requests), [CONNECTIONS, CLEANUP]);
  assertEquals(logs, [{
    level: "log",
    args: ["[people-cloner-reconcile]", JSON.stringify({ reconcile: { ...reconcile, results: undefined }, cleanup: NO_CLEANUP })],
  }]);
});

Deno.test("people-cloner-reconcile: a GET runs it too", async () => {
  const { response, requests } = await fn.call(reconcileRequest("Bearer service-role-key", "GET"), routes());
  assertEquals(response.status, 200);
  assertEquals(summary(requests)[0], CONNECTIONS);
});
