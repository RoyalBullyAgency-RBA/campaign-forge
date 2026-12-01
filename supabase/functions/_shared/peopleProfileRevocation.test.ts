// Deno tests for revocation detection, durable cleanup, retention,
// retry-safety and the webhook contract.
//
// Run with:
//   deno test --allow-env supabase/functions/_shared/peopleProfileRevocation.test.ts

import { assert, assertEquals } from "https://deno.land/std@0.224.0/assert/mod.ts";
import { ProviderError } from "./peopleClonerAdapter.ts";
import { checkConnection, reconcileAll } from "./peopleClonerReconcile.ts";
import { runRevocationCleanup } from "./peopleProfileRevocation.ts";
import { signPayload, verifyWebhook } from "./peopleClonerWebhookAuth.ts";
import { createClient } from "@supabase/supabase-js";

const CONN = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const PERSON_A = "11111111-1111-4111-8111-111111111111";
const PERSON_B = "22222222-2222-4222-8222-222222222222";

interface RpcCall {
  name: string;
  args: Record<string, unknown>;
}

interface RevocationEvent {
  id: string;
  state: string;
  retention_allowed: boolean;
}

interface PurgeObjectRow {
  id: string;
  bucket: string;
  path: string;
  is_prefix: boolean;
  attempts: number;
  deleted_at?: unknown;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function stringsIn(value: unknown): string[] {
  return Array.isArray(value) ? value.filter((v): v is string => typeof v === "string") : [];
}

function jsonRes(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json" },
  });
}

/**
 * A real Supabase client whose fetch answers as PostgREST and Storage do: a
 * select gets the table's rows, a PATCH gets 204, an RPC gets its JSON result
 * or a 400 with PostgREST's error body, and Storage gets its JSON listing or
 * a 400 with Storage's error body.
 */
function fakeAdmin(opts: {
  activePeople?: string[];
  events?: RevocationEvent[];
  purgeObjects?: PurgeObjectRow[];
  purgeFails?: boolean;
  storageFailsOnce?: Set<string>;
  connections?: { id: string; status: string }[];
} = {}) {
  const rpcCalls: RpcCall[] = [];
  const removed: { bucket: string; paths: string[] }[] = [];
  const events = opts.events ?? [];
  const objects = opts.purgeObjects ?? [];
  const failedOnce = new Set<string>();

  const rows = (table: string): unknown[] => {
    if (table === "people_profiles") {
      return (opts.activePeople ?? []).map((id) => ({
        external_person_id: id,
        connection_id: CONN,
      }));
    }
    if (table === "people_profile_revocation_events") return events;
    if (table === "people_profile_purge_objects") return objects.filter((o) => !o.deleted_at);
    if (table === "people_profile_connections") return opts.connections ?? [];
    return [];
  };

  const table = (name: string, method: string, url: URL, body: unknown): Response => {
    if (method === "GET") return jsonRes(rows(name));
    if (method !== "PATCH" || !isRecord(body)) throw new Error(`unexpected ${method} ${name}`);
    const id = url.searchParams.get("id")?.replace(/^eq\./, "");
    if (name === "people_profile_purge_objects" && body["deleted_at"]) {
      for (const o of objects) if (o.id === id) o.deleted_at = body["deleted_at"];
    }
    return new Response(null, { status: 204 });
  };

  const rpc = (name: string, body: unknown): Response => {
    const args = isRecord(body) ? body : {};
    rpcCalls.push({ name, args });
    if (name === "people_profile_purge_event") {
      if (opts.purgeFails) {
        return jsonRes({ code: "P0001", details: null, hint: null, message: "boom" }, 400);
      }
      for (const e of events) if (e.id === args["p_event_id"]) e.state = "awaiting_storage";
      return jsonRes({ assets_deleted: 1 });
    }
    if (name === "people_profile_complete_event") {
      const pending = objects.filter((o) => !o.deleted_at).length;
      if (pending === 0) {
        for (const e of events) if (e.id === args["p_event_id"]) e.state = "completed";
        return jsonRes(true);
      }
      return jsonRes(false);
    }
    if (name === "people_profile_record_revocations") {
      return jsonRes(
        args["p_connection_revoked"] ? (opts.activePeople ?? []).length : stringsIn(args["p_person_ids"]).length,
      );
    }
    return jsonRes(null);
  };

  const storageRemove = (bucket: string, body: unknown): Response => {
    const paths = isRecord(body) ? stringsIn(body["prefixes"]) : [];
    const key = `${bucket}:${paths[0] ?? ""}`;
    if (opts.storageFailsOnce?.has(key) && !failedOnce.has(key)) {
      failedOnce.add(key);
      return jsonRes({ statusCode: "400", error: "Error", message: "transient storage failure" }, 400);
    }
    removed.push({ bucket, paths });
    return jsonRes(paths.map((name) => ({ name, bucket_id: bucket })));
  };

  const fakeFetch: typeof fetch = async (input, init) => {
    const request = new Request(input, init);
    const text = await request.text();
    const body: unknown = text === "" ? null : JSON.parse(text);
    const url = new URL(request.url);
    const path = url.pathname;
    const rpcName = /^\/rest\/v1\/rpc\/(.+)$/.exec(path)?.[1];
    if (rpcName !== undefined) return rpc(rpcName, body);
    const tableName = /^\/rest\/v1\/(.+)$/.exec(path)?.[1];
    if (tableName !== undefined) return table(tableName, request.method, url, body);
    const listBucket = /^\/storage\/v1\/object\/list\/(.+)$/.exec(path)?.[1];
    if (listBucket !== undefined) return jsonRes([{ name: "item-0.png", id: "x" }]);
    const removeBucket = /^\/storage\/v1\/object\/(.+)$/.exec(path)?.[1];
    if (removeBucket !== undefined && request.method === "DELETE") {
      return storageRemove(removeBucket, body);
    }
    throw new Error(`unexpected ${request.method} ${path}`);
  };

  const client = createClient("https://db.example", "anon-key", {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
    global: { fetch: fakeFetch },
  });
  return { client, rpcCalls, removed, events };
}

