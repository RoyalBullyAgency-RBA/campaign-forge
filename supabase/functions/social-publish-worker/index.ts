// social-publish-worker
//
// Phase 6 dispatcher. Invoked every minute by pg_cron (via pg_net) and, as an
// optimization, once from server-side "Publish now" flows. Never invoked from
// the browser — auth is service_role or INTERNAL_FUNCTION_SECRET only.
//
// Behavior:
//  1. Claims a small batch via public.claim_due_social_targets (SKIP LOCKED).
//  2. Sequentially invokes social-publish-target for each claimed target.
//  3. One failed target never aborts the batch.
//  4. Does NOT self-invoke. If more work is due, the next Cron tick handles it.
//
// Returns a sanitized batch summary. No tokens, signed URLs, captions or raw
// Meta responses are ever included in the response body or console logs.

// deno-lint-ignore-file no-explicit-any
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.57.4";
import { assertInternalAuth, getInternalCallToken } from "../_shared/internalAuth.ts";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

function json(status: number, body: unknown) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });
}

const supabaseUrl = Deno.env.get("SUPABASE_URL")!;
const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;

const MAX_BATCH = 10;
const TARGET_TIMEOUT_MS = 55_000; // stay under Edge Function wallclock
const WORKER_BUDGET_MS = 50_000;

function newCorrelationId(): string {
  return `spw_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (req.method !== "POST") return json(405, { error: "Method not allowed" });

  const denied = assertInternalAuth(req);
  if (denied) return denied;

  const correlationId = newCorrelationId();
  const startedAt = Date.now();
  const deadline = startedAt + WORKER_BUDGET_MS;

  let requestedBatch = MAX_BATCH;
  try {
    const body = await req.json();
    if (typeof body?.batch === "number" && body.batch > 0) {
      requestedBatch = Math.min(MAX_BATCH, Math.floor(body.batch));
    }
  } catch { /* empty body is fine */ }

  const db = createClient(supabaseUrl, serviceKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });

  const workerId = `spw:${correlationId}`;
  console.log(`[social-publish-worker] ${correlationId} start batch=${requestedBatch}`);

  const { data: claimed, error: claimErr } = await db.rpc("claim_due_social_targets", {
    worker_id: workerId,
    batch_size: requestedBatch,
  });

  if (claimErr) {
    console.error(`[social-publish-worker] ${correlationId} claim failed: ${claimErr.message}`);
    return json(500, { error: "claim_failed", correlation_id: correlationId });
  }

  const targets: any[] = Array.isArray(claimed) ? claimed : [];
  if (targets.length === 0) {
    return json(200, {
      correlation_id: correlationId,
      claimed: 0,
      processed: 0,
      results: [],
      duration_ms: Date.now() - startedAt,
    });
  }

  const publishUrl = `${supabaseUrl}/functions/v1/social-publish-target`;
  const callToken = getInternalCallToken() || Deno.env.get("INTERNAL_FUNCTION_SECRET") || serviceKey;

  const results: Array<{ target_id: string; status: string; detail?: string }> = [];

  for (const t of targets) {
    if (Date.now() > deadline) {
      // Release remaining claimed targets so the next tick can pick them up.
      await releaseTarget(db, t.id, workerId);
      results.push({ target_id: t.id, status: "released", detail: "worker budget exhausted" });
      continue;
    }

    // Pre-flight: re-read the parent post; if it was cancelled after claim,
    // safely cancel this target before any remote write.
    const { data: parent, error: parentErr } = await db
      .from("social_posts").select("status").eq("id", t.social_post_id).maybeSingle();
    if (parentErr) {
      // Cannot verify parent state — release the lock and let the next tick
      // re-claim rather than risk publishing a cancelled post.
      console.error(`[social-publish-worker] ${correlationId} parent read failed for ${t.id}: ${parentErr.message}`);
      await releaseTarget(db, t.id, workerId);
      results.push({ target_id: t.id, status: "released", detail: "parent read failed" });
      continue;
    }
    if (parent?.status === "cancelled") {
      const { error: cancelErr } = await db.from("social_post_targets").update({
        status: "cancelled",
        locked_at: null, locked_by: null,
        last_error: "Parent post cancelled before publish",
      }).eq("id", t.id).eq("locked_by", workerId);
      if (cancelErr) {
        console.error(`[social-publish-worker] ${correlationId} cancel-target failed for ${t.id}: ${cancelErr.message}`);
      }
      results.push({ target_id: t.id, status: "cancelled" });
      continue;
    }

    try {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), TARGET_TIMEOUT_MS);
      const res = await fetch(publishUrl, {
        method: "POST",
        signal: controller.signal,
        headers: {
          "Content-Type": "application/json",
          "Authorization": `Bearer ${callToken}`,
          "x-correlation-id": correlationId,
        },
        body: JSON.stringify({ target_id: t.id, worker_id: workerId }),
      });
      clearTimeout(timer);
      const text = await res.text().catch(() => "");
      let parsed: any = null;
      try { parsed = text ? JSON.parse(text) : null; } catch { /* ignore */ }
      const outcome = parsed?.published ? "published"
        : parsed?.retry_scheduled ? "retry_scheduled"
        : parsed?.failed ? "failed"
        : parsed?.skipped ? "skipped"
        : parsed?.reconciled ? "reconciled"
        : `http_${res.status}`;
      // Publisher always returns 200 for terminal outcomes. Any non-2xx (or a
      // 2xx without a recognized outcome field) means the row may still be
      // locked in 'publishing'. Release the lock so the next tick retries
      // within the stale-lock window instead of waiting 5 minutes.
      if (!res.ok || outcome.startsWith("http_")) {
        await releaseTarget(db, t.id, workerId);
      }
      results.push({ target_id: t.id, status: outcome });
      console.log(`[social-publish-worker] ${correlationId} target=${t.id} -> ${outcome}`);
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      console.error(`[social-publish-worker] ${correlationId} target=${t.id} error: ${msg}`);
      // Release lock so cron retries this target within the stale-lock window.
      await releaseTarget(db, t.id, workerId);
      results.push({ target_id: t.id, status: "error" });
    }
  }

  const summary = {
    correlation_id: correlationId,
    claimed: targets.length,
    processed: results.filter((r) => r.status !== "released").length,
    results,
    duration_ms: Date.now() - startedAt,
  };
  console.log(`[social-publish-worker] ${correlationId} done ${summary.processed}/${summary.claimed} in ${summary.duration_ms}ms`);
  return json(200, summary);
});

async function releaseTarget(db: any, targetId: string, workerId: string) {
  try {
    await db.from("social_post_targets").update({
      status: "retry_wait",
      locked_at: null, locked_by: null,
      next_attempt_at: new Date(Date.now() + 60_000).toISOString(),
    }).eq("id", targetId).eq("locked_by", workerId).eq("status", "publishing");
  } catch (err) {
    console.error("[social-publish-worker] release failed", (err as Error).message);
  }
}
