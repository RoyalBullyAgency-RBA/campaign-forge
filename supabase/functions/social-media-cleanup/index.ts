// social-media-cleanup
//
// Deletes prepared-media derivatives whose retention_until has passed AND
// whose parent social_post has no active/retrying target that still needs the
// bytes. Storage delete first, then row delete — so a mid-flight failure
// leaves an orphan row rather than a dangling reference the publisher would
// trust.
//
// Internal-only. Safe to invoke on a schedule (e.g. daily) or manually by an
// operator with INTERNAL_FUNCTION_SECRET.

// deno-lint-ignore-file no-explicit-any
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.57.4";
import { assertInternalAuth } from "../_shared/internalAuth.ts";
import { PREPARED_BUCKET } from "../_shared/prepareMetaImage.ts";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const json = (s: number, b: unknown) =>
  new Response(JSON.stringify(b), { status: s, headers: { ...corsHeaders, "Content-Type": "application/json" } });

const BATCH = 100;

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  const denied = assertInternalAuth(req);
  if (denied) return denied;

  const supabaseUrl = Deno.env.get("SUPABASE_URL")!;
  const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
  const db = createClient(supabaseUrl, serviceKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });

  // Candidates: retention_until passed. Cap per invocation.
  const { data: rows, error } = await db
    .from("social_post_prepared_media")
    .select("id, social_post_id, bucket, path")
    .lt("retention_until", new Date().toISOString())
    .limit(BATCH);
  if (error) return json(500, { error: "query_failed", details: error.message });
  if (!rows?.length) return json(200, { deleted: 0, skipped_in_use: 0 });

  let deleted = 0;
  let skipped = 0;

  for (const row of rows) {
    // Skip if any target for this post is still active/retrying — the bytes
    // might still be needed by a claim in flight.
    const { data: active, error: aErr } = await db
      .from("social_post_targets")
      .select("id")
      .eq("social_post_id", row.social_post_id)
      .in("status", ["scheduled", "retry_wait", "publishing"])
      .limit(1);
    if (aErr) continue;
    if (active && active.length > 0) { skipped++; continue; }

    if (row.bucket === PREPARED_BUCKET) {
      const { error: rmErr } = await db.storage.from(PREPARED_BUCKET).remove([row.path]);
      // "not found" is acceptable — proceed to delete the row.
      if (rmErr && !/not.?found/i.test(rmErr.message)) continue;
    }
    const { error: delErr } = await db.from("social_post_prepared_media").delete().eq("id", row.id);
    if (!delErr) deleted++;
  }

  return json(200, { deleted, skipped_in_use: skipped, examined: rows.length });
});
