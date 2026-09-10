// Deno tests for the People Cloner adapter, crypto, and sync orchestration.
// Run with: deno test --allow-env supabase/functions/_shared/peopleClonerSync.test.ts
//
// Everything remote is behind the adapter interface, so these tests are
// deterministic and never touch the network or the database.

import { assert, assertEquals, assertNotEquals } from "https://deno.land/std@0.224.0/assert/mod.ts";
import {
  createHttpAdapter,
  MAX_FILE_CHARS,
  parseProfile,
  ProviderError,
  REQUIRED_FILENAMES,
  sha256Hex,
} from "./peopleClonerAdapter.ts";
import {
  decryptCredential,
  encryptCredential,
  isValidTokenShape,
  tokenPrefix,
} from "./peopleClonerCrypto.ts";
import { runSync } from "./peopleClonerSync.ts";

const KEY = "dGVzdC1rZXktbWF0ZXJpYWwtZm9yLXVuaXQtdGVzdHMtMzJiIQ==";
const PERSON_A = "11111111-1111-4111-8111-111111111111";
const PERSON_B = "22222222-2222-4222-8222-222222222222";
const PROFILE_ID = "33333333-3333-4333-8333-333333333333";

function goodFiles(): Record<string, string> {
  return Object.fromEntries(REQUIRED_FILENAMES.map((f) => [f, `# ${f}\ncontent`]));
}

function profilePayload(overrides: Record<string, unknown> = {}) {
  return {
    profile: {
      id: PROFILE_ID,
      version: 3,
      schema_version: 1,
      published_at: "2026-01-01T00:00:00Z",
      consent: { allow_output_retention: true, updated_at: "2026-01-01T00:00:00Z" },
      files: goodFiles(),
      ...overrides,
    },
  };
}

// ---------------------------------------------------------------- fake DB ---

interface RpcCall {
  name: string;
  args: Record<string, unknown>;
}

function fakeAdmin(opts: { importFails?: Set<string>; knownActive?: string[] } = {}) {
  const rpcCalls: RpcCall[] = [];
  const updates: Record<string, unknown>[] = [];
  const client = {
    rpcCalls,
    updates,
    from(_table: string) {
      const rows = (opts.knownActive ?? [PERSON_A, PERSON_B]).map((id) => ({
        external_person_id: id,
      }));
      const eqChain = {
        eq: () => eqChain,
        then: (resolve: (v: unknown) => unknown) => resolve({ data: rows, error: null }),
      };
      return {
        update(patch: Record<string, unknown>) {
          updates.push(patch);
          return { eq: () => Promise.resolve({ error: null }) };
        },
        select() {
          return eqChain;
        },
      };
    },
    rpc(name: string, args: Record<string, unknown>) {
      rpcCalls.push({ name, args });
      if (
        name === "people_profile_import_snapshot" &&
        opts.importFails?.has(String(args.p_external_person_id))
      ) {
        return Promise.resolve({ data: null, error: { message: "boom" } });
      }
      if (name === "people_profile_record_revocations") {
        const ids = (args.p_person_ids as string[]) ?? [];
        return Promise.resolve({ data: ids.length, error: null });
      }
      return Promise.resolve({ data: PROFILE_ID, error: null });
    },
  };
  // deno-lint-ignore no-explicit-any
  return client as any;
}

function fakeAdapter(
  people: { externalPersonId: string; displayName: string }[],
  profileFor: (id: string) => Promise<unknown>,
) {
  return {
    listPeople: () => Promise.resolve(people),
    getPublishedProfile: async (id: string) => {
      const raw = await profileFor(id);
      return parseProfile(id, raw);
    },
  };
}

function httpAdapter(handler: (url: string) => Response | Promise<Response>) {
  return createHttpAdapter({
    baseUrl: "https://provider.example",
    token: "pc_live_abcdefghijklmnop",
    timeoutMs: 50,
    fetchImpl: ((input: string | URL | Request) =>
      Promise.resolve(handler(String(input)))) as unknown as typeof fetch,
  });
}

