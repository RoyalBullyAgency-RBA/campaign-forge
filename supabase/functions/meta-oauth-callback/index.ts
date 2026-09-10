// meta-oauth-callback: Meta redirects the browser here after user consent.
// verify_jwt=false because Meta does not carry the user's Supabase JWT.
// The OAuth `state` we minted at start is validated for authenticity and
// consumed atomically via the service-role-only RPC public.consume_meta_oauth_state.

import { createClient } from "https://esm.sh/@supabase/supabase-js@2.49.4";
import {
  getMetaConfig,
  REQUIRED_META_SCOPES,
  sanitizeReturnPath,
} from "../_shared/metaConfig.ts";
import { encryptToken } from "../_shared/metaCrypto.ts";
import {
  exchangeCodeForToken,
  exchangeForLongLivedUserToken,
  fetchAccounts,
  fetchInstagramAccount,
  fetchMe,
  fetchPermissions,
  pageHasPublishTask,
} from "../_shared/metaApi.ts";

async function sha256Hex(input: string): Promise<string> {
  const buf = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(input));
  return Array.from(new Uint8Array(buf))
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}

function redirectTo(url: string) {
  return new Response(null, { status: 302, headers: { Location: url } });
}

Deno.serve(async (req) => {
  const url = new URL(req.url);

  let cfg;
  try {
    cfg = getMetaConfig();
  } catch (e) {
    console.error("meta-oauth-callback: config missing", e instanceof Error ? e.message : "unknown");
    return new Response("Meta integration not configured.", { status: 500 });
  }

  const failureUrl = (code: string, returnPath = "/settings") =>
    `${cfg.appUrl}${sanitizeReturnPath(returnPath)}?meta=${encodeURIComponent(code)}`;
  const successUrl = (connectionId: string, returnPath = "/settings") =>
    `${cfg.appUrl}${sanitizeReturnPath(returnPath)}?meta=connected&connection_id=${encodeURIComponent(connectionId)}`;

  const code = url.searchParams.get("code");
  const state = url.searchParams.get("state");
  const err = url.searchParams.get("error");

  if (err) return redirectTo(failureUrl(err === "access_denied" ? "denied" : "error"));
  if (!code || !state) return redirectTo(failureUrl("invalid_request"));

  const SUPABASE_URL = Deno.env.get("SUPABASE_URL")!;
  const SERVICE = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
  const admin = createClient(SUPABASE_URL, SERVICE);

  const stateHash = await sha256Hex(state);

  // ── ATOMIC single-use state consumption ────────────────────────────────
  // public.consume_meta_oauth_state does UPDATE ... RETURNING in ONE statement
  // and is granted only to service_role. Two concurrent callbacks racing on
  // the same state cannot both receive a row.
  const { data: consumedRows, error: consumeErr } = await admin.rpc(
    "consume_meta_oauth_state",
    { _state_hash: stateHash },
  );
  if (consumeErr) {
    console.error("oauth-callback: state consume rpc failed", consumeErr.message);
    return redirectTo(failureUrl("state_lock_failed"));
  }
  const stateRow = Array.isArray(consumedRows) ? consumedRows[0] : null;
  if (!stateRow) {
    // Either unknown state, replayed, or expired. We cannot know return_path.
    return redirectTo(failureUrl("state_invalid"));
  }

  const userId = stateRow.user_id as string;
  const teamId = (stateRow.team_id ?? null) as string | null;
  const returnPath = stateRow.return_path as string;

  // Revalidate team ownership at callback time — the user could have been
  // demoted or removed between /start and /callback.
  if (teamId) {
    const { data: team, error: teamErr } = await admin
      .from("teams")
      .select("owner_id")
      .eq("id", teamId)
      .maybeSingle();
    if (teamErr || !team) {
      console.error("oauth-callback: team lookup failed", teamErr?.message);
      return redirectTo(failureUrl("state_invalid", returnPath));
    }
    if (team.owner_id !== userId) {
      return redirectTo(failureUrl("not_team_owner", returnPath));
    }
  }

  // 1. Exchange code -> short token
  const codeRes = await exchangeCodeForToken(cfg, code);
  if (!codeRes.ok || !codeRes.data?.access_token) {
    console.error("oauth-callback: code exchange failed", codeRes.status, codeRes.errorCode);
    return redirectTo(failureUrl("token_exchange_failed", returnPath));
  }
  const shortToken = codeRes.data.access_token;

  // 2. Extend to long-lived user token
  const longRes = await exchangeForLongLivedUserToken(cfg, shortToken);
  const userToken = longRes.ok && longRes.data?.access_token
    ? longRes.data.access_token
    : shortToken;
  const userTokenExpiresAt = longRes.ok && longRes.data?.expires_in
    ? new Date(Date.now() + longRes.data.expires_in * 1000).toISOString()
    : null;

  // 3. Identify user & permissions
  const meRes = await fetchMe(cfg, userToken);
  if (!meRes.ok || !meRes.data?.id) {
    console.error("oauth-callback: /me failed", meRes.status, meRes.errorCode);
    return redirectTo(failureUrl("identity_failed", returnPath));
  }

  const permRes = await fetchPermissions(cfg, userToken);
  if (!permRes.ok) {
    console.error("oauth-callback: /me/permissions failed", permRes.status, permRes.errorCode);
    return redirectTo(failureUrl("permissions_failed", returnPath));
  }
  const grantedScopes: string[] = [];
  const declinedScopes: string[] = [];
  for (const p of permRes.data?.data ?? []) {
    if (p.status === "granted") grantedScopes.push(p.permission);
    else declinedScopes.push(p.permission);
  }
  const missingRequired = REQUIRED_META_SCOPES.filter((s) => !grantedScopes.includes(s));
  const reconnectRequired = missingRequired.length > 0;

  // 4. Discover Pages + linked Instagram
  const accountsRes = await fetchAccounts(cfg, userToken);
  if (!accountsRes.ok) {
    console.error("oauth-callback: /me/accounts failed", accountsRes.status, accountsRes.errorCode);
    return redirectTo(failureUrl("accounts_failed", returnPath));
  }

  // 5. Upsert meta_connection
  const nowIso = new Date().toISOString();
  const connectionPayload = {
    user_id: userId,
    team_id: teamId,
    meta_user_id: meRes.data.id,
    meta_display_name: meRes.data.name ?? null,
    granted_scopes: grantedScopes,
    declined_scopes: declinedScopes,
    status: reconnectRequired ? "reconnect_required" : "active",
    token_expires_at: userTokenExpiresAt,
    last_validated_at: nowIso,
    disconnected_at: null,
  };

  // Scope the lookup with `.is('team_id', null)` for individual connections;
  // an equality check against a NULL literal never matches in Postgres.
  let existingQuery = admin
    .from("meta_connections")
    .select("id")
    .eq("user_id", userId)
    .eq("meta_user_id", meRes.data.id)
    // Only allowed connection statuses. `'expired'` is not in the CHECK
    // constraint and must not be queried.
    .in("status", ["active", "reconnect_required"]);
  existingQuery = teamId
    ? existingQuery.eq("team_id", teamId)
    : existingQuery.is("team_id", null);
  const { data: existingConn, error: existingErr } = await existingQuery.maybeSingle();
  if (existingErr) {
    console.error("oauth-callback: conn lookup failed", existingErr.message);
    return redirectTo(failureUrl("save_failed", returnPath));
  }

  let connectionId: string;
  if (existingConn?.id) {
    connectionId = existingConn.id;
    const { error: updErr } = await admin
      .from("meta_connections")
      .update(connectionPayload)
      .eq("id", connectionId);
    if (updErr) {
      console.error("oauth-callback: conn update failed", updErr.message);
      return redirectTo(failureUrl("save_failed", returnPath));
    }
  } else {
    const { data: inserted, error: insErr } = await admin
      .from("meta_connections")
      .insert(connectionPayload)
      .select("id")
      .single();
    if (insErr || !inserted?.id) {
      console.error("oauth-callback: conn insert failed", insErr?.message);
      return redirectTo(failureUrl("save_failed", returnPath));
    }
    connectionId = inserted.id;
  }

  // 6. Encrypt + store user token (credential_kind = 'facebook_user')
  const encUser = await encryptToken(userToken, cfg.encryptionKeyB64);
  const { error: delUserCredErr } = await admin
    .from("meta_credentials")
    .delete()
    .eq("connection_id", connectionId)
    .eq("credential_kind", "facebook_user")
    .is("meta_account_id", null);
  if (delUserCredErr) {
    console.error("oauth-callback: stale user cred delete failed", delUserCredErr.message);
    return redirectTo(failureUrl("save_failed", returnPath));
  }
  const { error: credErr } = await admin.from("meta_credentials").insert({
    connection_id: connectionId,
    meta_account_id: null,
    credential_kind: "facebook_user",
    token_ciphertext: encUser.ciphertext,
    token_iv: encUser.iv,
    token_expires_at: userTokenExpiresAt,
    encryption_version: encUser.version,
  });
  if (credErr) {
    console.error("oauth-callback: user credential insert failed", credErr.message);
    return redirectTo(failureUrl("save_failed", returnPath));
  }

  // 7. Upsert each Page + linked IG account as a destination
  const pages = accountsRes.data?.data ?? [];
  const seenAccountIds = new Set<string>();

  for (const page of pages) {
    const canPublish = pageHasPublishTask(page.tasks) && !reconnectRequired;

    const pageRow = {
      connection_id: connectionId,
      platform: "facebook_page",
      external_account_id: page.id,
      facebook_page_id: page.id,
      instagram_user_id: null as string | null,
      account_name: page.name,
      username: null as string | null,
      account_type: "page",
      profile_picture_url: page.picture?.data?.url ?? null,
      tasks: page.tasks ?? [],
      can_publish: canPublish,
      status: "active",
      last_validated_at: nowIso,
    };

    const { data: existingPage, error: existPageErr } = await admin
      .from("meta_accounts")
      .select("id, is_selected")
      .eq("connection_id", connectionId)
      .eq("platform", "facebook_page")
      .eq("external_account_id", page.id)
      .maybeSingle();
    if (existPageErr) {
      console.error("oauth-callback: page lookup failed", existPageErr.message);
      return redirectTo(failureUrl("save_failed", returnPath));
    }

    let pageAccountId: string;
    if (existingPage?.id) {
      pageAccountId = existingPage.id;
      const { error: pageUpdErr } = await admin
        .from("meta_accounts")
        .update(pageRow)
        .eq("id", pageAccountId);
      if (pageUpdErr) {
        console.error("oauth-callback: page update failed", pageUpdErr.message);
        return redirectTo(failureUrl("save_failed", returnPath));
      }
    } else {
      const { data: ins, error: pageInsErr } = await admin
        .from("meta_accounts")
        .insert({ ...pageRow, is_selected: false })
        .select("id")
        .single();
      if (pageInsErr || !ins) {
        console.error("oauth-callback: page insert failed", pageInsErr?.message);
        return redirectTo(failureUrl("save_failed", returnPath));
      }
      pageAccountId = ins.id;
    }
    seenAccountIds.add(pageAccountId);

    // Encrypt + store page token (credential_kind = 'facebook_page')
    const encPage = await encryptToken(page.access_token, cfg.encryptionKeyB64);
    const { error: delPageCredErr } = await admin
      .from("meta_credentials")
      .delete()
      .eq("connection_id", connectionId)
      .eq("meta_account_id", pageAccountId);
    if (delPageCredErr) {
      console.error("oauth-callback: stale page cred delete failed", delPageCredErr.message);
      return redirectTo(failureUrl("save_failed", returnPath));
    }
    const { error: pageCredErr } = await admin.from("meta_credentials").insert({
      connection_id: connectionId,
      meta_account_id: pageAccountId,
      credential_kind: "facebook_page",
      token_ciphertext: encPage.ciphertext,
      token_iv: encPage.iv,
      token_expires_at: null,
      encryption_version: encPage.version,
    });
    if (pageCredErr) {
      console.error("oauth-callback: page credential insert failed", pageCredErr.message);
      return redirectTo(failureUrl("save_failed", returnPath));
    }

    // Linked Instagram Professional account
    const igId = page.instagram_business_account?.id;
    if (igId) {
      const igRes = await fetchInstagramAccount(cfg, igId, page.access_token);
      const igName = igRes.ok
        ? (igRes.data?.name ?? igRes.data?.username ?? "Instagram")
        : "Instagram";
      const igUser = igRes.ok ? (igRes.data?.username ?? null) : null;
      const igPic = igRes.ok ? (igRes.data?.profile_picture_url ?? null) : null;

      const igRow = {
        connection_id: connectionId,
        platform: "instagram",
        external_account_id: igId,
        facebook_page_id: page.id,
        instagram_user_id: igId,
        account_name: igName,
        username: igUser,
        account_type: "business",
        profile_picture_url: igPic,
        tasks: page.tasks ?? [],
        can_publish: canPublish,
        status: "active",
        last_validated_at: nowIso,
      };
      const { data: existingIg, error: existIgErr } = await admin
        .from("meta_accounts")
        .select("id")
        .eq("connection_id", connectionId)
        .eq("platform", "instagram")
        .eq("external_account_id", igId)
        .maybeSingle();
      if (existIgErr) {
        console.error("oauth-callback: ig lookup failed", existIgErr.message);
        return redirectTo(failureUrl("save_failed", returnPath));
      }
      let igAccountId: string;
      if (existingIg?.id) {
        igAccountId = existingIg.id;
        const { error: igUpdErr } = await admin
          .from("meta_accounts")
          .update(igRow)
          .eq("id", igAccountId);
        if (igUpdErr) {
          console.error("oauth-callback: ig update failed", igUpdErr.message);
          return redirectTo(failureUrl("save_failed", returnPath));
        }
      } else {
        const { data: insIg, error: igInsErr } = await admin
          .from("meta_accounts")
          .insert({ ...igRow, is_selected: false })
          .select("id")
          .single();
        if (igInsErr || !insIg) {
          console.error("oauth-callback: ig insert failed", igInsErr?.message);
          return redirectTo(failureUrl("save_failed", returnPath));
        }
        igAccountId = insIg.id;
      }
      seenAccountIds.add(igAccountId);
    }
  }

  // 8. Mark any previously known destinations that were not returned as revoked.
  if (seenAccountIds.size > 0) {
    const idsList = Array.from(seenAccountIds);
    const { error: revokeErr } = await admin
      .from("meta_accounts")
      .update({
        status: "revoked",
        can_publish: false,
        is_selected: false,
        last_validated_at: nowIso,
      })
      .eq("connection_id", connectionId)
      .not("id", "in", `(${idsList.map((id) => `"${id}"`).join(",")})`);
    if (revokeErr) {
      console.error("oauth-callback: revoke stale accounts failed", revokeErr.message);
      // Non-fatal for the success redirect — worst case a stale destination
      // remains flagged active; the next refresh will clean it up.
    }
  }

  return redirectTo(successUrl(connectionId, returnPath));
});
