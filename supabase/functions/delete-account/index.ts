import { createClient } from "https://esm.sh/@supabase/supabase-js@2.49.4";
import { performDisconnectForAppUser } from "../_shared/metaDisconnect.ts";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers":
    "authorization, x-client-info, apikey, content-type, x-supabase-client-platform, x-supabase-client-platform-version, x-supabase-client-runtime, x-supabase-client-runtime-version",
};

function json(status: number, body: unknown) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { headers: corsHeaders });

  try {
    const authHeader = req.headers.get("Authorization");
    if (!authHeader?.startsWith("Bearer ")) return json(401, { error: "Unauthorized" });

    const SUPABASE_URL = Deno.env.get("SUPABASE_URL")!;
    const SERVICE_ROLE_KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
    const ANON_KEY = Deno.env.get("SUPABASE_ANON_KEY")!;

    const userClient = createClient(SUPABASE_URL, ANON_KEY, {
      global: { headers: { Authorization: authHeader } },
    });
    const token = authHeader.replace("Bearer ", "");
    const { data: claimsData, error: claimsError } = await userClient.auth.getClaims(token);
    if (claimsError || !claimsData?.claims?.sub) {
      return json(401, { error: "Unauthorized" });
    }

    const userId = claimsData.claims.sub as string;
    const adminClient = createClient(SUPABASE_URL, SERVICE_ROLE_KEY);

    // 1. Purge every Meta credential for this app user BEFORE deleting the auth
    //    user. Local credential wipe is mandatory; upstream revoke is best-effort
    //    inside performDisconnect. If ANY connection fails to wipe locally, we
    //    abort so we never leave orphaned ciphertext behind.
    const allOk = await performDisconnectForAppUser(adminClient, userId);
    if (!allOk) {
      return json(500, {
        error: "Could not remove connected Meta credentials. Please try again.",
      });
    }

    // 2. Delete the auth user. Cascading FK constraints on profiles -> auth.users
    //    clean up related rows.
    const { error: deleteError } = await adminClient.auth.admin.deleteUser(userId);
    if (deleteError) {
      console.error("delete-account error:", deleteError.message);
      return json(500, { error: deleteError.message });
    }

    return json(200, { success: true });
  } catch (e) {
    console.error("delete-account exception:", e instanceof Error ? e.message : "unknown");
    return json(500, { error: "Unexpected error" });
  }
});
