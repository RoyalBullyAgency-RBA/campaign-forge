// social-publish-target
//
// Processes ONE claimed social_post_targets row: prepares Meta-compatible
// media, then publishes to Facebook Page or Instagram Professional.
//
// Invocation is internal-only. The caller must:
//   1. Present service_role or INTERNAL_FUNCTION_SECRET auth.
//   2. Have already claimed the target via public.claim_due_social_targets,
//      leaving the row in status='publishing' with locked_by=<worker_id>.
//   3. Pass the same worker_id in the body so this function can compare-and-set
//      lock ownership before performing any Meta write. This prevents two
//      concurrent invocations from double-publishing the same target.
//
// Never accepts an access token, page id, IG user id, storage URL, or a
// caption from the caller — every value is loaded from authorized DB rows.


// deno-lint-ignore-file no-explicit-any
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.57.4";
import { assertInternalAuth } from "../_shared/internalAuth.ts";
import { getMetaConfig, graphUrl } from "../_shared/metaConfig.ts";
import { decryptToken } from "../_shared/metaCrypto.ts";
import { metaFetch } from "../_shared/metaApi.ts";
import {
  prepareMetaImage,
  mintAndVerifySignedUrl,
  MediaPreparationError,
} from "../_shared/prepareMetaImage.ts";
import {
  normalizeMetaError,
  computeBackoff,
  sanitizeUpstreamMessage,
  type NormalizedMetaError,
} from "../_shared/metaErrorMap.ts";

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

const IG_MAX_CAPTION = 2200;
const IG_MAX_HASHTAGS = 30;
const IG_POLL_MAX_ATTEMPTS = 8;
const IG_POLL_INTERVAL_MS = 5_000;
const REQUEST_TIMEOUT_MS = 20_000;

const supabaseUrl = Deno.env.get("SUPABASE_URL")!;
const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
const admin = () => createClient(supabaseUrl, serviceKey, {
  auth: { persistSession: false, autoRefreshToken: false },
});

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (req.method !== "POST") return json(405, { error: "Method not allowed" });

  // Internal-only. Browsers/end users cannot invoke this function directly.
  const denied = assertInternalAuth(req);
  if (denied) return denied;

  let body: { target_id?: string; worker_id?: string } = {};
  try { body = await req.json(); } catch { /* empty is fine for tests */ }
  const targetId = body.target_id;
  const workerId = typeof body.worker_id === "string" && body.worker_id
    ? body.worker_id
    : "internal";
  if (!targetId) return json(400, { error: "target_id is required" });

  const db = admin();

  try {
    return await processTarget(db, targetId, { workerId });
  } catch (err) {
    const msg = sanitizeUpstreamMessage((err as Error)?.message ?? "Unhandled error");
    console.error("social-publish-target unhandled:", msg);
    return json(500, { error: "Unexpected server error", details: msg });
  }
});

interface ProcessOpts { workerId: string }

