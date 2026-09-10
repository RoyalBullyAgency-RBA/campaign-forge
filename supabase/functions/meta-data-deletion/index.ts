// meta-data-deletion: Meta Data Deletion Callback.
// Verifies signed_request, removes Meta-derived data, returns { url, confirmation_code }.
// The confirmation_code is only marked "completed" iff local credentials were
// verifiably removed.

import { createClient } from "https://esm.sh/@supabase/supabase-js@2.49.4";
import { verifySignedRequest } from "../_shared/metaSignedRequest.ts";
import { performDisconnectForMetaUser } from "../_shared/metaDisconnect.ts";

async function readSignedRequest(req: Request): Promise<string | null> {
  const ct = req.headers.get("content-type") ?? "";
  try {
    if (ct.includes("application/x-www-form-urlencoded")) {
      const t = await req.text();
      return new URLSearchParams(t).get("signed_request");
    }
    if (ct.includes("application/json")) {
      const b = await req.json();
      return b?.signed_request ?? null;
    }
    if (ct.includes("multipart/form-data")) {
      const fd = await req.formData();
      const v = fd.get("signed_request");
      return typeof v === "string" ? v : null;
    }
    return new URLSearchParams(await req.text()).get("signed_request");
  } catch {
    return null;
  }
}

function randomConfirmationCode(): string {
  const buf = crypto.getRandomValues(new Uint8Array(24));
  let s = "";
  for (const b of buf) s += b.toString(16).padStart(2, "0");
  return s;
}

async function sha256Hex(s: string): Promise<string> {
  const buf = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(s));
  return Array.from(new Uint8Array(buf))
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}

Deno.serve(async (req) => {
  if (req.method !== "POST") return new Response("Method not allowed", { status: 405 });

  const appSecret = Deno.env.get("META_APP_SECRET") ?? "";
  const appUrl = Deno.env.get("APP_URL") ?? "";
  if (!appSecret || !appUrl) {
    console.error("meta-data-deletion: missing META_APP_SECRET or APP_URL");
    return new Response("Server misconfigured", { status: 500 });
  }

  const signed = await readSignedRequest(req);
  if (!signed) return new Response("Bad Request", { status: 400 });

  const verified = await verifySignedRequest(signed, appSecret);
  if (!verified.ok || !verified.payload?.user_id) {
    return new Response("Invalid signature", { status: 400 });
  }

  const metaUserId = String(verified.payload.user_id);
  const SUPABASE_URL = Deno.env.get("SUPABASE_URL")!;
  const SERVICE = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
  const admin = createClient(SUPABASE_URL, SERVICE);

  const confirmation = randomConfirmationCode();
  const confirmationHash = await sha256Hex(confirmation);

  const { data: reqRow, error: insErr } = await admin
    .from("meta_data_deletion_requests")
    .insert({
      confirmation_code_hash: confirmationHash,
      meta_user_id: metaUserId,
      status: "processing",
    })
    .select("id")
    .single();
  if (insErr || !reqRow) {
    console.error("data-deletion: request insert failed", insErr?.message);
    return new Response("Server error", { status: 500 });
  }

  const nowIso = new Date().toISOString();
  const allOk = await performDisconnectForMetaUser(admin, metaUserId);

  if (allOk) {
    const { error: updErr } = await admin
      .from("meta_data_deletion_requests")
      .update({ status: "completed", completed_at: nowIso })
      .eq("id", reqRow.id);
    if (updErr) {
      console.error("data-deletion: mark complete failed", updErr.message);
      // Fall through to failure path below.
    } else {
      const statusUrl = `${appUrl}/data-deletion?code=${encodeURIComponent(confirmation)}`;
      return new Response(
        JSON.stringify({ url: statusUrl, confirmation_code: confirmation }),
        { status: 200, headers: { "Content-Type": "application/json" } },
      );
    }
  }

  // Any failure path — mark failed, but STILL return a status URL so the user
  // can poll. Do not claim success.
  await admin
    .from("meta_data_deletion_requests")
    .update({ status: "failed", error_message: "Processing error" })
    .eq("id", reqRow.id);

  const statusUrl = `${appUrl}/data-deletion?code=${encodeURIComponent(confirmation)}`;
  return new Response(
    JSON.stringify({ url: statusUrl, confirmation_code: confirmation }),
    { status: 500, headers: { "Content-Type": "application/json" } },
  );
});