function jsonRes(body: unknown, status = 200, headers: Record<string, string> = {}) {
  return new Response(JSON.stringify(body), { status, headers });
}

// ------------------------------------------------------------------ crypto --

Deno.test("credential round-trips and ciphertext never contains the token", async () => {
  const token = "pc_live_supersecrettokenvalue";
  const enc = await encryptCredential(token, KEY);
  assert(!enc.ciphertext.includes(token));
  assert(!enc.iv.includes(token));
  assertEquals(await decryptCredential(enc.ciphertext, enc.iv, KEY), token);
});

Deno.test("each encryption uses a fresh IV", async () => {
  const a = await encryptCredential("pc_live_abcdefghijklmnop", KEY);
  const b = await encryptCredential("pc_live_abcdefghijklmnop", KEY);
  assertNotEquals(a.iv, b.iv);
  assertNotEquals(a.ciphertext, b.ciphertext);
});

Deno.test("token shape validation and prefix", () => {
  assert(isValidTokenShape("pc_live_abcdefghijklmnop"));
  assert(!isValidTokenShape("pc_test_abcdefghijklmnop"));
  assert(!isValidTokenShape("pc_live_short"));
  assertEquals(tokenPrefix("pc_live_abcdefghijklmnop"), "pc_live_abc");
});

// ----------------------------------------------------------------- adapter --

Deno.test("list + profile success path", async () => {
  const adapter = httpAdapter((url) =>
    url.endsWith("/people")
      ? jsonRes({ people: [{ id: PERSON_A, name: "Ada" }] })
      : jsonRes(profilePayload())
  );
  const people = await adapter.listPeople();
  assertEquals(people.length, 1);
  const profile = await adapter.getPublishedProfile(PERSON_A);
  assertEquals(profile.version, 3);
  assertEquals(profile.files.length, 6);
  assertEquals(profile.allowOutputRetention, true);
});

Deno.test("401 maps to unauthorized", async () => {
  const adapter = httpAdapter(() => jsonRes({ error: "nope" }, 401));
  const e = await adapter.listPeople().catch((x) => x);
  assert(e instanceof ProviderError && e.kind === "unauthorized");
});

Deno.test("404 maps to not_found", async () => {
  const adapter = httpAdapter(() => jsonRes({}, 404));
  const e = await adapter.getPublishedProfile(PERSON_A).catch((x) => x);
  assert(e instanceof ProviderError && e.kind === "not_found");
});

Deno.test("429 and 5xx map to retryable", async () => {
  for (const status of [429, 500, 503]) {
    const adapter = httpAdapter(() => jsonRes({}, status));
    const e = await adapter.listPeople().catch((x) => x);
    assert(e instanceof ProviderError && e.kind === "retryable", `status ${status}`);
  }
});

Deno.test("timeout maps to retryable", async () => {
  const adapter = createHttpAdapter({
    baseUrl: "https://provider.example",
    token: "pc_live_abcdefghijklmnop",
    timeoutMs: 10,
    fetchImpl: ((_u: string, init?: RequestInit) =>
      new Promise((_res, rej) => {
        init?.signal?.addEventListener("abort", () => rej(new Error("aborted")));
      })) as unknown as typeof fetch,
  });
  const e = await adapter.listPeople().catch((x) => x);
  assert(e instanceof ProviderError && e.kind === "retryable");
});

Deno.test("invalid JSON maps to validation", async () => {
  const adapter = httpAdapter(() => new Response("<html>nope</html>", { status: 200 }));
  const e = await adapter.listPeople().catch((x) => x);
  assert(e instanceof ProviderError && e.code === "invalid_json");
});

Deno.test("oversized payload is rejected", async () => {
  const adapter = httpAdapter(() =>
    jsonRes(profilePayload({ files: { ...goodFiles(), "04-examples.md": "x".repeat(MAX_FILE_CHARS + 1) } }))
  );
  const e = await adapter.getPublishedProfile(PERSON_A).catch((x) => x);
  assert(e instanceof ProviderError && e.code === "file_too_large");
});

