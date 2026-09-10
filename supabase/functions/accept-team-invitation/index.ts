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

    // 1) Verify JWT
    const userClient = createClient(SUPABASE_URL, ANON_KEY, {
      global: { headers: { Authorization: authHeader } },
    });
    const jwt = authHeader.replace("Bearer ", "");
    const { data: claims, error: claimsErr } = await userClient.auth.getClaims(jwt);
    if (claimsErr || !claims?.claims) return json({ error: "Unauthorized" }, 401);
    const userId = claims.claims.sub as string;
    const userEmail = String(claims.claims.email || "").toLowerCase();

    const { token } = await req.json().catch(() => ({}));
    if (!token) return json({ error: "token is required" }, 400);

    // 2) Service-role client
    const admin = createClient(SUPABASE_URL, SERVICE_KEY);

    // 3) Look up the invitation
    const { data: invitation, error: invErr } = await admin
      .from("team_invitations")
      .select("id, team_id, email, status, expires_at, invited_by, token")
      .eq("token", token)
      .maybeSingle();
    if (invErr) return json({ error: invErr.message }, 500);
    if (!invitation) return json({ error: "Invalid invitation link." }, 404);

    // 4) Validate
    if (invitation.status !== "pending") {
      return json({ error: "Invitation already used or cancelled." }, 400);
    }
    if (new Date(invitation.expires_at).getTime() < Date.now()) {
      await admin.from("team_invitations").update({ status: "expired" }).eq("token", token);
      return json({ error: "Invitation has expired." }, 400);
    }
    // Email-locked invitations must match. Generic invites (email = null) accept anyone.
    if (invitation.email && invitation.email.toLowerCase() !== userEmail) {
      return json({ error: "This invitation was sent to a different email address." }, 403);
    }

    // Lookup team
    const { data: team } = await admin
      .from("teams")
      .select("id, name, owner_id, max_members")
      .eq("id", invitation.team_id)
      .maybeSingle();
    if (!team) return json({ error: "Team no longer exists." }, 404);

    // 5) Capacity check
    const { count: memberCount } = await admin
      .from("team_members")
      .select("*", { count: "exact", head: true })
      .eq("team_id", team.id)
      .eq("status", "active");
    if ((memberCount ?? 0) >= team.max_members) {
      return json({ error: "Team is now full." }, 400);
    }

    // 6) Insert team_member
    const { error: insErr } = await admin.from("team_members").insert({
      team_id: team.id,
      user_id: userId,
      invited_by: invitation.invited_by,
      status: "active",
    });
    if (insErr && !String(insErr.message).includes("duplicate")) {
      return json({ error: insErr.message }, 500);
    }

    // 7) Mark invitation accepted (only for email-locked, single-use invites)
    if (invitation.email) {
      await admin.from("team_invitations").update({ status: "accepted" }).eq("token", token);
    }

    // 8) Set active_team_id if null
    const { data: profile } = await admin
      .from("profiles")
      .select("active_team_id, full_name, email")
      .eq("id", userId)
      .maybeSingle();
    if (profile && !profile.active_team_id) {
      await admin.from("profiles").update({ active_team_id: team.id }).eq("id", userId);
    }

    // 9) Notify owner
    const memberName = profile?.full_name || profile?.email || "A new member";
    await admin.from("notifications").insert({
      user_id: team.owner_id,
      type: "member_joined",
      title: "New Team Member",
      message: `${memberName} accepted your invitation and joined ${team.name}`,
      data: { team_id: team.id, member_id: userId },
    });

    return json({ success: true, team_id: team.id, team_name: team.name });
  } catch (err: any) {
    console.error("accept-team-invitation error:", err);
    return json({ error: err?.message ?? "Internal error" }, 500);
  }
});
