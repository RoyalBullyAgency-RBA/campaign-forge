// meta-deauthorize: Meta's Deauthorization Callback.
// verify_jwt=false; body arrives as `signed_request=...` form or JSON.
// Idempotent: repeated calls for the same Meta user return success only when
// every local credential is verified deleted.

import { createClient } from "https://esm.sh/@supabase/supabase-js@2.49.4";
import { verifySignedRequest } from "../_shared/metaSignedRequest.ts";
import { performDisconnectForMetaUser } from "../_shared/metaDisconnect.ts";

async function readSignedRequest(req: Request): Promise<string | null> {
  const ct = req.headers.get("content-type") ?? "";
  try {
    if (ct.includes("application/x-www-form-urlencoded")) {
      const text = await req.text();
      return new URLSearchParams(text).get("signed_request");
    }
    if (ct.includes("application/json")) {
      const body = await req.json();
      return body?.signed_request ?? null;
    }
    if (ct.includes("multipart/form-data")) {
      const fd = await req.formData();
      const v = fd.get("signed_request");
      return typeof v === "string" ? v : null;
    }
    const text = await req.text();
    return new URLSearchParams(text).get("signed_request");
  } catch {
    return null;
  }
}

Deno.serve(async (req) => {
  if (req.method !== "POST") return new Response("Method not allowed", { status: 405 });

  const appSecret = Deno.env.get("META_APP_SECRET") ?? "";
  if (!appSecret) {
    console.error("meta-deauthorize: META_APP_SECRET missing");
    return new Response("Server misconfigured", { status: 500 });
  }
  const signed = await readSignedRequest(req);
  if (!signed) return new Response("Bad Request", { status: 400 });

  const verified = await verifySignedRequest(signed, appSecret);
  if (!verified.ok || !verified.payload?.user_id) {
    console.error("meta-deauthorize: signature check failed", verified.reason);
    return new Response("Invalid signature", { status: 400 });
  }

  const metaUserId = String(verified.payload.user_id);
  const SUPABASE_URL = Deno.env.get("SUPABASE_URL")!;
  const SERVICE = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
  const admin = createClient(SUPABASE_URL, SERVICE);

  const allOk = await performDisconnectForMetaUser(admin, metaUserId);
  if (!allOk) {
    // Do NOT report success — Meta will retry, and that is what we want.
    return new Response(JSON.stringify({ success: false }), {
      status: 500,
      headers: { "Content-Type": "application/json" },
    });
  }

  return new Response(JSON.stringify({ success: true }), {
    status: 200,
    headers: { "Content-Type": "application/json" },
  });
});