Deno.test("oversized response by content-length is rejected", async () => {
  const adapter = httpAdapter(() =>
    jsonRes({ people: [] }, 200, { "content-length": String(50 * 1024 * 1024) })
  );
  const e = await adapter.listPeople().catch((x) => x);
  assert(e instanceof ProviderError && e.code === "response_too_large");
});

Deno.test("missing required file is rejected", async () => {
  const files = goodFiles();
  delete files["05-accuracy-notes.md"];
  const adapter = httpAdapter(() => jsonRes(profilePayload({ files })));
  const e = await adapter.getPublishedProfile(PERSON_A).catch((x) => x);
  assert(e instanceof ProviderError && e.code === "missing_required_file");
});

Deno.test("empty markdown and unexpected filenames are rejected", async () => {
  const empty = { ...goodFiles(), "02-writing-style.md": "   " };
  let e = await httpAdapter(() => jsonRes(profilePayload({ files: empty })))
    .getPublishedProfile(PERSON_A).catch((x) => x);
  assert(e instanceof ProviderError && e.code === "empty_file_content");

  const extra = { ...goodFiles(), "99-secret.md": "hi" };
  e = await httpAdapter(() => jsonRes(profilePayload({ files: extra })))
    .getPublishedProfile(PERSON_A).catch((x) => x);
  assert(e instanceof ProviderError && e.code === "unexpected_filename");
});

Deno.test("bad uuids and versions are rejected", async () => {
  let e = await httpAdapter(() => jsonRes(profilePayload({ id: "not-a-uuid" })))
    .getPublishedProfile(PERSON_A).catch((x) => x);
  assert(e instanceof ProviderError && e.code === "invalid_profile_id");

  e = await httpAdapter(() => jsonRes(profilePayload({ version: 0 })))
    .getPublishedProfile(PERSON_A).catch((x) => x);
  assert(e instanceof ProviderError && e.code === "invalid_version");

  e = await httpAdapter(() => jsonRes({ people: [{ id: "nope", name: "x" }] }))
    .listPeople().catch((x) => x);
  assert(e instanceof ProviderError && e.code === "invalid_person_id");
});

Deno.test("redirects off-origin are never followed", async () => {
  const adapter = httpAdapter(() =>
    new Response(null, { status: 302, headers: { location: "https://evil.example/steal" } })
  );
  const e = await adapter.listPeople().catch((x) => x);
  assert(e instanceof ProviderError && e.code === "cross_origin_redirect");
});

Deno.test("content hashes are stable", async () => {
  assertEquals(await sha256Hex("hello"), await sha256Hex("hello"));
  assertNotEquals(await sha256Hex("hello"), await sha256Hex("hello!"));
});

// -------------------------------------------------------------------- sync --

Deno.test("successful sync imports each person and reconciles", async () => {
  const admin = fakeAdmin();
  const outcome = await runSync(
    admin,
    "conn-1",
    fakeAdapter(
      [
        { externalPersonId: PERSON_A, displayName: "Ada" },
        { externalPersonId: PERSON_B, displayName: "Bo" },
      ],
      () => Promise.resolve(profilePayload()),
    ),
  );
  assertEquals(outcome.status, "connected");
  assertEquals(outcome.updatedCount, 2);
  assert(outcome.reconciled);
  const imports = admin.rpcCalls.filter((c: RpcCall) => c.name === "people_profile_import_snapshot");
  assertEquals(imports.length, 2);
  const files = imports[0].args.p_files as { filename: string; content_sha256: string }[];
  assertEquals(files.length, 6);
  assert(files.every((f) => /^[0-9a-f]{64}$/.test(f.content_sha256)));
});

Deno.test("duplicate retry is delegated to the atomic RPC", async () => {
  const admin = fakeAdmin();
  const adapter = fakeAdapter(
    [{ externalPersonId: PERSON_A, displayName: "Ada" }],
    () => Promise.resolve(profilePayload()),
  );
  await runSync(admin, "conn-1", adapter);
  await runSync(admin, "conn-1", adapter);
  const imports = admin.rpcCalls.filter((c: RpcCall) => c.name === "people_profile_import_snapshot");
  assertEquals(imports.length, 2);
  assertEquals(imports[0].args.p_version, imports[1].args.p_version);
});

