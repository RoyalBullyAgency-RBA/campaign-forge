// Internal worker: scheduled People Cloner reconciliation.
//
// Called hourly by pg_cron and on demand by the connection function. It
// re-validates every usable connection against the provider and records
// authoritative revocations, then finishes any outstanding cleanup.

import { createClient } from "https://esm.sh/@supabase/supabase-js@2.49.4";
import { corsHeaders } from "../_shared/utils.ts";
import { assertInternalAuth } from "../_shared/internalAuth.ts";
import { createHttpAdapter } from "../_shared/peopleClonerAdapter.ts";
import { decryptCredential, requireEncryptionKey } from "../_shared/peopleClonerCrypto.ts";
import { reconcileAll } from "../_shared/peopleClonerReconcile.ts";
import { runRevocationCleanup } from "../_shared/peopleProfileRevocation.ts";

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { headers: corsHeaders });

  const denied = assertInternalAuth(req);
  if (denied) return denied;

  const admin = createClient(
    Deno.env.get("SUPABASE_URL")!,
    Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!,
  );
  const baseUrl = Deno.env.get("PEOPLE_CLONER_BASE_URL") ?? "";

  let key: string;
  try {
    key = requireEncryptionKey();
  } catch {
    return new Response(JSON.stringify({ error: "not_configured" }), {
      status: 503,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  }
  if (!baseUrl) {
    return new Response(JSON.stringify({ error: "not_configured" }), {
      status: 503,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  }

  try {
    const reconcile = await reconcileAll(admin, async (connectionId) => {
      const { data } = await admin
        .from("people_profile_connection_secrets")
        .select("credential_ciphertext, credential_iv")
        .eq("connection_id", connectionId)
        .maybeSingle();
      if (!data) return null;
      try {
        const token = await decryptCredential(
          data.credential_ciphertext as string,
          data.credential_iv as string,
          key,
        );
        return createHttpAdapter({ baseUrl, token });
      } catch {
        return null;
      }
    });

    const cleanup = await runRevocationCleanup(admin);
    const summary = { reconcile: { ...reconcile, results: undefined }, cleanup };
    console.log("[people-cloner-reconcile]", JSON.stringify(summary));

    return new Response(JSON.stringify({ reconcile, cleanup }), {
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  } catch (e) {
    console.error("[people-cloner-reconcile] failed", e instanceof Error ? e.message : "error");
    return new Response(JSON.stringify({ error: "Reconciliation failed" }), {
      status: 500,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  }
});
