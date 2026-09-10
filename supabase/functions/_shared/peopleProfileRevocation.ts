// Phase 6: durable, retry-safe revocation cleanup for People Profiles.
//
// State machine per revocation event (people_profile_revocation_events.state):
//
//   pending           -> the person/campaigns are already marked unusable, the
//                        synchronized Markdown is already deleted, queued and
//                        running jobs are already cancelled (all done inside the
//                        `people_profile_record_revocations` transaction).
//   awaiting_storage  -> the database-side purge ran; every stored object that
//                        must disappear is enqueued in people_profile_purge_objects.
//   completed         -> every enqueued object is confirmed deleted.
//
// A row never claims completion while storage deletion is outstanding, so an
// interrupted run simply resumes on the next pass. Everything here is safe to
// run twice.

import type { SupabaseClient } from "https://esm.sh/@supabase/supabase-js@2.49.4";

export interface CleanupResult {
  eventsProcessed: number;
  eventsCompleted: number;
  objectsDeleted: number;
  objectsPending: number;
  errors: number;
}

interface PurgeObject {
  id: string;
  bucket: string;
  path: string;
  is_prefix: boolean;
  attempts: number;
}

const MAX_EVENTS_PER_RUN = 25;

/** Deletes one queued storage entry (single object or a whole prefix). */
async function deleteObject(
  admin: SupabaseClient,
  obj: PurgeObject,
): Promise<{ ok: boolean; error?: string }> {
  try {
    if (!obj.is_prefix) {
      const { error } = await admin.storage.from(obj.bucket).remove([obj.path]);
      // A missing object is a success: the goal state is "not present".
      if (error && !/not found/i.test(error.message)) {
        return { ok: false, error: error.message.slice(0, 200) };
      }
      return { ok: true };
    }

    const { data, error } = await admin.storage.from(obj.bucket).list(obj.path, { limit: 1000 });
    if (error) return { ok: false, error: error.message.slice(0, 200) };
    const paths = (data ?? [])
      .filter((entry) => entry.name && entry.id !== null)
      .map((entry) => `${obj.path}/${entry.name}`);
    if (paths.length > 0) {
      const { error: rmError } = await admin.storage.from(obj.bucket).remove(paths);
      if (rmError && !/not found/i.test(rmError.message)) {
        return { ok: false, error: rmError.message.slice(0, 200) };
      }
    }
    return { ok: true };
  } catch (e) {
    return { ok: false, error: (e instanceof Error ? e.message : "storage_error").slice(0, 200) };
  }
}

/**
 * Processes every incomplete revocation event. Idempotent and resumable:
 *  - `pending` events run the database purge (which enqueues storage objects);
 *  - `awaiting_storage` events retry outstanding storage deletions;
 *  - an event is completed only when nothing is left pending.
 */
export async function runRevocationCleanup(admin: SupabaseClient): Promise<CleanupResult> {
  const result: CleanupResult = {
    eventsProcessed: 0,
    eventsCompleted: 0,
    objectsDeleted: 0,
    objectsPending: 0,
    errors: 0,
  };

  const { data: events } = await admin
    .from("people_profile_revocation_events")
    .select("id, state, retention_allowed, attempts")
    .neq("state", "completed")
    .order("detected_at", { ascending: true })
    .limit(MAX_EVENTS_PER_RUN);

  for (const event of (events ?? []) as Array<{ id: string; state: string }>) {
    result.eventsProcessed += 1;

    if (event.state === "pending") {
      const { error } = await admin.rpc("people_profile_purge_event", { p_event_id: event.id });
      if (error) {
        result.errors += 1;
        await admin
          .from("people_profile_revocation_events")
          .update({ last_error: "purge_failed" })
          .eq("id", event.id);
        continue;
      }
    }

    // Retry any storage entry that is still outstanding.
    const { data: pending } = await admin
      .from("people_profile_purge_objects")
      .select("id, bucket, path, is_prefix, attempts")
      .eq("event_id", event.id)
      .is("deleted_at", null)
      .limit(500);

    for (const obj of (pending ?? []) as PurgeObject[]) {
      const outcome = await deleteObject(admin, obj);
      if (outcome.ok) {
        await admin
          .from("people_profile_purge_objects")
          .update({ deleted_at: new Date().toISOString(), last_error: null })
          .eq("id", obj.id);
        result.objectsDeleted += 1;
      } else {
        await admin
          .from("people_profile_purge_objects")
          .update({ attempts: (obj.attempts ?? 0) + 1, last_error: outcome.error ?? "unknown" })
          .eq("id", obj.id);
        result.objectsPending += 1;
        result.errors += 1;
      }
    }

    const { data: completed } = await admin.rpc("people_profile_complete_event", {
      p_event_id: event.id,
    });
    if (completed === true) result.eventsCompleted += 1;
  }

  return result;
}
