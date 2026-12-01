// Pins what meta-deletion-status does today: a public GET, keyed by the
// confirmation code meta-data-deletion handed out. A preflight gets open CORS
// headers, anything but GET is 405, and each caller (the first
// X-Forwarded-For address, or "unknown") gets 20 requests a minute, counted
// before anything else is checked, then 429 until the minute is over. A code
// that isn't 16 to 128 hex digits is 404 without a read; otherwise the request
// is looked up by the code's SHA-256 with the service role, and the answer is
// only the code, status and timestamps, or 404 when nothing matches or the
// read fails. The database is faked at fetch, behind the real Supabase client.

import { assertEquals } from "https://deno.land/std@0.224.0/assert/mod.ts";
import { loadFunction, type RecordedRequest, type Route } from "../_shared/testing/functionHarness.ts";

const URL_BASE = "https://project.example";
const REST = `${URL_BASE}/rest/v1`;
const ENV = {
  SUPABASE_URL: URL_BASE,
  SUPABASE_ANON_KEY: "anon-key",
  SUPABASE_SERVICE_ROLE_KEY: "service-role-key",
};
const CODE = "0123456789abcdef0123456789abcdef0123456789abcdef";
const CORS = {
  "access-control-allow-origin": "*",
  "access-control-allow-headers": "content-type",
  "access-control-allow-methods": "GET, OPTIONS",
};

const fn = await loadFunction("meta-deletion-status", ENV);

async function sha256Hex(input: string): Promise<string> {
  const buf = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(input));
  return Array.from(new Uint8Array(buf)).map((b) => b.toString(16).padStart(2, "0")).join("");
}

let callers = 0;
/** A caller address no other test has used, so each test starts with a full allowance. */
function freshCaller(): string {
  callers += 1;
  return `203.0.113.${String(callers)}`;
}

function statusRequest(query: string, forwardedFor: string | null = freshCaller(), method = "GET") {
  const headers = new Headers();
  if (forwardedFor !== null) headers.set("X-Forwarded-For", forwardedFor);
  return new Request(`${URL_BASE}/functions/v1/meta-deletion-status${query}`, { method, headers });
}

const REQUEST_ROW = { status: "completed", requested_at: "2026-11-29T12:00:00+00:00", completed_at: "2026-11-29T12:00:03+00:00" };

function routes(respond: Route["respond"] = () => Response.json([REQUEST_ROW])): Route[] {
  return [{ method: "GET", url: `${REST}/meta_data_deletion_requests`, respond }];
}

function summary(requests: RecordedRequest[]) {
  return requests.map((r) => `${r.method} ${decodeURIComponent(r.url)}`);
}

const LOOKUP = async (code: string) =>
  `GET ${REST}/meta_data_deletion_requests?select=status,requested_at,completed_at&confirmation_code_hash=eq.${await sha256Hex(code)}`;

Deno.test("meta-deletion-status: a preflight gets an empty answer with open CORS headers and calls nothing", async () => {
  const { response, requests } = await fn.call(new Request(`${URL_BASE}/functions/v1/meta-deletion-status`, { method: "OPTIONS" }));
  assertEquals(response.status, 200);
  assertEquals(await response.text(), "");
  assertEquals(Object.fromEntries(response.headers), CORS);
  assertEquals(requests, []);
});

Deno.test("meta-deletion-status: anything but GET is 405 and calls nothing", async () => {
  for (const method of ["POST", "DELETE"]) {
    const { response, requests } = await fn.call(statusRequest(`?code=${CODE}`, freshCaller(), method), routes());
    assertEquals(response.status, 405);
    assertEquals(Object.fromEntries(response.headers), { ...CORS, "content-type": "application/json" });
    assertEquals(await response.json(), { error: "Method not allowed" });
    assertEquals(requests, []);
  }
});

Deno.test("meta-deletion-status: a known code answers only its code, status and timestamps", async () => {
  const { response, requests, logs } = await fn.call(statusRequest(`?code=${CODE}`), routes());
  assertEquals(response.status, 200);
  assertEquals(Object.fromEntries(response.headers), { ...CORS, "content-type": "application/json" });
  assertEquals(await response.text(), JSON.stringify({ confirmation_code: CODE, ...REQUEST_ROW }));
  assertEquals(summary(requests), [await LOOKUP(CODE)]);
  assertEquals([requests[0]?.headers["authorization"], requests[0]?.headers["apikey"]], ["Bearer service-role-key", "service-role-key"]);
  assertEquals(logs, []);
});

