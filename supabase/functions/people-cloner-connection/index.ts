// people-cloner-connection: single authenticated entrypoint for connecting,
// rotating, synchronizing, inspecting, and disconnecting the People Cloner
// integration for a team.
//
// Authorization model
//   * every action requires a valid Supabase JWT;
//   * "status" requires active membership of the team (owner, admin, member);
//   * "connect" / "rotate" / "sync" / "disconnect" require team owner or admin.
//
// The bearer credential is accepted only in the connect/rotate body, is verified
// against the provider, is stored AES-256-GCM encrypted in the server-only
// secrets table, and is never returned or logged.

import { createClient, type SupabaseClient } from "https://esm.sh/@supabase/supabase-js@2.49.4";
import {
  createHttpAdapter,
  ProviderError,
} from "../_shared/peopleClonerAdapter.ts";
import {
  credentialKeyVersion,
  decryptCredential,
  encryptCredential,
  isValidTokenShape,
  requireEncryptionKey,
  tokenPrefix,
} from "../_shared/peopleClonerCrypto.ts";
import { runSync } from "../_shared/peopleClonerSync.ts";
import { runRevocationCleanup } from "../_shared/peopleProfileRevocation.ts";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers":
    "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

function json(data: unknown, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });
}

const log = (event: string, fields: Record<string, unknown> = {}) => {
  // Only identifiers, counts and sanitized codes are ever logged here.
  console.log(`[people-cloner] ${event}`, JSON.stringify(fields));
};

type Action = "connect" | "rotate" | "sync" | "status" | "disconnect";

interface Body {
  action?: Action;
  team_id?: string;
  credential?: string;
}

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

async function isTeamMember(admin: SupabaseClient, teamId: string, uid: string) {
  const { data } = await admin.rpc("is_team_member_or_owner", {
    _team_id: teamId,
    _actor_uid: uid,
  });
  return data === true;
}

async function isTeamManager(admin: SupabaseClient, teamId: string, uid: string) {
  const { data } = await admin.rpc("is_team_owner_or_admin", {
    _team_id: teamId,
    _actor_uid: uid,
  });
  return data === true;
}

async function loadConnection(admin: SupabaseClient, teamId: string) {
  const { data } = await admin
    .from("people_profile_connections")
    .select(
      "id, team_id, created_by, provider, status, token_prefix, last_synced_at, last_checked_at, last_error_code, created_at, updated_at",
    )
    .eq("team_id", teamId)
    .maybeSingle();
  return data;
}

async function counts(admin: SupabaseClient, connectionId: string) {
  const [total, active] = await Promise.all([
    admin
      .from("people_profiles")
      .select("id", { count: "exact", head: true })
      .eq("connection_id", connectionId),
    admin
      .from("people_profiles")
      .select("id", { count: "exact", head: true })
      .eq("connection_id", connectionId)
      .eq("availability", "active"),
  ]);
  return { profile_count: total.count ?? 0, active_profile_count: active.count ?? 0 };
}

function statusPayload(
  conn: Record<string, unknown> | null,
  extra: Record<string, unknown> = {},
) {
  if (!conn) return { connected: false, connection: null, ...extra };
  return {
    connected: conn.status !== "disconnected",
    connection: {
      id: conn.id,
      team_id: conn.team_id,
      provider: conn.provider,
      status: conn.status,
      token_prefix: conn.token_prefix,
      last_synced_at: conn.last_synced_at,
      last_checked_at: conn.last_checked_at,
      last_error_code: conn.last_error_code,
      created_at: conn.created_at,
      updated_at: conn.updated_at,
    },
    ...extra,
  };
}

