// Synchronization orchestration for People Cloner.
//
// Pure of HTTP concerns: it receives an adapter (real or fake) plus a
// service-role Supabase client and drives the Phase 1 atomic RPCs.
//
// Guarantees:
//   * every person import goes through people_profile_import_snapshot, which is
//     atomic and retry-safe, so an interrupted run can never leave a partial
//     version current;
//   * reconciliation runs ONLY when the provider list call completed and every
//     required per-person call resolved without a retryable failure;
//   * no Markdown content and no credential ever reaches a log line.

import type { SupabaseClient } from "https://esm.sh/@supabase/supabase-js@2.49.4";
import {
  type PeopleClonerAdapter,
  ProviderError,
  sha256Hex,
} from "./peopleClonerAdapter.ts";

export const MAX_PEOPLE_PER_SYNC = 500;
export const SYNC_CONCURRENCY = 4;

export interface SyncOutcome {
  status: "connected" | "error" | "revoked";
  profileCount: number;
  updatedCount: number;
  unavailableCount: number;
  failedCount: number;
  reconciled: boolean;
  errorCode: string | null;
}

async function mapLimit<T, R>(
  items: T[],
  limit: number,
  fn: (item: T) => Promise<R>,
): Promise<R[]> {
  const results = new Array<R>(items.length);
  let cursor = 0;
  const workers = Array.from({ length: Math.min(limit, items.length) }, async () => {
    while (true) {
      const index = cursor++;
      if (index >= items.length) return;
      results[index] = await fn(items[index]);
    }
  });
  await Promise.all(workers);
  return results;
}

export async function runSync(
  admin: SupabaseClient,
  connectionId: string,
  adapter: PeopleClonerAdapter,
): Promise<SyncOutcome> {
  const stamp = (patch: Record<string, unknown>) =>
    admin.from("people_profile_connections").update(patch).eq("id", connectionId);

  await stamp({ status: "syncing", last_error_code: null, updated_at: new Date().toISOString() });

  let people;
  try {
    people = await adapter.listPeople();
  } catch (e) {
    const outcome = failureOutcome(e);
    if (outcome.status === "revoked") {
      // Phase 6: an authoritative 401 starts the durable revocation cleanup.
      await admin.rpc("people_profile_record_revocations", {
        p_connection_id: connectionId,
        p_person_ids: [],
        p_trigger: "provider_401",
        p_connection_revoked: true,
      });
    }
    await stamp({
      status: outcome.status,
      last_error_code: outcome.errorCode,
      last_checked_at: new Date().toISOString(),
    });
    return outcome;
  }

  if (people.length > MAX_PEOPLE_PER_SYNC) {
    await stamp({ status: "error", last_error_code: "too_many_people", last_checked_at: new Date().toISOString() });
    return {
      status: "error",
      profileCount: 0,
      updatedCount: 0,
      unavailableCount: 0,
      failedCount: 0,
      reconciled: false,
      errorCode: "too_many_people",
    };
  }

  let updatedCount = 0;
  let failedCount = 0;
  let listingComplete = true;
  let credentialRevoked = false;
  let lastErrorCode: string | null = null;
  const seen: string[] = [];

  await mapLimit(people, SYNC_CONCURRENCY, async (person) => {
    if (credentialRevoked) {
      listingComplete = false;
      return;
    }
    try {
      const profile = await adapter.getPublishedProfile(person.externalPersonId);

      const files = await Promise.all(
        profile.files.map(async (f) => ({
          filename: f.filename,
          content: f.content,
          content_sha256: await sha256Hex(f.content),
        })),
      );

      const { error } = await admin.rpc("people_profile_import_snapshot", {
        p_connection_id: connectionId,
        p_external_person_id: person.externalPersonId,
        p_display_name: person.displayName,
        p_external_profile_id: profile.externalProfileId,
        p_version: profile.version,
        p_schema_version: profile.schemaVersion,
        p_files: files,
        p_published_at: profile.publishedAt,
        p_last_consent_updated_at: profile.lastConsentUpdatedAt,
        p_allow_output_retention: profile.allowOutputRetention,
      });
      if (error) throw new ProviderError("validation", "import_rejected");

      seen.push(person.externalPersonId);
      updatedCount += 1;
    } catch (e) {
      failedCount += 1;
      const kind = e instanceof ProviderError ? e.kind : "retryable";
      lastErrorCode = e instanceof ProviderError ? e.code : "sync_failed";
      if (kind === "unauthorized") {
        credentialRevoked = true;
        listingComplete = false;
      } else if (kind === "retryable") {
        // Keep the person's last good snapshot; a partial listing must never
        // trigger reconciliation.
        listingComplete = false;
        seen.push(person.externalPersonId);
      } else if (kind === "validation") {
        // Retain last good current version, surface for owner attention.
        seen.push(person.externalPersonId);
      }
      // "not_found" intentionally omits the person from `seen` so that a
      // complete listing marks them unavailable.
    }
  });

  let unavailableCount = 0;
  let reconciled = false;

  if (credentialRevoked) {
    // Phase 6: a provider 401 is authoritative. Revoke the connection and start
    // the durable revocation cleanup for every person behind it.
    await admin.rpc("people_profile_record_revocations", {
      p_connection_id: connectionId,
      p_person_ids: [],
      p_trigger: "provider_401",
      p_connection_revoked: true,
    });
  } else if (listingComplete) {
    // Only a successful, complete listing is authoritative for presence.
    const { data: known } = await admin
      .from("people_profiles")
      .select("external_person_id")
      .eq("connection_id", connectionId)
      .eq("availability", "active");
    const seenSet = new Set(seen);
    const missing = ((known ?? []) as Array<{ external_person_id: string }>)
      .map((r) => r.external_person_id)
      .filter((id) => !seenSet.has(id));

    reconciled = true;
    if (missing.length > 0) {
      const { data, error } = await admin.rpc("people_profile_record_revocations", {
        p_connection_id: connectionId,
        p_person_ids: missing,
        p_trigger: "absent_from_list",
        p_connection_revoked: false,
      });
      if (error) {
        reconciled = false;
      } else {
        unavailableCount = typeof data === "number" ? data : missing.length;
      }
    }
  }


  const status: SyncOutcome["status"] = credentialRevoked
    ? "revoked"
    : failedCount > 0
    ? "error"
    : "connected";

  const now = new Date().toISOString();
  await stamp({
    status,
    last_error_code: status === "connected" ? null : lastErrorCode,
    last_checked_at: now,
    ...(status === "connected" ? { last_synced_at: now } : {}),
  });

  return {
    status,
    profileCount: people.length,
    updatedCount,
    unavailableCount,
    failedCount,
    reconciled,
    errorCode: status === "connected" ? null : lastErrorCode,
  };
}

function failureOutcome(e: unknown): SyncOutcome {
  const kind = e instanceof ProviderError ? e.kind : "retryable";
  const code = e instanceof ProviderError ? e.code : "sync_failed";
  return {
    status: kind === "unauthorized" ? "revoked" : "error",
    profileCount: 0,
    updatedCount: 0,
    unavailableCount: 0,
    failedCount: 0,
    reconciled: false,
    errorCode: code,
  };
}
