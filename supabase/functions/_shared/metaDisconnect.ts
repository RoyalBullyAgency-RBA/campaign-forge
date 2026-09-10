// Side-effect-free shared disconnect operation.
// IMPORTANT: this module must NOT call Deno.serve or register HTTP handlers,
// because it is imported from multiple edge function entrypoints (meta-disconnect,
// delete-account, meta-deauthorize, meta-data-deletion). Any top-level side effect
// would cause them to double-register handlers at import time.

import type { SupabaseClient } from "https://esm.sh/@supabase/supabase-js@2.49.4";
import { getMetaConfig } from "./metaConfig.ts";
import { decryptToken } from "./metaCrypto.ts";
import { revokePermissions } from "./metaApi.ts";

export interface DisconnectResult {
  ok: boolean;
  local_credentials_deleted: boolean;
  upstream_revoked: boolean; // best-effort
  error?: string;
}

/**
 * Perform the full local disconnect for one Meta connection.
 *
 * Steps (in order):
 *  1. Best-effort upstream Meta revocation. Never blocks local deletion.
 *  2. TRANSACTIONAL local wipe via service-role RPC public.meta_disconnect_local
 *     which deletes credentials, cancels pending targets, and marks accounts +
 *     connection disconnected in a single statement.
 *
 * Returns { ok: false } if the local wipe cannot be verified — callers must
 * treat that as a hard failure and NOT report disconnect success to the user.
 */
export async function performDisconnect(
  admin: SupabaseClient,
  connectionId: string,
): Promise<DisconnectResult> {
  const result: DisconnectResult = {
    ok: false,
    local_credentials_deleted: false,
    upstream_revoked: false,
  };

  // Guard: connection must exist. Load display metadata for upstream revoke.
  const { data: conn, error: connLoadErr } = await admin
    .from("meta_connections")
    .select("id, meta_user_id")
    .eq("id", connectionId)
    .maybeSingle();
  if (connLoadErr) {
    result.error = "load_failed";
    return result;
  }
  if (!conn) {
    // Nothing to disconnect — treat as success for idempotency.
    return { ok: true, local_credentials_deleted: true, upstream_revoked: false };
  }

  // 1. Best-effort upstream Meta revoke.
  try {
    const cfg = getMetaConfig();
    const { data: cred } = await admin
      .from("meta_credentials")
      .select("token_ciphertext, token_iv")
      .eq("connection_id", connectionId)
      .eq("credential_kind", "facebook_user")
      .is("meta_account_id", null)
      .maybeSingle();
    if (cred && conn.meta_user_id) {
      try {
        const token = await decryptToken(
          cred.token_ciphertext,
          cred.token_iv,
          cfg.encryptionKeyB64,
        );
        const rev = await revokePermissions(cfg, conn.meta_user_id, token);
        result.upstream_revoked = rev.ok;
      } catch (e) {
        console.error(
          "[metaDisconnect] upstream revoke failed:",
          e instanceof Error ? e.message : "unknown",
        );
      }
    }
  } catch (e) {
    console.error(
      "[metaDisconnect] revoke stage error:",
      e instanceof Error ? e.message : "unknown",
    );
  }

  // 2. TRANSACTIONAL local wipe. Must succeed.
  const { error: rpcErr } = await admin.rpc("meta_disconnect_local", {
    _connection_id: connectionId,
  });
  if (rpcErr) {
    console.error("[metaDisconnect] meta_disconnect_local failed:", rpcErr.message);
    result.error = "local_wipe_failed";
    return result;
  }

  // 3. Verify credentials really are gone. If any remain, the disconnect
  //    is not complete and must be reported as failed.
  const { count, error: countErr } = await admin
    .from("meta_credentials")
    .select("id", { count: "exact", head: true })
    .eq("connection_id", connectionId);
  if (countErr) {
    result.error = "verification_failed";
    return result;
  }
  if ((count ?? 0) !== 0) {
    result.error = "credentials_still_present";
    return result;
  }

  result.local_credentials_deleted = true;
  result.ok = true;
  return result;
}

/**
 * Perform disconnect for every connection tied to a given Meta user id.
 * Returns true iff every connection was fully purged locally.
 */
export async function performDisconnectForMetaUser(
  admin: SupabaseClient,
  metaUserId: string,
): Promise<boolean> {
  const { data: conns, error } = await admin
    .from("meta_connections")
    .select("id")
    .eq("meta_user_id", metaUserId);
  if (error) {
    console.error("[metaDisconnect] load conns by meta_user failed:", error.message);
    return false;
  }
  let allOk = true;
  for (const c of conns ?? []) {
    const r = await performDisconnect(admin, c.id as string);
    if (!r.ok) allOk = false;
  }
  return allOk;
}

/**
 * Perform disconnect for every connection owned individually by an app user.
 * Used by delete-account before deleting the auth user.
 */
export async function performDisconnectForAppUser(
  admin: SupabaseClient,
  appUserId: string,
): Promise<boolean> {
  const { data: conns, error } = await admin
    .from("meta_connections")
    .select("id")
    .eq("user_id", appUserId);
  if (error) {
    console.error("[metaDisconnect] load conns by app user failed:", error.message);
    return false;
  }
  let allOk = true;
  for (const c of conns ?? []) {
    const r = await performDisconnect(admin, c.id as string);
    if (!r.ok) allOk = false;
  }
  return allOk;
}