Deno.test("401 during list revokes the connection and skips presence reconciliation", async () => {
  const admin = fakeAdmin();
  const outcome = await runSync(admin, "conn-1", {
    listPeople: () => Promise.reject(new ProviderError("unauthorized", "credential_rejected", 401)),
    getPublishedProfile: () => Promise.reject(new Error("unreachable")),
  });
  assertEquals(outcome.status, "revoked");
  assertEquals(outcome.reconciled, false);
  const rev = admin.rpcCalls.find((c: RpcCall) => c.name === "people_profile_record_revocations")!;
  assertEquals(rev.args.p_connection_revoked, true);
  assertEquals(rev.args.p_trigger, "provider_401");
});

Deno.test("404 for a known person reconciles them as unavailable", async () => {
  const admin = fakeAdmin();
  const outcome = await runSync(admin, "conn-1", {
    listPeople: () =>
      Promise.resolve([
        { externalPersonId: PERSON_A, displayName: "Ada" },
        { externalPersonId: PERSON_B, displayName: "Bo" },
      ]),
    getPublishedProfile: (id: string) =>
      id === PERSON_B
        ? Promise.reject(new ProviderError("not_found", "person_not_found", 404))
        : Promise.resolve(parseProfile(id, profilePayload())),
  });
  assert(outcome.reconciled);
  const rec = admin.rpcCalls.find((c: RpcCall) => c.name === "people_profile_record_revocations")!;
  assertEquals(rec.args.p_person_ids, [PERSON_B]);
  assertEquals(rec.args.p_trigger, "absent_from_list");
});

Deno.test("mid-sync retryable failure keeps the last snapshot and blocks reconciliation", async () => {
  const admin = fakeAdmin();
  const outcome = await runSync(admin, "conn-1", {
    listPeople: () =>
      Promise.resolve([
        { externalPersonId: PERSON_A, displayName: "Ada" },
        { externalPersonId: PERSON_B, displayName: "Bo" },
      ]),
    getPublishedProfile: (id: string) =>
      id === PERSON_B
        ? Promise.reject(new ProviderError("retryable", "provider_unavailable", 503))
        : Promise.resolve(parseProfile(id, profilePayload())),
  });
  assertEquals(outcome.status, "error");
  assertEquals(outcome.reconciled, false);
  assertEquals(outcome.errorCode, "provider_unavailable");
  assertEquals(
    admin.rpcCalls.filter((c: RpcCall) => c.name === "people_profile_record_revocations").length,
    0,
  );
});

Deno.test("validation failure is non-retryable and does not revoke consent", async () => {
  const admin = fakeAdmin();
  const outcome = await runSync(admin, "conn-1", {
    listPeople: () => Promise.resolve([{ externalPersonId: PERSON_A, displayName: "Ada" }]),
    getPublishedProfile: () =>
      Promise.reject(new ProviderError("validation", "missing_required_file")),
  });
  assertEquals(outcome.status, "error");
  assertEquals(outcome.errorCode, "missing_required_file");
  // The person stays in the seen list, so no revocation is recorded for them.
  const revs = admin.rpcCalls.filter(
    (c: RpcCall) => c.name === "people_profile_record_revocations",
  );
  assertEquals(revs.length, 1);
  assertEquals(revs[0].args.p_person_ids, [PERSON_B]);
});

Deno.test("import rejection is recorded without leaking content", async () => {
  const admin = fakeAdmin({ importFails: new Set([PERSON_A]) });
  const outcome = await runSync(
    admin,
    "conn-1",
    fakeAdapter(
      [{ externalPersonId: PERSON_A, displayName: "Ada" }],
      () => Promise.resolve(profilePayload()),
    ),
  );
  assertEquals(outcome.status, "error");
  assertEquals(outcome.errorCode, "import_rejected");
  const serialized = JSON.stringify(outcome);
  assert(!serialized.includes("content"));
  assert(!serialized.includes("pc_live_"));
});