async function processTarget(db: ReturnType<typeof admin>, targetId: string, opts: ProcessOpts) {
  // ── Load rows ────────────────────────────────────────────────────────
  const { data: target, error: tErr } = await db
    .from("social_post_targets")
    .select("*")
    .eq("id", targetId)
    .maybeSingle();
  if (tErr || !target) return json(404, { error: "Target not found" });

  const { data: post, error: pErr } = await db
    .from("social_posts").select("*").eq("id", target.social_post_id).maybeSingle();
  if (pErr || !post) return json(404, { error: "Parent post not found" });

  const { data: account, error: aErr } = await db
    .from("meta_accounts").select("*").eq("id", target.meta_account_id).maybeSingle();
  if (aErr || !account) return await failPermanent(db, target, "not_found", "Destination account no longer exists.");

  const { data: connection } = await db
    .from("meta_connections").select("*").eq("id", account.connection_id).maybeSingle();
  if (!connection) return await failPermanent(db, target, "not_found", "Meta connection is missing.");

  // ── State guards ─────────────────────────────────────────────────────
  if (target.status === "published") {
    return json(200, { skipped: "already_published", target_id: targetId });
  }
  if (target.status === "cancelled") {
    return json(200, { skipped: "cancelled", target_id: targetId });
  }
  if (target.external_post_id) {
    // Retry began but a previous attempt persisted a Meta id: treat as done.
    await db.from("social_post_targets").update({
      status: "published",
      published_at: target.published_at ?? new Date().toISOString(),
      locked_at: null, locked_by: null, last_error: null,
    }).eq("id", targetId);
    return json(200, { reconciled: "external_post_id_present", target_id: targetId });
  }

  // Publisher must run against a target ALREADY claimed by the same worker.
  // The worker calls `claim_due_social_targets` and passes its `worker_id`
  // in the body; we compare-and-set on `locked_by` to prevent two invocations
  // publishing the same target.
  if (target.status !== "publishing") {
    return json(409, { error: "Target has not been claimed by a worker" });
  }
  if (target.locked_by !== opts.workerId) {
    return json(409, {
      error: "Target is claimed by another worker",
      claimed_by: target.locked_by,
    });
  }

  if (connection.status !== "active") {
    return await markReconnect(db, target, connection.id, account.id, "Meta connection is not active.");
  }
  if (!account.is_selected || !account.can_publish || account.status !== "active") {
    return await failPermanent(db, target, "permission_missing", `Account "${account.account_name}" cannot publish.`);
  }

  // ── Prepare media ────────────────────────────────────────────────────
  if (!post.campaign_asset_image_id || !post.media_bucket || !post.media_path) {
    return await failPermanent(db, target, "invalid_media", "Post is missing its media reference.");
  }

  let prepared;
  try {
    prepared = await prepareMetaImage({
      socialPostId: post.id,
      sourceImageId: post.campaign_asset_image_id,
      sourceBucket: post.media_bucket,
      sourcePath: post.media_path,
    });
  } catch (err) {
    if (err instanceof MediaPreparationError) {
      const cat = err.code === "download_failed" || err.code === "upload_failed"
        ? "server_error"
        : "invalid_media";
      // Transient categories retry; permanent ones fail. Storage I/O is transient.
      if (cat === "server_error") {
        return await scheduleRetry(db, target, cat, err.userMessage);
      }
      return await failPermanent(db, target, cat, err.userMessage);
    }
    throw err;
  }

  // Persist the prepared-media record; do NOT continue if this fails, because
  // retention/cleanup depends on the row being present.
  const { error: prepErr } = await db.from("social_post_prepared_media").upsert({
    social_post_id: post.id,
    source_image_id: post.campaign_asset_image_id,
    source_hash: prepared.source_hash,
    bucket: prepared.bucket,
    path: prepared.path,
    mime_type: prepared.mime_type,
    width: prepared.width,
    height: prepared.height,
    byte_size: prepared.byte_size,
    ai_generated: post.ai_generated ?? true,
    retention_until: new Date(Date.now() + 30 * 24 * 60 * 60 * 1000).toISOString(),
  }, { onConflict: "social_post_id,source_hash" });
  if (prepErr) {
    return await scheduleRetry(
      db, target, "server_error",
      `Could not persist prepared media record: ${prepErr.message}`,
    );
  }

  // ── Fresh signed URL (verified fetchable, short-lived) ───────────────
  let signed: { url: string; contentType: string };
  try {
    // 1h is enough for IG container creation + polling + publish, and short
    // enough to minimize exposure if a URL ever leaks. Never persisted/logged.
    signed = await mintAndVerifySignedUrl(prepared.bucket, prepared.path);
  } catch (err) {
    return await scheduleRetry(db, target, "server_error", `Signed URL verification failed: ${(err as Error).message}`);
  }

  // ── Load credentials — never returned to callers, kept in memory only ─
  const cfg = getMetaConfig();

  // Facebook publishing uses the page credential directly.
  // Instagram publishing also uses the LINKED Facebook Page's access token
  // (that's how Meta scopes IG publishing when the IG is a business account
  // linked to a Page).
  let credAccountId = account.id;
  let pageIdForIg: string | null = null;
  if (account.platform === "instagram") {
    if (!account.facebook_page_id) {
      return await failPermanent(db, target, "permission_missing", "Instagram account has no linked Facebook Page.");
    }
    const { data: pageRow } = await db
      .from("meta_accounts")
      .select("id, external_account_id")
      .eq("connection_id", connection.id)
      .eq("platform", "facebook_page")
      .eq("external_account_id", account.facebook_page_id)
      .maybeSingle();
    if (!pageRow) return await failPermanent(db, target, "permission_missing", "Linked Facebook Page credential missing.");
    credAccountId = pageRow.id;
    pageIdForIg = pageRow.external_account_id;
  }

  const { data: cred } = await db
    .from("meta_credentials")
    .select("token_ciphertext, token_iv, credential_kind, encryption_version")
    .eq("connection_id", connection.id)
    .eq("meta_account_id", credAccountId)
    .maybeSingle();
  if (!cred?.token_ciphertext || !cred?.token_iv) {
    return await markReconnect(db, target, connection.id, account.id, "Meta credential missing — reconnect required.");
  }

  let accessToken: string;
  try {
    accessToken = await decryptToken(cred.token_ciphertext, cred.token_iv, cfg.encryptionKeyB64);
  } catch {
    return await markReconnect(db, target, connection.id, account.id, "Could not decrypt Meta credential.");
  }

  const caption = target.caption_override && target.caption_override.trim().length > 0
    ? target.caption_override
    : post.caption_snapshot ?? "";

  // Validation gate before any network call.
  if (account.platform === "instagram") {
    const hashtags = (caption.match(/#[\w\d_]+/g) ?? []).length;
    if (caption.length > IG_MAX_CAPTION) {
      return await failPermanent(db, target, "invalid_content", `Instagram caption exceeds ${IG_MAX_CAPTION} chars.`);
    }
    if (hashtags > IG_MAX_HASHTAGS) {
      return await failPermanent(db, target, "invalid_content", `Instagram allows at most ${IG_MAX_HASHTAGS} hashtags.`);
    }
  }

  try {
    if (account.platform === "facebook_page") {
      return await publishFacebook(db, target, post, account, accessToken, signed.url, caption);
    } else if (account.platform === "instagram") {
      return await publishInstagram(db, target, post, account, pageIdForIg!, accessToken, signed.url, caption);
    } else {
      return await failPermanent(db, target, "invalid_content", `Unsupported platform "${account.platform}".`);
    }
  } finally {
    // Zero out the token reference so it can't linger in outer scope.
    accessToken = "";
  }
}

// (Manual-mode authorization removed in Phase 2 — publisher is internal-only.)

// ── Facebook publishing ────────────────────────────────────────────────
async function publishFacebook(
  db: ReturnType<typeof admin>, target: any, post: any, account: any,
  token: string, imageUrl: string, caption: string,
) {
  const pageId = account.external_account_id;
  // POST /{page-id}/photos with url + caption. published=true (feed post).
  const res = await metaFetch<{ id?: string; post_id?: string }>(
    `${pageId}/photos`,
    {
      method: "POST",
      accessToken: token,
      body: { url: imageUrl, caption, published: "true" },
      timeoutMs: REQUEST_TIMEOUT_MS,
    },
  );
  if (!res.ok) {
    const norm = normalizeMetaError(res);
    return await handleFailure(db, target, account, norm);
  }
  const photoId = res.data?.id ?? null;
  const feedPostId = res.data?.post_id ?? null;
  const externalId = feedPostId ?? photoId;

  let permalink: string | null = null;
  // Only attempt permalink lookup if the account has pages_read_engagement.
  if (feedPostId && (account.tasks ?? []).includes("ANALYZE")) {
    const pRes = await metaFetch<{ permalink_url?: string }>(
      `${feedPostId}`,
      { accessToken: token, query: { fields: "permalink_url" }, timeoutMs: REQUEST_TIMEOUT_MS },
    );
    if (pRes.ok && pRes.data?.permalink_url) permalink = pRes.data.permalink_url;
  }

  await recordAttempt(db, target, {
    attempt_number: target.attempt_count ?? 1,
    http_status: res.status, meta_code: null, meta_subcode: null,
    category: "unknown", transient: false, sanitized_message: "Facebook publish succeeded",
  });
  return await markPublished(db, target, post, externalId, permalink, "facebook_page", account.account_name);
}

// ── Instagram publishing ───────────────────────────────────────────────
async function publishInstagram(
  db: ReturnType<typeof admin>, target: any, post: any, account: any,
  _pageId: string, token: string, imageUrl: string, caption: string,
) {
  const igUserId = account.instagram_user_id ?? account.external_account_id;

  // If we already have a container id from a prior attempt, reuse it.
  let creationId: string | null = target.instagram_container_id ?? null;

  if (!creationId) {
    const body: Record<string, string> = {
      image_url: imageUrl,
      caption,
    };
    // is_ai_generated is not universally accepted by the Instagram Content
    // Publishing API at time of writing. We surface a verified limitation on
    // the returned metadata rather than falsely claiming the disclosure was
    // sent. See docs/META_APP_CONFIGURATION.md → "AI disclosure".

    const create = await metaFetch<{ id?: string }>(
      `${igUserId}/media`,
      { method: "POST", accessToken: token, body, timeoutMs: REQUEST_TIMEOUT_MS },
    );
    if (!create.ok) {
      const norm = normalizeMetaError(create);
      return await handleFailure(db, target, account, norm);
    }
    creationId = create.data?.id ?? null;
    if (!creationId) {
      return await scheduleRetry(db, target, "server_error", "Instagram did not return a container id.");
    }
    // Persist immediately so a crash mid-poll doesn't create a second container.
    const { error: cidErr } = await db.from("social_post_targets")
      .update({ instagram_container_id: creationId }).eq("id", target.id);
    if (cidErr) {
      // Refuse to poll/publish if we can't persist the container id, or a
      // second attempt would create a duplicate container on Instagram.
      return await scheduleRetry(db, target, "server_error",
        `Could not persist Instagram container id: ${cidErr.message}`);
    }
  }

  // Poll container status.
  let terminal: "FINISHED" | "ERROR" | "EXPIRED" | null = null;
  let lastStatus: NormalizedMetaError | null = null;
  for (let i = 0; i < IG_POLL_MAX_ATTEMPTS; i++) {
    const poll = await metaFetch<{ status_code?: string; status?: string }>(
      `${creationId}`,
      { accessToken: token, query: { fields: "status_code,status" }, timeoutMs: REQUEST_TIMEOUT_MS },
    );
    if (!poll.ok) {
      lastStatus = normalizeMetaError(poll);
      if (!lastStatus.transient) return await handleFailure(db, target, account, lastStatus);
      await sleep(IG_POLL_INTERVAL_MS);
      continue;
    }
    const code = poll.data?.status_code;
    if (code === "FINISHED") { terminal = "FINISHED"; break; }
    if (code === "ERROR") { terminal = "ERROR"; break; }
    if (code === "EXPIRED") { terminal = "EXPIRED"; break; }
    await sleep(IG_POLL_INTERVAL_MS);
  }
  if (terminal === "ERROR") return await failPermanent(db, target, "invalid_media", "Instagram rejected the media container.");
  if (terminal === "EXPIRED") return await failPermanent(db, target, "invalid_media", "Instagram media container expired before publish.");
  if (terminal !== "FINISHED") return await scheduleRetry(db, target, "server_error", "Instagram container did not become ready in time.");

  // Publish the container.
  const pub = await metaFetch<{ id?: string }>(
    `${igUserId}/media_publish`,
    { method: "POST", accessToken: token, body: { creation_id: creationId }, timeoutMs: REQUEST_TIMEOUT_MS },
  );
  if (!pub.ok) {
    const norm = normalizeMetaError(pub);
    return await handleFailure(db, target, account, norm);
  }
  const mediaId = pub.data?.id ?? null;
  if (!mediaId) return await scheduleRetry(db, target, "server_error", "Instagram did not return a media id.");

  // Best-effort permalink lookup (instagram_basic required — always granted with our scopes).
  let permalink: string | null = null;
  const perma = await metaFetch<{ permalink?: string }>(
    `${mediaId}`,
    { accessToken: token, query: { fields: "permalink" }, timeoutMs: REQUEST_TIMEOUT_MS },
  );
  if (perma.ok && perma.data?.permalink) permalink = perma.data.permalink;

  await recordAttempt(db, target, {
    attempt_number: target.attempt_count ?? 1,
    http_status: pub.status, meta_code: null, meta_subcode: null,
    category: "unknown", transient: false, sanitized_message: "Instagram publish succeeded",
  });
  return await markPublished(db, target, post, mediaId, permalink, "instagram", account.account_name);
}

// ── State transitions ─────────────────────────────────────────────────
async function markPublished(
  db: ReturnType<typeof admin>, target: any, post: any,
  externalId: string | null, permalink: string | null,
  platform: string, accountName: string,
) {
  const now = new Date().toISOString();
  // Guarded update: never overwrite a row that another worker already marked
  // published/cancelled. `.eq("status","publishing")` enforces this.
  const { error: updErr, data: updRows } = await db.from("social_post_targets").update({
    status: "published",
    published_at: now,
    external_post_id: externalId,
    external_permalink: permalink,
    locked_at: null, locked_by: null, last_error: null,
  }).eq("id", target.id).eq("status", "publishing").select("id");
  if (updErr) {
    console.error(`[social-publish-target] markPublished update failed for ${target.id}: ${updErr.message}`);
  } else if (!updRows || updRows.length === 0) {
    console.warn(`[social-publish-target] markPublished no-op for ${target.id} — row not in publishing state`);
  }

  await db.from("activity_logs").insert({
    actor_user_id: post.created_by ?? post.user_id,
    entity_type: "social_post_target",
    entity_id: target.id,
    action: "published",
    metadata: { platform, account: accountName, has_permalink: !!permalink, social_post_id: post.id },
  });

  const platformLabel = platform === "instagram" ? "Instagram" : "Facebook";
  await db.from("notifications").insert({
    user_id: post.created_by ?? post.user_id,
    type: "social_post_published",
    title: `Published to ${platformLabel}`,
    message: `Your post published to ${accountName}.`,
    data: { social_post_id: post.id, target_id: target.id, permalink },
  });

  return json(200, { published: true, target_id: target.id, external_id: externalId });
}

async function scheduleRetry(
  db: ReturnType<typeof admin>, target: any, category: string, reason: string,
  norm?: NormalizedMetaError,
) {
  const attempts = (target.attempt_count ?? 1);
  if (attempts >= (target.max_attempts ?? 5)) {
    return await failPermanent(db, target, category, `${reason} (max attempts reached)`, norm);
  }
  const delay = computeBackoff(attempts);
  const next = new Date(Date.now() + delay).toISOString();
  await recordAttempt(db, target, {
    attempt_number: attempts,
    http_status: norm?.httpStatus ?? null,
    meta_code: norm?.code ?? null,
    meta_subcode: norm?.subcode ?? null,
    category, transient: true, sanitized_message: reason,
  });
  await db.from("social_post_targets").update({
    status: "retry_wait",
    next_attempt_at: next,
    locked_at: null, locked_by: null,
    last_error: reason,
  }).eq("id", target.id);
  return json(200, { retry_scheduled: true, target_id: target.id, next_attempt_at: next });
}

async function failPermanent(
  db: ReturnType<typeof admin>, target: any, category: string, reason: string,
  norm?: NormalizedMetaError,
) {
  await recordAttempt(db, target, {
    attempt_number: target.attempt_count ?? 1,
    http_status: norm?.httpStatus ?? null,
    meta_code: norm?.code ?? null,
    meta_subcode: norm?.subcode ?? null,
    category, transient: false, sanitized_message: reason,
  });
  await db.from("social_post_targets").update({
    status: "failed", locked_at: null, locked_by: null, last_error: reason,
  }).eq("id", target.id);

  // Reconciliation trigger updates parent — still notify the user.
  const { data: post } = await db.from("social_posts").select("id,user_id,created_by,team_id").eq("id", target.social_post_id).maybeSingle();
  const notifyUser = post?.created_by ?? post?.user_id;
  if (notifyUser) {
    await db.from("notifications").insert({
      user_id: notifyUser,
      type: "social_post_failed",
      title: "Post failed to publish",
      message: reason,
      data: { social_post_id: target.social_post_id, target_id: target.id },
    });
  }
  return json(200, { failed: true, target_id: target.id, reason });
}

async function markReconnect(
  db: ReturnType<typeof admin>, target: any, connectionId: string, accountId: string, reason: string,
  norm?: NormalizedMetaError,
) {
  // Connection-level token problem: connection -> 'reconnect_required',
  // accounts -> 'permission_missing' (the value 'reconnect_required' is NOT
  // in meta_accounts.status_check and would violate the constraint).
  await db.from("meta_connections")
    .update({ status: "reconnect_required" })
    .eq("id", connectionId);
  await db.from("meta_accounts")
    .update({ status: "permission_missing", can_publish: false })
    .eq("id", accountId);
  // Fail every pending target on this same account so users see one clear
  // reconnect prompt rather than one failure per scheduled post. Skip the
  // current target — failPermanent below handles it and records its attempt.
  await db.from("social_post_targets").update({
    status: "failed", last_error: reason, locked_at: null, locked_by: null,
  })
    .eq("meta_account_id", accountId)
    .neq("id", target.id)
    .in("status", ["scheduled", "retry_wait", "publishing"]);
  return await failPermanent(db, target, "reconnect_required", reason, norm);
}

async function handleFailure(
  db: ReturnType<typeof admin>, target: any, account: any, norm: NormalizedMetaError,
) {
  // Do NOT record here — the terminal function (markReconnect / failPermanent /
  // scheduleRetry) records exactly one row per attempt.
  if (norm.category === "reconnect_required") {
    return await markReconnect(db, target, account.connection_id, account.id, norm.sanitizedMessage, norm);
  }
  if (norm.category === "permission_missing") {
    await db.from("meta_accounts").update({ can_publish: false }).eq("id", account.id);
    return await failPermanent(db, target, "permission_missing", norm.sanitizedMessage, norm);
  }
  if (norm.transient) return await scheduleRetry(db, target, norm.category, norm.sanitizedMessage, norm);
  return await failPermanent(db, target, norm.category, norm.sanitizedMessage, norm);
}

// ── Attempts log ──────────────────────────────────────────────────────
interface AttemptRow {
  attempt_number: number;
  http_status: number | null;
  meta_code: number | null;
  meta_subcode: number | null;
  category: string;
  transient: boolean;
  sanitized_message: string;
}

async function recordAttempt(db: ReturnType<typeof admin>, target: any, r: AttemptRow) {
  // Canonical outcome mapping: succeeded | retry | failed. Anything else
  // would violate social_publish_attempts_outcome_check and silently drop.
  const outcome: "succeeded" | "retry" | "failed" =
    r.category === "unknown" && !r.transient ? "succeeded"
    : r.transient ? "retry"
    : "failed";
  // A unique (target_id, attempt_number) index enforces one row per attempt.
  // Duplicate calls (e.g. retried idempotent path) are silently swallowed.
  const { error } = await db.from("social_publish_attempts").insert({
    target_id: target.id,
    attempt_number: r.attempt_number,
    completed_at: new Date().toISOString(),
    outcome,
    http_status: r.http_status,
    meta_error_code: r.meta_code,
    meta_error_subcode: r.meta_subcode,
    message: r.sanitized_message,
    metadata: { category: r.category, transient: r.transient },
  });
  if (error && error.code !== "23505") {
    // 23505 = unique_violation on (target_id, attempt_number). That is the
    // idempotent duplicate we want to allow. Anything else is a real error.
    console.error("attempt log failed", error.message);
  }
}


function sleep(ms: number): Promise<void> {
  return new Promise((r) => setTimeout(r, ms));
}