const adapter = (people: string[]) => ({
  listPeople: () =>
    Promise.resolve(people.map((id) => ({ externalPersonId: id, displayName: "X" }))),
  getPublishedProfile: () => Promise.reject(new Error("unused")),
});

Deno.test("provider 401 revokes the whole connection", async () => {
  const fake = fakeAdmin({ activePeople: [PERSON_A, PERSON_B] });
  const res = await checkConnection(fake.client, CONN, {
    listPeople: () => Promise.reject(new ProviderError("unauthorized", "credential_rejected", 401)),
    getPublishedProfile: () => Promise.reject(new Error("unused")),
  });
  assertEquals(res.outcome, "connection_revoked");
  const call = fake.rpcCalls.find((c) => c.name === "people_profile_record_revocations");
  assert(call);
  assertEquals(call.args["p_connection_revoked"], true);
  assertEquals(call.args["p_trigger"], "provider_401");
});

Deno.test("a person absent from a complete list is revoked", async () => {
  const fake = fakeAdmin({ activePeople: [PERSON_A, PERSON_B] });
  const res = await checkConnection(fake.client, CONN, adapter([PERSON_A]));
  assertEquals(res.outcome, "people_revoked");
  const call = fake.rpcCalls.find((c) => c.name === "people_profile_record_revocations");
  assert(call);
  assertEquals(call.args["p_person_ids"], [PERSON_B]);
  assertEquals(call.args["p_connection_revoked"], false);
});

Deno.test("retryable provider failure never revokes anything", async () => {
  for (const err of [
    new ProviderError("retryable", "provider_unavailable", 503),
    new ProviderError("retryable", "timeout", null),
    new ProviderError("validation", "invalid_json", 200),
  ]) {
    const fake = fakeAdmin({ activePeople: [PERSON_A, PERSON_B] });
    const res = await checkConnection(fake.client, CONN, {
      listPeople: () => Promise.reject(err),
      getPublishedProfile: () => Promise.reject(new Error("unused")),
    });
    assertEquals(res.outcome, "retryable");
    assertEquals(
      fake.rpcCalls.filter((c) => c.name === "people_profile_record_revocations").length,
      0,
    );
  }
});

Deno.test("a complete list with everyone present revokes nobody", async () => {
  const fake = fakeAdmin({ activePeople: [PERSON_A] });
  const res = await checkConnection(fake.client, CONN, adapter([PERSON_A]));
  assertEquals(res.outcome, "ok");
  assertEquals(res.revokedPeople, 0);
});

Deno.test("reconcileAll skips a connection whose credential cannot be read", async () => {
  const fake = fakeAdmin({ connections: [{ id: CONN, status: "connected" }] });
  const res = await reconcileAll(fake.client, () => Promise.resolve(null));
  assertEquals(res.results[0]?.outcome, "skipped");
  assertEquals(res.connectionsChecked, 0);
});

Deno.test("cleanup purges, deletes storage and completes the event", async () => {
  const fake = fakeAdmin({
    events: [{ id: "e1", state: "pending", retention_allowed: false }],
    purgeObjects: [
      { id: "o1", bucket: "campaign-assets", path: "u/c/a.png", is_prefix: false, attempts: 0 },
      { id: "o2", bucket: "campaign-zips", path: "u/c/v1.zip", is_prefix: false, attempts: 0 },
    ],
  });
  const res = await runRevocationCleanup(fake.client);
  assertEquals(res.eventsProcessed, 1);
  assertEquals(res.objectsDeleted, 2);
  assertEquals(res.eventsCompleted, 1);
  assertEquals(fake.events[0]?.state, "completed");
});