async function decryptFor(admin: SupabaseClient, connectionId: string): Promise<string | null> {
  const { data } = await admin
    .from("people_profile_connection_secrets")
    .select("credential_ciphertext, credential_iv")
    .eq("connection_id", connectionId)
    .maybeSingle();
  if (!data) return null;
  try {
    return await decryptCredential(
      data.credential_ciphertext as string,
      data.credential_iv as string,
      requireEncryptionKey(),
    );
  } catch {
    return null;
  }
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { headers: corsHeaders });
  if (req.method !== "POST") return json({ error: "Method not allowed" }, 405);

  const SUPABASE_URL = Deno.env.get("SUPABASE_URL")!;
  const ANON = Deno.env.get("SUPABASE_ANON_KEY")!;
  const SERVICE = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
  const BASE_URL = Deno.env.get("PEOPLE_CLONER_BASE_URL") ?? "";

  const authHeader = req.headers.get("Authorization") ?? "";
  if (!authHeader.startsWith("Bearer ")) return json({ error: "Unauthorized" }, 401);

  const userClient = createClient(SUPABASE_URL, ANON, {
    global: { headers: { Authorization: authHeader } },
  });
  const { data: claimsData } = await userClient.auth.getClaims(authHeader.slice(7));
  const userId = claimsData?.claims?.sub as string | undefined;
  if (!userId) return json({ error: "Unauthorized" }, 401);

  let body: Body = {};
  try {
    body = await req.json();
  } catch {
    return json({ error: "Invalid request body" }, 400);
  }

  const action = body.action;
  const teamId = body.team_id;
  if (!action || !["connect", "rotate", "sync", "status", "disconnect"].includes(action)) {
    return json({ error: "Unknown action" }, 400);
  }
  if (!teamId || !UUID_RE.test(teamId)) return json({ error: "team_id required" }, 400);

  const admin = createClient(SUPABASE_URL, SERVICE);

  if (!(await isTeamMember(admin, teamId, userId))) {
    return json({ error: "Not authorized for this team" }, 403);
  }
  if (action !== "status" && !(await isTeamManager(admin, teamId, userId))) {
    return json({ error: "Only the team owner or an admin can manage this connection" }, 403);
  }

  let encryptionKey: string;
  try {
    encryptionKey = requireEncryptionKey();
  } catch {
    log("missing_encryption_key", { team_id: teamId });
    return json({ error: "Integration is not configured. Contact the project owner." }, 503);
  }
  if (!BASE_URL) {
    log("missing_base_url", { team_id: teamId });
    return json({ error: "Integration is not configured. Contact the project owner." }, 503);
  }

  try {
    // ---------------------------------------------------------------- status
    if (action === "status") {
      const conn = await loadConnection(admin, teamId);
      if (!conn) return json(statusPayload(null));
      return json(statusPayload(conn, await counts(admin, conn.id as string)));
    }

    // ----------------------------------------------------- connect / rotate
    if (action === "connect" || action === "rotate") {
      const credential = (body.credential ?? "").trim();
      if (!isValidTokenShape(credential)) {
        return json({ error: "That does not look like a People Cloner token." }, 400);
      }

      // Verify before storing anything.
      const probe = createHttpAdapter({ baseUrl: BASE_URL, token: credential });
      try {
        await probe.listPeople();
      } catch (e) {
        const kind = e instanceof ProviderError ? e.kind : "retryable";
        log("verify_failed", {
          team_id: teamId,
          kind,
          code: e instanceof ProviderError ? e.code : "unknown",
        });
        if (kind === "unauthorized") {
          return json({ error: "People Cloner rejected that token." }, 400);
        }
        if (kind === "retryable") {
          return json({ error: "People Cloner is unavailable right now. Try again shortly." }, 502);
        }
        return json({ error: "People Cloner returned an unexpected response." }, 502);
      }

      const existing = await loadConnection(admin, teamId);
      let connectionId: string;
      if (existing) {
        connectionId = existing.id as string;
        const { error } = await admin
          .from("people_profile_connections")
          .update({
            status: "connected",
            token_prefix: tokenPrefix(credential),
            last_error_code: null,
            updated_at: new Date().toISOString(),
          })
          .eq("id", connectionId);
        if (error) throw error;
      } else {
        const { data, error } = await admin
          .from("people_profile_connections")
          .insert({
            team_id: teamId,
            created_by: userId,
            provider: "people_cloner",
            status: "connected",
            token_prefix: tokenPrefix(credential),
          })
          .select("id")
          .single();
        if (error) throw error;
        connectionId = data.id as string;
      }

      const enc = await encryptCredential(credential, encryptionKey);
      const { error: secretError } = await admin
        .from("people_profile_connection_secrets")
        .upsert(
          {
            connection_id: connectionId,
            credential_ciphertext: enc.ciphertext,
            credential_iv: enc.iv,
            credential_key_version: enc.keyVersion,
            rotated_at: new Date().toISOString(),
          },
          { onConflict: "connection_id" },
        );
      if (secretError) {
        // Never leave a connection marked usable without a stored credential.
        await admin
          .from("people_profile_connections")
          .update({ status: "error", last_error_code: "credential_storage_failed" })
          .eq("id", connectionId);
        throw secretError;
      }

      log(action === "connect" ? "connected" : "rotated", {
        team_id: teamId,
        connection_id: connectionId,
        key_version: credentialKeyVersion(),
      });

      // Initial/refresh sync only after the credential is safely stored.
      const adapter = createHttpAdapter({ baseUrl: BASE_URL, token: credential });
      const outcome = await runSync(admin, connectionId, adapter);
      const cleanup = await runRevocationCleanup(admin);
      log("sync_complete", { connection_id: connectionId, ...outcome, cleanup });

      const conn = await loadConnection(admin, teamId);
      return json({
        ...statusPayload(conn, await counts(admin, connectionId)),
        sync: outcome,
      });
    }

    // ------------------------------------------------------------------ sync
    if (action === "sync") {
      const conn = await loadConnection(admin, teamId);
      if (!conn) return json({ error: "No People Cloner connection for this team." }, 404);
      if (conn.status === "revoked") {
        return json({ error: "The stored token was rejected. Reconnect with a new token." }, 409);
      }
      const credential = await decryptFor(admin, conn.id as string);
      if (!credential) {
        await admin
          .from("people_profile_connections")
          .update({ status: "error", last_error_code: "credential_unavailable" })
          .eq("id", conn.id as string);
        return json({ error: "The stored token could not be read. Reconnect the integration." }, 409);
      }
      const adapter = createHttpAdapter({ baseUrl: BASE_URL, token: credential });
      const outcome = await runSync(admin, conn.id as string, adapter);
      const cleanup = await runRevocationCleanup(admin);
      log("sync_complete", { connection_id: conn.id, ...outcome, cleanup });
      const refreshed = await loadConnection(admin, teamId);
      return json({
        ...statusPayload(refreshed, await counts(admin, conn.id as string)),
        sync: outcome,
      });
    }

    // ------------------------------------------------------------ disconnect
    const conn = await loadConnection(admin, teamId);
    if (!conn) return json({ error: "No People Cloner connection for this team." }, 404);
    const connectionId = conn.id as string;

    // Phase 6: disconnecting is an authoritative loss of access. Every person is
    // revoked through the durable revocation path, which marks campaigns
    // unusable, cancels queued work, deletes synchronized Markdown and applies
    // the retention decision.
    const { data: knownPeople } = await admin
      .from("people_profiles")
      .select("external_person_id")
      .eq("connection_id", connectionId);

    const { data: removed } = await admin.rpc("people_profile_record_revocations", {
      p_connection_id: connectionId,
      p_person_ids: ((knownPeople ?? []) as Array<{ external_person_id: string }>).map(
        (r) => r.external_person_id,
      ),
      p_trigger: "disconnect",
      p_connection_revoked: false,
    });

    await admin
      .from("people_profile_connection_secrets")
      .delete()
      .eq("connection_id", connectionId);

    await admin
      .from("people_profile_connections")
      .update({
        status: "disconnected",
        token_prefix: null,
        last_error_code: null,
        updated_at: new Date().toISOString(),
      })
      .eq("id", connectionId);

    const cleanup = await runRevocationCleanup(admin);

    log("disconnected", {
      team_id: teamId,
      connection_id: connectionId,
      people_marked_unavailable: typeof removed === "number" ? removed : 0,
      cleanup,
    });


    return json({
      ok: true,
      people_marked_unavailable: typeof removed === "number" ? removed : 0,
      upstream_revoked: false,
      notice:
        "The stored token and all synchronized profile files were deleted here. Revoke the token in People Cloner's Integrations page to disable it completely.",
    });
  } catch (e) {
    log("unhandled_error", {
      team_id: teamId,
      action,
      code: e instanceof ProviderError ? e.code : "internal_error",
    });
    return json({ error: "The request could not be completed. Please try again." }, 500);
  }
});