Deno.test("meta-deletion-status: the code is trimmed and may be any case of 16 to 128 hex digits", async () => {
  for (const code of ["ABCDEF0123456789", "a".repeat(128)]) {
    const { response, requests } = await fn.call(statusRequest(`?code=${encodeURIComponent(` ${code} `)}`), routes());
    assertEquals(response.status, 200, code);
    const body: unknown = await response.json();
    assertEquals(typeof body === "object" && body !== null && "confirmation_code" in body ? body.confirmation_code : body, code);
    assertEquals(summary(requests), [await LOOKUP(code)]);
  }
});

Deno.test("meta-deletion-status: a missing or malformed code is 404 without a read", async () => {
  for (const query of ["", "?code=", "?code=abc", `?code=${"a".repeat(15)}`, `?code=${"a".repeat(129)}`, `?code=${CODE.slice(0, 47)}z`]) {
    const { response, requests } = await fn.call(statusRequest(query), routes());
    assertEquals(response.status, 404, query);
    assertEquals(Object.fromEntries(response.headers), { ...CORS, "content-type": "application/json" });
    assertEquals(await response.json(), { error: "Not found" });
    assertEquals(requests, []);
  }
});

Deno.test("meta-deletion-status: an unknown code, or a failed read, is 404", async () => {
  const answers: Route["respond"][] = [
    () => Response.json([]),
    () => Response.json({ code: "42501", details: null, hint: null, message: "permission denied" }, { status: 400 }),
  ];
  for (const respond of answers) {
    const { response, requests } = await fn.call(statusRequest(`?code=${CODE}`), routes(respond));
    assertEquals(response.status, 404);
    assertEquals(await response.json(), { error: "Not found" });
    assertEquals(summary(requests), [await LOOKUP(CODE)]);
  }
});

Deno.test("meta-deletion-status: a caller's 21st request in a minute is 429, counted before the code is checked, and others are unaffected", async () => {
  const limited = await loadFunction("meta-deletion-status", ENV);
  for (let i = 0; i < 20; i++) {
    const { response } = await limited.call(statusRequest("?code=bad", "198.51.100.7, 10.0.0.1"), routes());
    assertEquals(response.status, 404, String(i));
  }
  const { response, requests } = await limited.call(statusRequest(`?code=${CODE}`, " 198.51.100.7 "), routes());
  assertEquals(response.status, 429);
  assertEquals(Object.fromEntries(response.headers), { ...CORS, "content-type": "application/json" });
  assertEquals(await response.json(), { error: "Too many requests" });
  assertEquals(requests, []);

  const other = await limited.call(statusRequest(`?code=${CODE}`, "198.51.100.8"), routes());
  assertEquals(other.response.status, 200);
});

Deno.test("meta-deletion-status: callers without X-Forwarded-For share one allowance", async () => {
  const limited = await loadFunction("meta-deletion-status", ENV);
  for (let i = 0; i < 20; i++) {
    const forwarded = i % 2 === 0 ? null : "";
    assertEquals((await limited.call(statusRequest("", forwarded), routes())).response.status, 404);
  }
  assertEquals((await limited.call(statusRequest("", null), routes())).response.status, 429);
});

Deno.test("meta-deletion-status: a limited caller is let in again once the minute is over", async () => {
  const limited = await loadFunction("meta-deletion-status", ENV);
  for (let i = 0; i < 21; i++) await limited.call(statusRequest("", "198.51.100.9"), routes());
  assertEquals((await limited.call(statusRequest("", "198.51.100.9"), routes())).response.status, 429);

  const realNow = Date.now;
  const start = realNow();
  Date.now = () => start + 60_001;
  try {
    const { response } = await limited.call(statusRequest(`?code=${CODE}`, "198.51.100.9"), routes());
    assertEquals(response.status, 200);
  } finally {
    Date.now = realNow;
  }
});
