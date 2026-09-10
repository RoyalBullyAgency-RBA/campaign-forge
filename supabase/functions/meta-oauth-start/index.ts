// meta-oauth-start: authenticated user initiates a Meta Login for Business flow.
// Returns { authorization_url } for the frontend to top-level redirect to.

import { createClient } from "https://esm.sh/@supabase/supabase-js@2.49.4";
import { getMetaConfig, oauthAuthorizeUrl, sanitizeReturnPath } from "../_shared/metaConfig.ts";
import { canStartConnection } from "../_shared/metaAuthorization.ts";

const APP_ORIGIN = Deno.env.get("APP_URL") ?? "*";
const corsHeaders = {
  "Access-Control-Allow-Origin": APP_ORIGIN,
  "Vary": "Origin",
  "Access-Control-Allow-Headers":
    "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

function json(data: unknown, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });
}

function randomStateB64Url(bytes = 32): string {
  const buf = crypto.getRandomValues(new Uint8Array(bytes));
  let s = "";
  for (const b of buf) s += String.fromCharCode(b);
  return btoa(s).replace(/=+$/, "").replace(/\+/g, "-").replace(/\//g, "_");
}

async function sha256HexOf(input: string): Promise<string> {
  const buf = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(input));
  return Array.from(new Uint8Array(buf)).map((b) => b.toString(16).padStart(2, "0")).join("");
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { headers: corsHeaders });
  if (req.method !== "POST") return json({ error: "Method not allowed" }, 405);

  try {
    const authHeader = req.headers.get("Authorization") ?? "";
    if (!authHeader.startsWith("Bearer ")) return json({ error: "Unauthorized" }, 401);

    const SUPABASE_URL = Deno.env.get("SUPABASE_URL")!;
    const ANON = Deno.env.get("SUPABASE_ANON_KEY")!;
    const SERVICE = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;

    const userClient = createClient(SUPABASE_URL, ANON, {
      global: { headers: { Authorization: authHeader } },
    });
    const token = authHeader.slice("Bearer ".length);
    const { data: claims, error: cErr } = await userClient.auth.getClaims(token);
    if (cErr || !claims?.claims?.sub) return json({ error: "Unauthorized" }, 401);
    const userId = claims.claims.sub as string;

    let body: { team_id?: string | null; return_path?: string } = {};
    try { body = await req.json(); } catch { /* body optional */ }

    const teamId = body.team_id ?? null;
    const returnPath = sanitizeReturnPath(body.return_path);

    const admin = createClient(SUPABASE_URL, SERVICE);

    if (teamId !== null) {
      const allowed = await canStartConnection(admin, userId, teamId);
      if (!allowed) return json({ error: "Only the team owner can connect Meta for a team workspace" }, 403);
    }

    const cfg = getMetaConfig();

    const stateRaw = randomStateB64Url(32);
    const stateHash = await sha256HexOf(stateRaw);
    const expiresAt = new Date(Date.now() + 10 * 60 * 1000).toISOString();

    const { error: insErr } = await admin.from("meta_oauth_states").insert({
      state_hash: stateHash,
      user_id: userId,
      team_id: teamId,
      return_path: returnPath,
      expires_at: expiresAt,
    });
    if (insErr) {
      console.error("oauth-start: state insert failed", insErr.message);
      return json({ error: "Could not start Meta connection. Please try again." }, 500);
    }

    const url = oauthAuthorizeUrl(cfg, stateRaw);
    return json({ authorization_url: url });
  } catch (e) {
    console.error("meta-oauth-start: exception", e instanceof Error ? e.message : "unknown");
    return json({ error: "Meta connection is not configured. Contact support." }, 500);
  }
});
