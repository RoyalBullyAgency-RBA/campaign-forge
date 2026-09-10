import { createClient } from "https://esm.sh/@supabase/supabase-js@2.57.4";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
};

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });

  try {
    const authHeader = req.headers.get("Authorization");
    if (!authHeader?.startsWith("Bearer ")) return json({ error: "Unauthorized" }, 401);

    const SUPABASE_URL = Deno.env.get("SUPABASE_URL")!;
    const SERVICE_KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
    const ANON_KEY = Deno.env.get("SUPABASE_ANON_KEY")!;

    // Verify JWT
    const userClient = createClient(SUPABASE_URL, ANON_KEY, {
      global: { headers: { Authorization: authHeader } },
    });
    const jwt = authHeader.replace("Bearer ", "");
    const { data: claims, error: claimsErr } = await userClient.auth.getClaims(jwt);
    if (claimsErr || !claims?.claims) return json({ error: "Unauthorized" }, 401);
    const userId = claims.claims.sub as string;

    const { team_id } = await req.json().catch(() => ({}));
    if (!team_id) return json({ error: "team_id is required" }, 400);

    const admin = createClient(SUPABASE_URL, SERVICE_KEY);

    // Verify the requester is the owner or an active admin of the team
    const { data: team, error: teamErr } = await admin
      .from("teams")
      .select("id, name, owner_id, max_members")
      .eq("id", team_id)
      .maybeSingle();
    if (teamErr) return json({ error: teamErr.message }, 500);
    if (!team) return json({ error: "Team not found." }, 404);

    let canManage = team.owner_id === userId;
    if (!canManage) {
      const { data: adminMember } = await admin
        .from("team_members")
        .select("id")
        .eq("team_id", team_id)
        .eq("user_id", userId)
        .eq("status", "active")
        .eq("role", "admin")
        .maybeSingle();
      canManage = !!adminMember;
    }
    if (!canManage) return json({ error: "Not authorized to create invite links for this team." }, 403);

    // Reuse an existing unexpired generic invite if one already exists
    const { data: existing } = await admin
      .from("team_invitations")
      .select("token, expires_at")
      .eq("team_id", team_id)
      .is("email", null)
      .eq("status", "pending")
      .gt("expires_at", new Date().toISOString())
      .order("created_at", { ascending: false })
      .limit(1)
      .maybeSingle();

    let inviteToken: string;
    if (existing) {
      inviteToken = existing.token as string;
    } else {
      inviteToken = crypto.randomUUID();
      const expiresAt = new Date(Date.now() + 30 * 24 * 60 * 60 * 1000).toISOString();
      const { error: insertErr } = await admin.from("team_invitations").insert({
        team_id,
        email: null,
        token: inviteToken,
        invited_by: userId,
        status: "pending",
        expires_at: expiresAt,
      });
      if (insertErr) return json({ error: insertErr.message }, 500);
    }

    const siteUrl = Deno.env.get("SITE_URL") || req.headers.get("origin") || "";
    const invite_url = `${siteUrl}/accept-invite?token=${inviteToken}`;

    return json({ success: true, invite_url, token: inviteToken });
  } catch (err: any) {
    console.error("create-team-invite-link error:", err);
    return json({ error: err?.message ?? "Internal error" }, 500);
  }
});
