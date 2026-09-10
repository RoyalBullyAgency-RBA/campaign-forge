// meta-disconnect: individual or team owner-initiated disconnect.
// Delegates the actual work to _shared/metaDisconnect.ts so that other
// entrypoints (delete-account, deauth, data-deletion) can reuse it without
// re-registering an HTTP handler.

import { createClient } from "https://esm.sh/@supabase/supabase-js@2.49.4";
import { canDisconnect, loadConnection } from "../_shared/metaAuthorization.ts";
import { performDisconnect } from "../_shared/metaDisconnect.ts";

const APP_ORIGIN = Deno.env.get("APP_URL") ?? "*";
const corsHeaders = {
  "Access-Control-Allow-Origin": APP_ORIGIN,
  "Vary": "Origin",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

function json(d: unknown, s = 200) {
  return new Response(JSON.stringify(d), {
    status: s,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { headers: corsHeaders });
  if (req.method !== "POST") return json({ error: "Method not allowed" }, 405);

  const authHeader = req.headers.get("Authorization") ?? "";
  if (!authHeader.startsWith("Bearer ")) return json({ error: "Unauthorized" }, 401);

  const SUPABASE_URL = Deno.env.get("SUPABASE_URL")!;
  const ANON = Deno.env.get("SUPABASE_ANON_KEY")!;
  const SERVICE = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;

  const userClient = createClient(SUPABASE_URL, ANON, {
    global: { headers: { Authorization: authHeader } },
  });
  const token = authHeader.slice(7);
  const { data: claims } = await userClient.auth.getClaims(token);
  const userId = claims?.claims?.sub as string | undefined;
  if (!userId) return json({ error: "Unauthorized" }, 401);

  let body: { connection_id?: string } = {};
  try { body = await req.json(); } catch { /* required */ }
  if (!body.connection_id) return json({ error: "connection_id required" }, 400);

  const admin = createClient(SUPABASE_URL, SERVICE);
  const conn = await loadConnection(admin, body.connection_id);
  if (!conn) return json({ error: "Not found" }, 404);
  if (!(await canDisconnect(admin, userId, conn))) {
    return json({ error: "Only the owner or team owner can disconnect" }, 403);
  }

  const result = await performDisconnect(admin, conn.id);
  if (!result.ok) {
    console.error("[meta-disconnect] failure", result.error);
    return json({ error: "Disconnect could not be completed. Please retry." }, 500);
  }
  return json({ ok: true, upstream_revoked: result.upstream_revoked });
});
