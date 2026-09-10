// Deno tests for Phase 6: revocation detection, durable cleanup, retention,
// retry-safety and the webhook contract.
//
// Run with:
//   deno test --allow-env supabase/functions/_shared/peopleProfileRevocation.test.ts

import { assert, assertEquals } from "https://deno.land/std@0.224.0/assert/mod.ts";
import { ProviderError } from "./peopleClonerAdapter.ts";
import { checkConnection, reconcileAll } from "./peopleClonerReconcile.ts";
import { runRevocationCleanup } from "./peopleProfileRevocation.ts";
import { signPayload, verifyWebhook } from "./peopleClonerWebhookAuth.ts";

const CONN = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const PERSON_A = "11111111-1111-4111-8111-111111111111";
const PERSON_B = "22222222-2222-4222-8222-222222222222";

interface RpcCall {
  name: string;
  args: Record<string, unknown>;
}

/** Minimal in-memory stand-in for the service-role Supabase client. */
function fakeAdmin(opts: {
  activePeople?: string[];
  events?: Array<Record<string, unknown>>;
  purgeObjects?: Array<Record<string, unknown>>;
  purgeFails?: boolean;
  storageFailsOnce?: Set<string>;
  connections?: Array<{ id: string; status: string }>;
} = {}) {
  const rpcCalls: RpcCall[] = [];
  const updates: Array<{ table: string; patch: Record<string, unknown> }> = [];
  const removed: Array<{ bucket: string; paths: string[] }> = [];
  const events = opts.events ?? [];
  const objects = opts.purgeObjects ?? [];
  const failedOnce = new Set<string>();

  function query(table: string) {
    const chain: Record<string, unknown> = {};
    const rows = () => {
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
    const self = () => chain;
    Object.assign(chain, {
      select: self,
      eq: self,
      neq: self,
      in: self,
      is: self,
      order: self,
      limit: self,
      maybeSingle: () => Promise.resolve({ data: rows()[0] ?? null, error: null }),
      then: (resolve: (v: unknown) => unknown) => resolve({ data: rows(), error: null }),
      update(patch: Record<string, unknown>) {
        updates.push({ table, patch });
        // Reflect object deletions so a second pass sees them done.
        if (table === "people_profile_purge_objects" && patch.deleted_at) {
          for (const o of objects) if (!o.deleted_at) o.deleted_at = patch.deleted_at;
        }
        return { eq: () => Promise.resolve({ error: null }) };
      },
    });
    return chain;
  }

  const client = {
    rpcCalls,
    updates,
    removed,
    events,
    objects,
    from: (table: string) => query(table),
    rpc(name: string, args: Record<string, unknown>) {
      rpcCalls.push({ name, args });
      if (name === "people_profile_purge_event") {
        if (opts.purgeFails) return Promise.resolve({ data: null, error: { message: "boom" } });
        for (const e of events) if (e.id === args.p_event_id) e.state = "awaiting_storage";
        return Promise.resolve({ data: { assets_deleted: 1 }, error: null });
      }
      if (name === "people_profile_complete_event") {
        const pending = objects.filter((o) => !o.deleted_at).length;
        if (pending === 0) {
          for (const e of events) if (e.id === args.p_event_id) e.state = "completed";
          return Promise.resolve({ data: true, error: null });
        }
        return Promise.resolve({ data: false, error: null });
      }
      if (name === "people_profile_record_revocations") {
        const ids = (args.p_person_ids as string[]) ?? [];
        return Promise.resolve({
          data: args.p_connection_revoked ? (opts.activePeople ?? []).length : ids.length,
          error: null,
        });
      }
      return Promise.resolve({ data: null, error: null });
    },
    storage: {
      from(bucket: string) {
        return {
          remove(paths: string[]) {
            const key = `${bucket}:${paths[0]}`;
            if (opts.storageFailsOnce?.has(key) && !failedOnce.has(key)) {
              failedOnce.add(key);
              return Promise.resolve({ error: { message: "transient storage failure" } });
            }
            removed.push({ bucket, paths });
            return Promise.resolve({ error: null });
          },
          list(prefix: string) {
            return Promise.resolve({
              data: [{ name: "item-0.png", id: "x" }],
              error: null,
              prefix,
            });
          },
        };
      },
    },
  };
  // deno-lint-ignore no-explicit-any
  return client as any;
}

const adapter = (people: string[]) => ({
  listPeople: () =>
    Promise.resolve(people.map((id) => ({ externalPersonId: id, displayName: "X" }))),
  getPublishedProfile: () => Promise.reject(new Error("unused")),
});

// --------------------------------------------------------------- detection

Deno.test("provider 401 revokes the whole connection", async () => {
  const admin = fakeAdmin({ activePeople: [PERSON_A, PERSON_B] });
  const res = await checkConnection(admin, CONN, {
    listPeople: () => Promise.reject(new ProviderError("unauthorized", "credential_rejected", 401)),
    getPublishedProfile: () => Promise.reject(new Error("unused")),
  });
  assertEquals(res.outcome, "connection_revoked");
  const call = admin.rpcCalls.find((c: RpcCall) => c.name === "people_profile_record_revocations")!;
  assertEquals(call.args.p_connection_revoked, true);
  assertEquals(call.args.p_trigger, "provider_401");
});

Deno.test("a person absent from a complete list is revoked", async () => {
  const admin = fakeAdmin({ activePeople: [PERSON_A, PERSON_B] });
  const res = await checkConnection(admin, CONN, adapter([PERSON_A]));
  assertEquals(res.outcome, "people_revoked");
  const call = admin.rpcCalls.find((c: RpcCall) => c.name === "people_profile_record_revocations")!;
  assertEquals(call.args.p_person_ids, [PERSON_B]);
  assertEquals(call.args.p_connection_revoked, false);
});

Deno.test("retryable provider failure never revokes anything", async () => {
  for (const err of [
    new ProviderError("retryable", "provider_unavailable", 503),
    new ProviderError("retryable", "timeout", null),
    new ProviderError("validation", "invalid_json", 200),
  ]) {
    const admin = fakeAdmin({ activePeople: [PERSON_A, PERSON_B] });
    const res = await checkConnection(admin, CONN, {
      listPeople: () => Promise.reject(err),
      getPublishedProfile: () => Promise.reject(new Error("unused")),
    });
    assertEquals(res.outcome, "retryable");
    assertEquals(
      admin.rpcCalls.filter((c: RpcCall) => c.name === "people_profile_record_revocations").length,
      0,
    );
  }
});

Deno.test("a complete list with everyone present revokes nobody", async () => {
  const admin = fakeAdmin({ activePeople: [PERSON_A] });
  const res = await checkConnection(admin, CONN, adapter([PERSON_A]));
  assertEquals(res.outcome, "ok");
  assertEquals(res.revokedPeople, 0);
});

Deno.test("reconcileAll skips a connection whose credential cannot be read", async () => {
  const admin = fakeAdmin({ connections: [{ id: CONN, status: "connected" }] });
  const res = await reconcileAll(admin, () => Promise.resolve(null));
  assertEquals(res.results[0].outcome, "skipped");
  assertEquals(res.connectionsChecked, 0);
});

// ----------------------------------------------------------------- cleanup

Deno.test("cleanup purges, deletes storage and completes the event", async () => {
  const admin = fakeAdmin({
    events: [{ id: "e1", state: "pending", retention_allowed: false }],
    purgeObjects: [
      { id: "o1", bucket: "campaign-assets", path: "u/c/a.png", is_prefix: false, attempts: 0 },
      { id: "o2", bucket: "campaign-zips", path: "u/c/v1.zip", is_prefix: false, attempts: 0 },
    ],
  });
  const res = await runRevocationCleanup(admin);
  assertEquals(res.eventsProcessed, 1);
  assertEquals(res.objectsDeleted, 2);
  assertEquals(res.eventsCompleted, 1);
  assertEquals(admin.events[0].state, "completed");
});

Deno.test("a partially failed storage delete leaves the event incomplete and retries", async () => {
  const admin = fakeAdmin({
    events: [{ id: "e1", state: "pending", retention_allowed: false }],
    purgeObjects: [
      { id: "o1", bucket: "campaign-assets", path: "u/c/a.png", is_prefix: false, attempts: 0 },
    ],
    storageFailsOnce: new Set(["campaign-assets:u/c/a.png"]),
  });

  const first = await runRevocationCleanup(admin);
  assertEquals(first.objectsPending, 1);
  assertEquals(first.eventsCompleted, 0);
  assert(admin.events[0].state !== "completed", "event must not claim completion");

  const second = await runRevocationCleanup(admin);
  assertEquals(second.objectsDeleted, 1);
  assertEquals(second.eventsCompleted, 1);
  assertEquals(admin.events[0].state, "completed");
});

Deno.test("a prefix entry deletes the listed objects underneath it", async () => {
  const admin = fakeAdmin({
    events: [{ id: "e1", state: "pending", retention_allowed: false }],
    purgeObjects: [
      { id: "o1", bucket: "campaign-assets", path: "u/custom/ca1", is_prefix: true, attempts: 0 },
    ],
  });
  await runRevocationCleanup(admin);
  assertEquals(admin.removed[0].paths, ["u/custom/ca1/item-0.png"]);
});

Deno.test("retention_allowed keeps outputs: nothing is queued for deletion", async () => {
  const admin = fakeAdmin({
    events: [{ id: "e1", state: "pending", retention_allowed: true }],
    purgeObjects: [],
  });
  const res = await runRevocationCleanup(admin);
  assertEquals(res.objectsDeleted, 0);
  assertEquals(admin.removed.length, 0);
  assertEquals(res.eventsCompleted, 1);
});

Deno.test("a failed purge does not complete the event", async () => {
  const admin = fakeAdmin({
    events: [{ id: "e1", state: "pending", retention_allowed: false }],
    purgeFails: true,
  });
  const res = await runRevocationCleanup(admin);
  assertEquals(res.errors, 1);
  assertEquals(res.eventsCompleted, 0);
  assertEquals(admin.events[0].state, "pending");
});

Deno.test("re-running cleanup on a settled event is a no-op", async () => {
  const admin = fakeAdmin({
    events: [{ id: "e1", state: "pending", retention_allowed: false }],
    purgeObjects: [
      { id: "o1", bucket: "campaign-assets", path: "u/c/a.png", is_prefix: false, attempts: 0 },
    ],
  });
  await runRevocationCleanup(admin);
  const removedAfterFirst = admin.removed.length;
  await runRevocationCleanup(admin);
  assertEquals(admin.removed.length, removedAfterFirst);
});

// ----------------------------------------------------------------- webhook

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