Deno.test("a partially failed storage delete leaves the event incomplete and retries", async () => {
  const fake = fakeAdmin({
    events: [{ id: "e1", state: "pending", retention_allowed: false }],
    purgeObjects: [
      { id: "o1", bucket: "campaign-assets", path: "u/c/a.png", is_prefix: false, attempts: 0 },
    ],
    storageFailsOnce: new Set(["campaign-assets:u/c/a.png"]),
  });

  const first = await runRevocationCleanup(fake.client);
  assertEquals(first.objectsPending, 1);
  assertEquals(first.eventsCompleted, 0);
  assert(fake.events[0]?.state !== "completed", "event must not claim completion");

  const second = await runRevocationCleanup(fake.client);
  assertEquals(second.objectsDeleted, 1);
  assertEquals(second.eventsCompleted, 1);
  assertEquals(fake.events[0]?.state, "completed");
});

Deno.test("a prefix entry deletes the listed objects underneath it", async () => {
  const fake = fakeAdmin({
    events: [{ id: "e1", state: "pending", retention_allowed: false }],
    purgeObjects: [
      { id: "o1", bucket: "campaign-assets", path: "u/custom/ca1", is_prefix: true, attempts: 0 },
    ],
  });
  await runRevocationCleanup(fake.client);
  assertEquals(fake.removed[0]?.paths, ["u/custom/ca1/item-0.png"]);
});

Deno.test("retention_allowed keeps outputs: nothing is queued for deletion", async () => {
  const fake = fakeAdmin({
    events: [{ id: "e1", state: "pending", retention_allowed: true }],
    purgeObjects: [],
  });
  const res = await runRevocationCleanup(fake.client);
  assertEquals(res.objectsDeleted, 0);
  assertEquals(fake.removed.length, 0);
  assertEquals(res.eventsCompleted, 1);
});

Deno.test("a failed purge does not complete the event", async () => {
  const fake = fakeAdmin({
    events: [{ id: "e1", state: "pending", retention_allowed: false }],
    purgeFails: true,
  });
  const res = await runRevocationCleanup(fake.client);
  assertEquals(res.errors, 1);
  assertEquals(res.eventsCompleted, 0);
  assertEquals(fake.events[0]?.state, "pending");
});

Deno.test("re-running cleanup on a settled event is a no-op", async () => {
  const fake = fakeAdmin({
    events: [{ id: "e1", state: "pending", retention_allowed: false }],
    purgeObjects: [
      { id: "o1", bucket: "campaign-assets", path: "u/c/a.png", is_prefix: false, attempts: 0 },
    ],
  });
  await runRevocationCleanup(fake.client);
  const removedAfterFirst = fake.removed.length;
  await runRevocationCleanup(fake.client);
  assertEquals(fake.removed.length, removedAfterFirst);
});

Deno.test("webhook is disabled without a configured secret", async () => {
  const v = await verifyWebhook(new Headers(), "{}", undefined);
  assertEquals(v.ok, false);
  assertEquals((v as { status: number }).status, 503);
});

Deno.test("webhook accepts a correctly signed, fresh delivery", async () => {
  const secret = "shared-secret";
  const body = JSON.stringify({ type: "person.access_revoked" });
  const ts = 1_800_000_000;
  const sig = await signPayload(secret, ts, body);
  const v = await verifyWebhook(
    new Headers({
      "X-PeopleCloner-Signature": `v1=${sig}`,
      "X-PeopleCloner-Timestamp": String(ts),
      "X-PeopleCloner-Event-Id": "evt_1",
    }),
    body,
    secret,
    ts + 5,
  );
  assertEquals(v.ok, true);
  assertEquals((v as { eventId: string }).eventId, "evt_1");
});

Deno.test("webhook rejects replay, tampering and missing event ids", async () => {
  const secret = "shared-secret";
  const body = "{}";
  const ts = 1_800_000_000;
  const sig = await signPayload(secret, ts, body);
  const headers = (extra: Record<string, string> = {}) =>
    new Headers({
      "X-PeopleCloner-Signature": `v1=${sig}`,
      "X-PeopleCloner-Timestamp": String(ts),
      "X-PeopleCloner-Event-Id": "evt_1",
      ...extra,
    });

  const stale = await verifyWebhook(headers(), body, secret, ts + 3600);
  assertEquals((stale as { code: string }).code, "timestamp_out_of_tolerance");

  const tampered = await verifyWebhook(headers(), '{"type":"other"}', secret, ts);
  assertEquals((tampered as { code: string }).code, "signature_mismatch");

  const noId = await verifyWebhook(headers({ "X-PeopleCloner-Event-Id": "" }), body, secret, ts);
  assertEquals((noId as { code: string }).code, "missing_event_id");

  const badFormat = await verifyWebhook(
    headers({ "X-PeopleCloner-Signature": sig }),
    body,
    secret,
    ts,
  );
  assertEquals((badFormat as { code: string }).code, "bad_signature_format");
});
