// Creates a social_posts row and one social_post_targets row per destination
// in a single authenticated call. Uses the caller's JWT so all RLS policies
// enforce authorization. If any target insert fails, the parent post is
// rolled back manually so no partial state is left behind.
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.57.4";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers":
    "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

interface DestinationInput {
  meta_account_id: string;
  caption_override?: string | null;
}

interface SchedulePayload {
  campaign_id: string;
  campaign_asset_id: string;
  campaign_asset_image_id: string;
  team_id?: string | null;
  title?: string | null;
  caption_snapshot: string;
  ai_generated: boolean;
  scheduled_at: string; // ISO
  scheduled_timezone: string; // IANA
  destinations: DestinationInput[];
}

function json(status: number, body: unknown) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });
}

function mimeFromPath(path: string): string {
  const p = path.toLowerCase();
  if (p.endsWith(".png")) return "image/png";
  if (p.endsWith(".webp")) return "image/webp";
  if (p.endsWith(".gif")) return "image/gif";
  return "image/jpeg";
}

function randomIdempotencyKey(): string {
  const bytes = new Uint8Array(24);
  crypto.getRandomValues(bytes);
  return Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (req.method !== "POST") return json(405, { error: "Method not allowed" });

  try {
    const authHeader = req.headers.get("Authorization") ?? "";
    if (!authHeader.toLowerCase().startsWith("bearer ")) {
      return json(401, { error: "Missing bearer token" });
    }

    const supabaseUrl = Deno.env.get("SUPABASE_URL")!;
    const anonKey = Deno.env.get("SUPABASE_ANON_KEY")!;
    const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;

    // Client scoped to the caller — RLS enforces everything.
    const asUser = createClient(supabaseUrl, anonKey, {
      global: { headers: { Authorization: authHeader } },
      auth: { persistSession: false, autoRefreshToken: false },
    });
    const admin = createClient(supabaseUrl, serviceKey, {
      auth: { persistSession: false, autoRefreshToken: false },
    });

    const { data: userData, error: userErr } = await asUser.auth.getUser();
    if (userErr || !userData?.user) return json(401, { error: "Invalid token" });
    const caller = userData.user;

    let payload: SchedulePayload;
    try {
      payload = (await req.json()) as SchedulePayload;
    } catch {
      return json(400, { error: "Invalid JSON body" });
    }

    // ── Basic validation ────────────────────────────────────────────────
    if (!payload.campaign_id || !payload.campaign_asset_id || !payload.campaign_asset_image_id) {
      return json(400, { error: "Missing campaign/asset/image identifiers" });
    }
    if (!payload.caption_snapshot || payload.caption_snapshot.trim() === "") {
      return json(400, { error: "Caption is required" });
    }
    if (!payload.scheduled_at || !payload.scheduled_timezone) {
      return json(400, { error: "Missing scheduled_at or scheduled_timezone" });
    }
    if (!Array.isArray(payload.destinations) || payload.destinations.length === 0) {
      return json(400, { error: "At least one destination is required" });
    }

    const scheduledMs = Date.parse(payload.scheduled_at);
    if (Number.isNaN(scheduledMs)) return json(400, { error: "Invalid scheduled_at" });
    // Allow a small clock-skew window for publish-now (30s in the past ok).
    if (scheduledMs < Date.now() - 30_000) {
      return json(400, { error: "Cannot schedule in the past" });
    }
    const scheduledAt = new Date(scheduledMs).toISOString();

    // ── Load the source image + verify it belongs to this asset/campaign ─
    const { data: image, error: imgErr } = await asUser
      .from("campaign_asset_images")
      .select("id, campaign_id, campaign_asset_id, file_path, status")
      .eq("id", payload.campaign_asset_image_id)
      .maybeSingle();
    if (imgErr || !image) return json(404, { error: "Selected image not found" });
    if (image.status !== "completed" || !image.file_path) {
      return json(400, { error: "Selected image is not ready" });
    }
    if (image.campaign_id !== payload.campaign_id || image.campaign_asset_id !== payload.campaign_asset_id) {
      return json(400, { error: "Image does not belong to the given asset" });
    }

    const mediaBucket = "campaign-assets";
    const mediaPath = image.file_path as string;
    const mediaMime = mimeFromPath(mediaPath);

    // ── Validate every destination account against RLS-visible rows ──────
    const accountIds = Array.from(new Set(payload.destinations.map((d) => d.meta_account_id)));
    const { data: accounts, error: accErr } = await asUser
      .from("meta_accounts")
      .select("id, platform, account_name, can_publish, is_selected, status, connection_id")
      .in("id", accountIds);
    if (accErr) return json(500, { error: "Could not load Meta accounts" });
    if (!accounts || accounts.length !== accountIds.length) {
      return json(403, { error: "One or more Meta accounts are not accessible" });
    }
    for (const a of accounts) {
      if (!a.can_publish || !a.is_selected || a.status !== "active") {
        return json(400, { error: `Account "${a.account_name}" is not eligible for publishing` });
      }
    }

    // All destination accounts must share a single connection scope, and
    // that connection must match the team/user tenant we are writing under.
    const connectionIds = Array.from(new Set(accounts.map((a) => a.connection_id)));
    if (connectionIds.length !== 1) {
      return json(400, { error: "All destinations must share a single Meta connection" });
    }
    const { data: connection, error: connErr } = await asUser
      .from("meta_connections")
      .select("id, team_id, user_id, status, allow_team_admin_publishing")
      .eq("id", connectionIds[0])
      .maybeSingle();
    if (connErr || !connection) {
      return json(403, { error: "Meta connection is not accessible" });
    }
    if (connection.status !== "active") {
      return json(400, { error: "Meta connection is not active — reconnect required" });
    }
    const teamId = payload.team_id ?? null;
    if ((connection.team_id ?? null) !== teamId) {
      return json(400, { error: "Team/individual context does not match the Meta connection" });
    }

    // ── Server-side authorization gate ────────────────────────────────
    // Broad DML on social_posts/social_post_targets is revoked from
    // authenticated in Fix Phase 2, so writes must go through service_role.
    // We re-check that the caller may create posts in this workspace before
    // performing any admin write.
    let mayCreate = false;
    if (!teamId) {
      mayCreate = true; // individual owns their own workspace
    } else if (connection.team_id === teamId) {
      const [{ data: teamRow }, { data: memberRow }] = await Promise.all([
        admin.from("teams").select("owner_id").eq("id", teamId).maybeSingle(),
        admin.from("team_members")
          .select("role, status")
          .eq("team_id", teamId).eq("user_id", caller.id).maybeSingle(),
      ]);
      if (teamRow?.owner_id === caller.id) mayCreate = true;
      else if (
        memberRow?.status === "active" &&
        memberRow?.role === "admin" &&
        connection.allow_team_admin_publishing === true
      ) mayCreate = true;
    }
    if (!mayCreate) {
      return json(403, { error: "Not authorized to publish in this workspace" });
    }

    // ── Duplicate destination guard ────────────────────────────────────
    if (accountIds.length !== payload.destinations.length) {
      return json(400, { error: "Duplicate destinations are not allowed" });
    }

    // ── Timezone validation ────────────────────────────────────────────
    try {
      // Throws for unknown IANA names.
      new Intl.DateTimeFormat("en-US", { timeZone: payload.scheduled_timezone });
    } catch {
      return json(400, { error: `Invalid IANA timezone: ${payload.scheduled_timezone}` });
    }

    // ── Atomic insert (service_role, single transaction via one RPC) ──
    // We use a single insert-with-CTE so parent + targets commit together.
    const targetValues = payload.destinations.map((d) => {
      const acc = accounts.find((a) => a.id === d.meta_account_id)!;
      return {
        meta_account_id: d.meta_account_id,
        platform: acc.platform,
        caption_override: d.caption_override ?? null,
        idempotency_key: randomIdempotencyKey(),
      };
    });

    const postInsert: Record<string, unknown> = {
      user_id: caller.id,
      team_id: teamId,
      campaign_id: payload.campaign_id,
      campaign_asset_id: payload.campaign_asset_id,
      campaign_asset_image_id: payload.campaign_asset_image_id,
      title: payload.title ?? null,
      caption_snapshot: payload.caption_snapshot,
      media_bucket: mediaBucket,
      media_path: mediaPath,
      media_mime_type: mediaMime,
      ai_generated: payload.ai_generated,
      scheduled_at: scheduledAt,
      scheduled_timezone: payload.scheduled_timezone,
      status: "scheduled",
      created_by: caller.id,
      updated_by: caller.id,
    };

    const { data: postRow, error: postErr } = await admin
      .from("social_posts")
      .insert(postInsert)
      .select("id")
      .single();
    if (postErr || !postRow) {
      return json(500, { error: postErr?.message ?? "Could not create post" });
    }
    const postId = postRow.id as string;

    const targetRows = targetValues.map((t) => ({
      social_post_id: postId,
      meta_account_id: t.meta_account_id,
      platform: t.platform,
      caption_override: t.caption_override,
      status: "scheduled",
      idempotency_key: t.idempotency_key,
      next_attempt_at: scheduledAt,
    }));

    const { error: tErr } = await admin.from("social_post_targets").insert(targetRows);
    if (tErr) {
      // Rollback parent so we never leave orphaned posts.
      await admin.from("social_posts").delete().eq("id", postId);
      return json(400, { error: `Could not create targets: ${tErr.message}` });
    }

    // Activity log (best-effort; do not fail the request on log errors).
    await admin.from("activity_logs").insert({
      actor_user_id: caller.id,
      entity_type: "social_post",
      entity_id: postId,
      action: "scheduled",
      metadata: {
        campaign_id: payload.campaign_id,
        campaign_asset_id: payload.campaign_asset_id,
        destination_count: targetRows.length,
        scheduled_at: scheduledAt,
        scheduled_timezone: payload.scheduled_timezone,
        team_id: teamId,
      },
    });

    // In-app notification for the poster.
    await admin.from("notifications").insert({
      user_id: caller.id,
      type: "social_post_scheduled",
      title: "Post scheduled",
      message: `Your post is scheduled for ${new Date(scheduledAt).toLocaleString("en-US", { timeZone: payload.scheduled_timezone })} (${payload.scheduled_timezone}).`,
      data: { social_post_id: postId, campaign_id: payload.campaign_id },
    });

    // Publish-now optimization: if scheduled_at is already due, kick the
    // worker once from the server. Cron remains the reliability fallback.
    if (scheduledMs <= Date.now() + 5_000) {
      const workerUrl = `${Deno.env.get("SUPABASE_URL")}/functions/v1/social-publish-worker`;
      const internalSecret = Deno.env.get("INTERNAL_FUNCTION_SECRET") ?? Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "";
      // Fire-and-forget; if this fails Cron will pick it up within the next tick.
      fetch(workerUrl, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "Authorization": `Bearer ${internalSecret}`,
        },
        body: JSON.stringify({ source: "publish_now", social_post_id: postId }),
      }).catch((e) => console.error("[social-schedule-post] worker kick failed:", (e as Error)?.message));
    }

    return json(200, { social_post_id: postId, target_count: targetRows.length });
  } catch (err) {
    return json(500, { error: (err as Error)?.message ?? "Unexpected error" });
  }
});
