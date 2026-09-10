// meta-connection-refresh: re-validates permissions and account metadata.
// Never returns tokens. Requires connection MANAGE authority (owner, team
// owner, or team admin when allow_team_admin_publishing is true) — active
// team members are read-only and cannot invoke refresh.

import { createClient } from "https://esm.sh/@supabase/supabase-js@2.49.4";
import { getMetaConfig, REQUIRED_META_SCOPES } from "../_shared/metaConfig.ts";
import { decryptToken } from "../_shared/metaCrypto.ts";
import {
  fetchAccounts,
  fetchInstagramAccount,
  fetchPermissions,
  pageHasPublishTask,
} from "../_shared/metaApi.ts";
import { canManageConnection, loadConnection } from "../_shared/metaAuthorization.ts";

const APP_ORIGIN = Deno.env.get("APP_URL") ?? "*";
const corsHeaders = {
  "Access-Control-Allow-Origin": APP_ORIGIN,
  "Vary": "Origin",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

function json(data: unknown, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });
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

    let body: { connection_id?: string } = {};
    try { body = await req.json(); } catch { /* required */ }
    if (!body.connection_id) return json({ error: "connection_id required" }, 400);

    const admin = createClient(SUPABASE_URL, SERVICE);
    const conn = await loadConnection(admin, body.connection_id);
    if (!conn) return json({ error: "Not found" }, 404);
    if (!(await canManageConnection(admin, userId, conn))) {
      return json({ error: "Only the connection owner can refresh." }, 403);
    }

    const cfg = getMetaConfig();

    // Load and decrypt user token
    const { data: userCred, error: credErr } = await admin
      .from("meta_credentials")
      .select("token_ciphertext, token_iv")
      .eq("connection_id", conn.id)
      .eq("credential_kind", "facebook_user")
      .is("meta_account_id", null)
      .maybeSingle();
    if (credErr) return json({ error: "Credential lookup failed" }, 500);
    if (!userCred) return json({ error: "Credentials missing; please reconnect" }, 409);

    let userToken: string;
    try {
      userToken = await decryptToken(
        userCred.token_ciphertext,
        userCred.token_iv,
        cfg.encryptionKeyB64,
      );
    } catch (e) {
      console.error("refresh: decrypt failed", e instanceof Error ? e.message : "unknown");
      return json({ error: "Credential unreadable; please reconnect" }, 409);
    }

    // Refresh permissions
    const permRes = await fetchPermissions(cfg, userToken);
    if (!permRes.ok) {
      await admin
        .from("meta_connections")
        .update({
          status: "reconnect_required",
          last_validated_at: new Date().toISOString(),
        })
        .eq("id", conn.id);
      return json(
        { error: "Meta rejected the credential", reconnect_required: true },
        200,
      );
    }
    const granted: string[] = [];
    const declined: string[] = [];
    for (const p of permRes.data?.data ?? []) {
      (p.status === "granted" ? granted : declined).push(p.permission);
    }
    const missingRequired = REQUIRED_META_SCOPES.filter((s) => !granted.includes(s));
    const reconnectRequired = missingRequired.length > 0;

    // Refresh accounts
    const accountsRes = await fetchAccounts(cfg, userToken);
    const nowIso = new Date().toISOString();

    await admin
      .from("meta_connections")
      .update({
        granted_scopes: granted,
        declined_scopes: declined,
        status: reconnectRequired ? "reconnect_required" : "active",
        last_validated_at: nowIso,
      })
      .eq("id", conn.id);

    if (accountsRes.ok) {
      const pages = accountsRes.data?.data ?? [];
      const seen = new Set<string>();
      for (const page of pages) {
        const canPub = pageHasPublishTask(page.tasks) && !reconnectRequired;
        const pageUpdate = {
          account_name: page.name,
          profile_picture_url: page.picture?.data?.url ?? null,
          tasks: page.tasks ?? [],
          can_publish: canPub,
          status: "active",
          last_validated_at: nowIso,
        };
        const { data: fbRow } = await admin
          .from("meta_accounts")
          .update(pageUpdate)
          .eq("connection_id", conn.id)
          .eq("platform", "facebook_page")
          .eq("external_account_id", page.id)
          .select("id")
          .maybeSingle();
        if (fbRow?.id) seen.add(fbRow.id);

        const igId = page.instagram_business_account?.id;
        if (igId) {
          const igRes = await fetchInstagramAccount(cfg, igId, page.access_token);
          const igName = igRes.ok
            ? (igRes.data?.name ?? igRes.data?.username ?? "Instagram")
            : "Instagram";
          const igUpdate = {
            account_name: igName,
            username: igRes.ok ? (igRes.data?.username ?? null) : null,
            profile_picture_url: igRes.ok ? (igRes.data?.profile_picture_url ?? null) : null,
            tasks: page.tasks ?? [],
            can_publish: canPub,
            status: "active",
            last_validated_at: nowIso,
          };
          const { data: igRow } = await admin
            .from("meta_accounts")
            .update(igUpdate)
            .eq("connection_id", conn.id)
            .eq("platform", "instagram")
            .eq("external_account_id", igId)
            .select("id")
            .maybeSingle();
          if (igRow?.id) seen.add(igRow.id);
        }
      }
      if (seen.size > 0) {
        const idsList = Array.from(seen);
        await admin
          .from("meta_accounts")
          .update({
            status: "revoked",
            can_publish: false,
            is_selected: false,
            last_validated_at: nowIso,
          })
          .eq("connection_id", conn.id)
          .not("id", "in", `(${idsList.map((id) => `"${id}"`).join(",")})`);
      }
    }

    return json({ ok: true, reconnect_required: reconnectRequired });
  } catch (e) {
    console.error("meta-connection-refresh: exception", e instanceof Error ? e.message : "unknown");
    return json({ error: "Refresh failed" }, 500);
  }
});
