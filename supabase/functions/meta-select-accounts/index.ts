// meta-select-accounts: allow the connection manager to toggle destination selection.

import { createClient } from "https://esm.sh/@supabase/supabase-js@2.49.4";
import { canManageConnection, loadConnection } from "../_shared/metaAuthorization.ts";

const APP_ORIGIN = Deno.env.get("APP_URL") ?? "*";
const corsHeaders = {
  "Access-Control-Allow-Origin": APP_ORIGIN,
  "Vary": "Origin",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
function json(d: unknown, s = 200) {
  return new Response(JSON.stringify(d), { status: s, headers: { ...corsHeaders, "Content-Type": "application/json" } });
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { headers: corsHeaders });
  if (req.method !== "POST") return json({ error: "Method not allowed" }, 405);

  const authHeader = req.headers.get("Authorization") ?? "";
  if (!authHeader.startsWith("Bearer ")) return json({ error: "Unauthorized" }, 401);

  const SUPABASE_URL = Deno.env.get("SUPABASE_URL")!;
  const ANON = Deno.env.get("SUPABASE_ANON_KEY")!;
  const SERVICE = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;

  const userClient = createClient(SUPABASE_URL, ANON, { global: { headers: { Authorization: authHeader } } });
  const token = authHeader.slice(7);
  const { data: claims } = await userClient.auth.getClaims(token);
  const userId = claims?.claims?.sub as string | undefined;
  if (!userId) return json({ error: "Unauthorized" }, 401);

  let body: {
    connection_id?: string;
    selections?: Array<{ account_id: string; is_selected: boolean }>;
    allow_team_admin_publishing?: boolean;
  } = {};
  try { body = await req.json(); } catch { /* body required */ }
  if (!body.connection_id) return json({ error: "connection_id required" }, 400);

  const admin = createClient(SUPABASE_URL, SERVICE);
  const conn = await loadConnection(admin, body.connection_id);
  if (!conn) return json({ error: "Not found" }, 404);
  if (!(await canManageConnection(admin, userId, conn))) return json({ error: "Forbidden" }, 403);

  // allow_team_admin_publishing is TEAM OWNER only per product spec.
  if (typeof body.allow_team_admin_publishing === "boolean" && conn.team_id) {
    const { data: team } = await admin.from("teams").select("owner_id").eq("id", conn.team_id).maybeSingle();
    if (!team || team.owner_id !== userId) return json({ error: "Only the team owner can change the admin-publishing flag" }, 403);
    await admin.from("meta_connections")
      .update({ allow_team_admin_publishing: body.allow_team_admin_publishing })
      .eq("id", conn.id);
  }

  if (Array.isArray(body.selections)) {
    // Load candidate account rows to enforce can_publish=true constraint on selection=true.
    const ids = body.selections.map((s) => s.account_id);
    const { data: rows, error: rErr } = await admin
      .from("meta_accounts")
      .select("id, can_publish, status")
      .eq("connection_id", conn.id)
      .in("id", ids);
    if (rErr) return json({ error: "Selection failed" }, 500);
    const rowMap = new Map((rows ?? []).map((r) => [r.id, r]));

    for (const s of body.selections) {
      const row = rowMap.get(s.account_id);
      if (!row) continue;
      if (s.is_selected && (!row.can_publish || row.status !== "active")) {
        return json({ error: "Cannot select an account without publish capability" }, 400);
      }
      await admin.from("meta_accounts")
        .update({ is_selected: s.is_selected })
        .eq("id", s.account_id)
        .eq("connection_id", conn.id);
    }
  }

  return json({ ok: true });
});
