// Phase 6: scheduled reconciliation against the People Cloner provider.
//
// Detection rules (deliberately conservative):
//   * HTTP 401/403 on the list route  -> the connection is revoked.
//   * a previously known person absent from a SUCCESSFUL, COMPLETE list
//                                     -> that person's access is revoked.
//   * timeout / 429 / 5xx / invalid JSON / partial result
//                                     -> retryable error only. Never revocation.
//
// The module never logs credentials or Markdown.

import type { SupabaseClient } from "https://esm.sh/@supabase/supabase-js@2.49.4";
import {
  type PeopleClonerAdapter,
  ProviderError,
} from "./peopleClonerAdapter.ts";

export interface ConnectionCheckResult {
  connectionId: string;
  outcome: "ok" | "connection_revoked" | "people_revoked" | "retryable" | "skipped";
  revokedPeople: number;
  errorCode: string | null;
}

export interface ReconcileResult {
  connectionsChecked: number;
  connectionsRevoked: number;
  peopleRevoked: number;
  retryableFailures: number;
  results: ConnectionCheckResult[];
}

export type AdapterFactory = (connectionId: string) => Promise<PeopleClonerAdapter | null>;

/** Checks one connection's authorization and person list. */
export async function checkConnection(
  admin: SupabaseClient,
  connectionId: string,
  adapter: PeopleClonerAdapter,
  trigger: "manual" | "absent_from_list" = "absent_from_list",
): Promise<ConnectionCheckResult> {
  let people;
  try {
    people = await adapter.listPeople();
  } catch (e) {
    const kind = e instanceof ProviderError ? e.kind : "retryable";
    const code = e instanceof ProviderError ? e.code : "check_failed";
    if (kind === "unauthorized") {
      const { data } = await admin.rpc("people_profile_record_revocations", {
        p_connection_id: connectionId,
        p_person_ids: [],
        p_trigger: "provider_401",
        p_connection_revoked: true,
      });
      return {
        connectionId,
        outcome: "connection_revoked",
        revokedPeople: typeof data === "number" ? data : 0,
        errorCode: "provider_unauthorized",
      };
    }
    // Retryable, validation and any other failure keep the last good snapshot.
    await admin
      .from("people_profile_connections")
      .update({ last_checked_at: new Date().toISOString(), last_error_code: code })
      .eq("id", connectionId);
    return { connectionId, outcome: "retryable", revokedPeople: 0, errorCode: code };
  }

  // The list call succeeded: it is authoritative for presence.
  const present = new Set(people.map((p) => p.externalPersonId));
  const { data: known } = await admin
    .from("people_profiles")
    .select("external_person_id")
    .eq("connection_id", connectionId)
    .eq("availability", "active");

  const missing = ((known ?? []) as Array<{ external_person_id: string }>)
    .map((r) => r.external_person_id)
    .filter((id) => !present.has(id));

  if (missing.length === 0) {
    await admin
      .from("people_profile_connections")
      .update({ last_checked_at: new Date().toISOString(), last_error_code: null })
      .eq("id", connectionId);
    return { connectionId, outcome: "ok", revokedPeople: 0, errorCode: null };
  }

  const { data } = await admin.rpc("people_profile_record_revocations", {
    p_connection_id: connectionId,
    p_person_ids: missing,
    p_trigger: trigger,
    p_connection_revoked: false,
  });

  return {
    connectionId,
    outcome: "people_revoked",
    revokedPeople: typeof data === "number" ? data : missing.length,
    errorCode: null,
  };
}

/** Checks every usable connection. */
export async function reconcileAll(
  admin: SupabaseClient,
  adapterFor: AdapterFactory,
): Promise<ReconcileResult> {
  const result: ReconcileResult = {
    connectionsChecked: 0,
    connectionsRevoked: 0,
    peopleRevoked: 0,
    retryableFailures: 0,
    results: [],
  };

  const { data: connections } = await admin
    .from("people_profile_connections")
    .select("id, status")
    .in("status", ["connected", "error", "syncing"]);

  for (const conn of (connections ?? []) as Array<{ id: string }>) {
    const adapter = await adapterFor(conn.id);
    if (!adapter) {
      await admin
        .from("people_profile_connections")
        .update({ status: "error", last_error_code: "credential_unavailable", last_checked_at: new Date().toISOString() })
        .eq("id", conn.id);
      result.results.push({
        connectionId: conn.id,
        outcome: "skipped",
        revokedPeople: 0,
        errorCode: "credential_unavailable",
      });
      continue;
    }

    const outcome = await checkConnection(admin, conn.id, adapter);
    result.connectionsChecked += 1;
    result.peopleRevoked += outcome.revokedPeople;
    if (outcome.outcome === "connection_revoked") result.connectionsRevoked += 1;
    if (outcome.outcome === "retryable") result.retryableFailures += 1;
    result.results.push(outcome);
  }

  return result;
}
