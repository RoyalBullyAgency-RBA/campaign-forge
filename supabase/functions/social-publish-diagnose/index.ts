// Admin-only diagnostic. Returns connection + account capability plus the
// last publish attempt's sanitized message for a target. Never returns tokens,
// signed URLs, or full Meta response bodies. Not a generic Meta proxy.

// deno-lint-ignore-file no-explicit-any
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.57.4";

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

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (req.method !== "POST") return json(405, { error: "Method not allowed" });

  const authHeader = req.headers.get("Authorization") ?? "";
  if (!authHeader.toLowerCase().startsWith("bearer ")) return json(401, { error: "Missing session" });

  const supabaseUrl = Deno.env.get("SUPABASE_URL")!;
  const anonKey = Deno.env.get("SUPABASE_ANON_KEY")!;
  const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;

  const asUser = createClient(supabaseUrl, anonKey, {
    global: { headers: { Authorization: authHeader } },
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const { data: userData } = await asUser.auth.getUser();
  if (!userData?.user) return json(401, { error: "Invalid session" });

  const admin = createClient(supabaseUrl, serviceKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });

  // Restrict to app admin role.
  const { data: profile } = await admin.from("profiles").select("role").eq("id", userData.user.id).maybeSingle();
  if (profile?.role !== "admin") return json(403, { error: "Admin only" });

  let body: { target_id?: string; connection_id?: string } = {};
  try { body = await req.json(); } catch { /* empty */ }

  if (body.target_id) {
    const { data: t } = await admin.from("social_post_targets").select("*").eq("id", body.target_id).maybeSingle();
    if (!t) return json(404, { error: "target not found" });
    const { data: post } = await admin.from("social_posts").select("id, campaign_id, status, ai_generated").eq("id", t.social_post_id).maybeSingle();
    const { data: account } = await admin.from("meta_accounts").select("id, platform, account_name, can_publish, is_selected, status, tasks").eq("id", t.meta_account_id).maybeSingle();
    const { data: prepared } = await admin.from("social_post_prepared_media").select("bucket, path, mime_type, width, height, byte_size, prepared_at, retention_until").eq("social_post_id", t.social_post_id).order("prepared_at", { ascending: false }).limit(1);
    const { data: attempts } = await admin.from("social_publish_attempts").select("attempt_number, http_status, meta_error_code, meta_error_subcode, outcome, message, metadata, completed_at").eq("target_id", t.id).order("attempt_number", { ascending: false }).limit(3);
    return json(200, {
      target: {
        id: t.id, status: t.status, platform: t.platform, attempts: t.attempt_count,
        next_attempt_at: t.next_attempt_at, external_permalink: t.external_permalink,
        last_error: t.last_error,
      },
      post,
      account,
      prepared_media: prepared?.[0] ?? null,
      recent_attempts: attempts ?? [],
    });
  }

  if (body.connection_id) {
    const { data: conn } = await admin.from("meta_connections").select("id, status, meta_display_name, granted_scopes, declined_scopes, last_validated_at, token_expires_at, allow_team_admin_publishing").eq("id", body.connection_id).maybeSingle();
    const { data: accs } = await admin.from("meta_accounts").select("id, platform, account_name, status, can_publish, is_selected, tasks, last_validated_at").eq("connection_id", body.connection_id);
    return json(200, { connection: conn, accounts: accs ?? [] });
  }

  return json(400, { error: "Provide target_id or connection_id" });
});
