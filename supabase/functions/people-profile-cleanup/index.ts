// Internal worker: finishes outstanding People Profile revocation cleanups.
// Safe to call repeatedly; it resumes anything left incomplete.

import { createClient } from "https://esm.sh/@supabase/supabase-js@2.49.4";
import { corsHeaders } from "../_shared/utils.ts";
import { assertInternalAuth } from "../_shared/internalAuth.ts";
import { runRevocationCleanup } from "../_shared/peopleProfileRevocation.ts";

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { headers: corsHeaders });

  const denied = assertInternalAuth(req);
  if (denied) return denied;

  const admin = createClient(
    Deno.env.get("SUPABASE_URL")!,
    Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!,
  );

  try {
    const result = await runRevocationCleanup(admin);
    console.log("[people-profile-cleanup]", JSON.stringify(result));
    return new Response(JSON.stringify(result), {
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  } catch (e) {
    console.error("[people-profile-cleanup] failed", e instanceof Error ? e.message : "error");
    return new Response(JSON.stringify({ error: "Cleanup failed" }), {
      status: 500,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  }
});
