// People Cloner webhook receiver (contract v1).
//
// STATUS: NOT OPERATIONAL. It stays disabled (503) until
// PEOPLE_CLONER_WEBHOOK_SECRET is configured here AND People Cloner ships the
// matching sender. Scheduled reconciliation and just-in-time validation remain
// the required recovery paths regardless.
//
// See docs/PEOPLE_CLONER_WEBHOOK.md for the full contract.

import { createClient } from "https://esm.sh/@supabase/supabase-js@2.49.4";
import { corsHeaders } from "../_shared/utils.ts";
import { verifyWebhook } from "../_shared/peopleClonerWebhookAuth.ts";
import { runRevocationCleanup } from "../_shared/peopleProfileRevocation.ts";

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function json(data: unknown, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { headers: corsHeaders });
  if (req.method !== "POST") return json({ error: "Method not allowed" }, 405);

  const raw = await req.text();
  const verdict = await verifyWebhook(
    req.headers,
    raw,
    Deno.env.get("PEOPLE_CLONER_WEBHOOK_SECRET") || undefined,
  );
  if (!verdict.ok) {
    console.log("[people-cloner-webhook] rejected", JSON.stringify({ code: verdict.code }));
    return json({ error: verdict.code }, verdict.status);
  }

  let payload: Record<string, unknown>;
  try {
    payload = JSON.parse(raw);
  } catch {
    return json({ error: "invalid_json" }, 400);
  }

  const type = String(payload.type ?? "");
  const personId = String(payload.external_person_id ?? "");
  const teamToken = String(payload.token_prefix ?? "");

  if (type !== "person.access_revoked" && type !== "connection.revoked") {
    // Unknown types are acknowledged so the sender does not retry forever.
    return json({ ok: true, ignored: true });
  }

  const admin = createClient(
    Deno.env.get("SUPABASE_URL")!,
    Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!,
  );

  // Resolve the connection from the person (or the token prefix for
  // connection-level events). A webhook can never name a connection directly.
  let connectionId: string | null = null;
  if (UUID_RE.test(personId)) {
    const { data } = await admin
      .from("people_profiles")
      .select("connection_id")
      .eq("external_person_id", personId)
      .maybeSingle();
    connectionId = (data?.connection_id as string) ?? null;
  } else if (teamToken) {
    const { data } = await admin
      .from("people_profile_connections")
      .select("id")
      .eq("token_prefix", teamToken)
      .maybeSingle();
    connectionId = (data?.id as string) ?? null;
  }

  if (!connectionId) return json({ ok: true, ignored: true });

  const { error } = await admin.rpc("people_profile_record_revocations", {
    p_connection_id: connectionId,
    p_person_ids: UUID_RE.test(personId) ? [personId] : [],
    p_trigger: "webhook",
    p_connection_revoked: type === "connection.revoked",
    p_event_key: `webhook:${verdict.eventId}`,
  });
  if (error) return json({ error: "processing_failed" }, 500);

  const cleanup = await runRevocationCleanup(admin);
  console.log(
    "[people-cloner-webhook] processed",
    JSON.stringify({ type, connection_id: connectionId, cleanup }),
  );
  return json({ ok: true });
});
