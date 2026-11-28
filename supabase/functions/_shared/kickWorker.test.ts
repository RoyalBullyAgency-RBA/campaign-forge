// Pins what kickWorker does today: it posts to automation-worker with the
// service-role key, hands the call to EdgeRuntime.waitUntil so the caller's
// response is not held up, and writes a generation log of the outcome.
// fetch is faked, and EdgeRuntime is faked to capture the background task.

import { assertEquals } from "https://deno.land/std@0.224.0/assert/mod.ts";
import { stub } from "https://deno.land/std@0.224.0/testing/mock.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.49.4";
import { kickWorker } from "./kickWorker.ts";

/** A real Supabase client whose fetch records each insert body. */
function recordingClient(inserts: unknown[]) {
  return createClient("https://db.example", "service-key", {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
    global: {
      fetch: async (input, init) => {
        inserts.push(await new Request(input, init).json());
        return new Response(null, { status: 201 });
      },
    },
  });
}

const ENV_KEYS = ["SUPABASE_URL", "SUPABASE_SERVICE_ROLE_KEY", "INTERNAL_FUNCTION_SECRET"];

interface WorkerCall {
  url: string;
  method: string;
  authorization: string | null;
  contentType: string | null;
  body: unknown;
}

/**
 * Runs `kick` with the given environment, a fake worker answering with
 * `answer`, and a fake EdgeRuntime whose waitUntil collects the background
 * task, then waits for that task. Inserts from the passed Supabase client
 * go to `inserts`.
 */
async function run(
  env: Record<string, string>,
  answer: () => Promise<Response>,
  kick: (supabase: ReturnType<typeof recordingClient>) => void,
) {
  const before = new Map(ENV_KEYS.map((k) => [k, Deno.env.get(k)]));
  for (const k of ENV_KEYS) Deno.env.delete(k);
  for (const [k, v] of Object.entries(env)) Deno.env.set(k, v);

  const calls: WorkerCall[] = [];
  const fetchStub = stub(globalThis, "fetch", async (input, init) => {
    const request = new Request(input, init);
    calls.push({
      url: request.url,
      method: request.method,
      authorization: request.headers.get("Authorization"),
      contentType: request.headers.get("Content-Type"),
      body: await request.json(),
    });
    return answer();
  });

  const inserts: unknown[] = [];
  const supabase = recordingClient(inserts);

  const tasks: Promise<unknown>[] = [];
  Reflect.set(globalThis, "EdgeRuntime", { waitUntil: (task: Promise<unknown>) => tasks.push(task) });
  const consoleError = stub(console, "error");
  try {
    kick(supabase);
    await Promise.all(tasks);
    // A log written without the background task (missing config) is not awaited by kickWorker.
    await new Promise((resolve) => setTimeout(resolve, 0));
  } finally {
    consoleError.restore();
    Reflect.deleteProperty(globalThis, "EdgeRuntime");
    fetchStub.restore();
    for (const [k, v] of before) v === undefined ? Deno.env.delete(k) : Deno.env.set(k, v);
  }
  return { calls, inserts, tasks, errors: consoleError.calls.map((c) => c.args) };
}

const ENV = { SUPABASE_URL: "https://project.example", SUPABASE_SERVICE_ROLE_KEY: "service-role-key" };
const IDS = { userId: "user-1", campaignId: "camp-1", jobId: "job-1" };

function log(ok: boolean, message: string, ids: { userId: string | null; campaignId: string | null; jobId: string | null } = IDS) {
  return {
    user_id: ids.userId,
    campaign_id: ids.campaignId,
    automation_job_id: ids.jobId,
    level: ok ? "info" : "error",
    event_type: ok ? "worker_kicked" : "worker_kick_failed",
    message,
    metadata: {},
  };
}

Deno.test("kickWorker: posts to automation-worker with the service-role key in the background, then logs the kick", async () => {
  const { calls, inserts, tasks, errors } = await run(ENV, () => Promise.resolve(Response.json({ ok: true })), (supabase) =>
    kickWorker({ supabase, ...IDS }));
  assertEquals(tasks.length, 1);
  assertEquals(calls.length, 1);
  const [call] = calls;
  assertEquals(
    { url: call.url, method: call.method, authorization: call.authorization, contentType: call.contentType },
    {
      url: "https://project.example/functions/v1/automation-worker",
      method: "POST",
      authorization: "Bearer service-role-key",
      contentType: "application/json",
    },
  );
  const body = call.body;
  assertEquals(typeof body === "object" && body !== null && "kicked_at" in body && typeof body.kicked_at, "string");
  assertEquals(inserts, [log(true, "Queue worker invoked after enqueue/resume")]);
  assertEquals(errors, []);
});

Deno.test("kickWorker: the internal secret is used when there is no service-role key", async () => {
  const { calls } = await run(
    { SUPABASE_URL: "https://project.example", INTERNAL_FUNCTION_SECRET: "internal-secret" },
    () => Promise.resolve(new Response("ok")),
    () => kickWorker(),
  );
  assertEquals(calls.map((c) => c.authorization), ["Bearer internal-secret"]);
});

Deno.test("kickWorker: a worker error status is logged as a failed kick", async () => {
  const { inserts, errors } = await run(ENV, () => Promise.resolve(new Response("boom", { status: 500 })), (supabase) =>
    kickWorker({ supabase, ...IDS }));
  assertEquals(inserts, [log(false, "Worker kick failed: status 500")]);
  assertEquals(errors, [["[kickWorker] worker returned 500: boom"]]);
});

Deno.test("kickWorker: a network failure is logged as a failed kick with its message", async () => {
  const { inserts, errors } = await run(ENV, () => Promise.reject(new TypeError("connection refused")), (supabase) =>
    kickWorker({ supabase }));
  assertEquals(inserts, [log(false, "Worker kick failed: connection refused", { userId: null, campaignId: null, jobId: null })]);
  assertEquals(errors, [["[kickWorker] error", "connection refused"]]);
});

Deno.test("kickWorker: without SUPABASE_URL or a token nothing is called and the failure is logged", async () => {
  const incomplete: Array<Record<string, string>> = [
    { SUPABASE_SERVICE_ROLE_KEY: "service-role-key" },
    { SUPABASE_URL: "https://project.example" },
  ];
  for (const env of incomplete) {
    const { calls, inserts, tasks, errors } = await run(env, () => Promise.resolve(new Response("ok")), (supabase) =>
      kickWorker({ supabase, ...IDS }));
    assertEquals(calls, []);
    assertEquals(tasks, []);
    assertEquals(inserts, [log(false, "Worker kick failed: missing SUPABASE_URL or internal token")]);
    assertEquals(errors, [["[kickWorker] missing SUPABASE_URL or internal token"]]);
  }
});

Deno.test("kickWorker: without a Supabase client the kick still runs and nothing is logged", async () => {
  const { calls, inserts } = await run(ENV, () => Promise.resolve(new Response("ok")), () => kickWorker());
  assertEquals(calls.length, 1);
  assertEquals(inserts, []);
});
