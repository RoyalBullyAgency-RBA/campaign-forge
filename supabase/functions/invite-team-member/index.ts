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

    // 1) Verify user JWT
    const userClient = createClient(SUPABASE_URL, ANON_KEY, {
      global: { headers: { Authorization: authHeader } },
    });
    const token = authHeader.replace("Bearer ", "");
    const { data: claims, error: claimsErr } = await userClient.auth.getClaims(token);
    if (claimsErr || !claims?.claims) return json({ error: "Unauthorized" }, 401);
    const userId = claims.claims.sub as string;

    const { team_id, email } = await req.json().catch(() => ({}));
    if (!team_id || !email) return json({ error: "team_id and email are required" }, 400);
    const normalizedEmail = String(email).trim().toLowerCase();

    // 2) Service-role client
    const admin = createClient(SUPABASE_URL, SERVICE_KEY);

    // 3) Verify owner or active team admin
    const { data: team, error: teamErr } = await admin
      .from("teams")
      .select("id, name, max_members, owner_id")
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
    if (!canManage) return json({ error: "Not authorized to invite to this team." }, 403);

    // 4) Check team capacity
    const { count: memberCount } = await admin
      .from("team_members")
      .select("*", { count: "exact", head: true })
      .eq("team_id", team_id)
      .eq("status", "active");
    if ((memberCount ?? 0) >= team.max_members) {
      return json({ error: "Team is full." }, 400);
    }

    // 5) Pending invite check
    const { data: pending } = await admin
      .from("team_invitations")
      .select("id")
      .eq("team_id", team_id)
      .eq("email", normalizedEmail)
      .eq("status", "pending")
      .maybeSingle();
    if (pending) return json({ error: "An invitation to this email is already pending." }, 400);

    // 6) Already a member?
    const { data: existingProfile } = await admin
      .from("profiles")
      .select("id, full_name")
      .eq("email", normalizedEmail)
      .maybeSingle();
    if (existingProfile) {
      const { data: existingMember } = await admin
        .from("team_members")
        .select("id")
        .eq("team_id", team_id)
        .eq("user_id", existingProfile.id)
        .eq("status", "active")
        .maybeSingle();
      if (existingMember) return json({ error: "This person is already a member." }, 400);
    }

    // 7) Insert invitation
    const inviteToken = crypto.randomUUID();
    const expiresAt = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString();
    const { error: insertErr } = await admin.from("team_invitations").insert({
      team_id,
      email: normalizedEmail,
      token: inviteToken,
      invited_by: userId,
      status: "pending",
      expires_at: expiresAt,
    });
    if (insertErr) return json({ error: insertErr.message }, 500);

    // 8) Notify existing user (if any)
    const { data: inviterProfile } = await admin
      .from("profiles")
      .select("full_name, email")
      .eq("id", userId)
      .maybeSingle();
    const inviterName = inviterProfile?.full_name || inviterProfile?.email || "Someone";

    if (existingProfile) {
      await admin.from("notifications").insert({
        user_id: existingProfile.id,
        type: "team_invitation",
        title: "Team Invitation",
        message: `${inviterName} invited you to join ${team.name}`,
        data: { team_id, token: inviteToken },
      });
    }

    // 9) Build invite URL
    const siteUrl = Deno.env.get("SITE_URL") || req.headers.get("origin") || "";
    const invite_url = `${siteUrl}/accept-invite?token=${inviteToken}`;

    return json({ success: true, invite_url, token: inviteToken });
  } catch (err: any) {
    console.error("invite-team-member error:", err);
    return json({ error: err?.message ?? "Internal error" }, 500);
  }
});
