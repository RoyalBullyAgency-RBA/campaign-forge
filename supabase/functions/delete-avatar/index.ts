import { createClient } from "https://esm.sh/@supabase/supabase-js@2.57.4";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
};

const BUCKET = "avatar-files";

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });

  try {
    const authHeader = req.headers.get("Authorization");
    if (!authHeader) return json({ error: "Missing Authorization" }, 401);

    const SUPABASE_URL = Deno.env.get("SUPABASE_URL")!;
    const ANON = Deno.env.get("SUPABASE_ANON_KEY")!;
    const SERVICE = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;

    const userClient = createClient(SUPABASE_URL, ANON, {
      global: { headers: { Authorization: authHeader } },
    });
    const svc = createClient(SUPABASE_URL, SERVICE);

    const { data: { user }, error: uErr } = await userClient.auth.getUser();
    if (uErr || !user) return json({ error: "Unauthorized" }, 401);

    const body = await req.json().catch(() => ({}));
    const avatarId: string | undefined = body?.avatar_id;
    if (!avatarId || typeof avatarId !== "string") {
      return json({ error: "avatar_id required" }, 400);
    }

    // Authorization: owner of avatar or app admin
    const { data: avatar, error: aErr } = await svc
      .from("avatars")
      .select("id, user_id")
      .eq("id", avatarId)
      .maybeSingle();
    if (aErr) return json({ error: aErr.message }, 500);
    if (!avatar) return json({ error: "Avatar not found" }, 404);

    let authorized = avatar.user_id === user.id;
    if (!authorized) {
      const { data: prof } = await svc
        .from("profiles").select("role").eq("id", user.id).maybeSingle();
      authorized = prof?.role === "admin";
    }
    if (!authorized) return json({ error: "Forbidden" }, 403);

    // Collect storage paths
    const { data: files } = await svc
      .from("avatar_files")
      .select("id, file_path")
      .eq("avatar_id", avatarId);

    const paths = (files ?? []).map((f: any) => f.file_path).filter(Boolean);
    let deletedFileCount = 0;
    if (paths.length > 0) {
      const { error: stErr } = await svc.storage.from(BUCKET).remove(paths);
      if (stErr && !/not.?found|does not exist/i.test(stErr.message || "")) {
        return json({ error: `Storage cleanup failed: ${stErr.message}` }, 500);
      }
      deletedFileCount = paths.length;
    }

    // Delete avatar row (DB cascade clears avatar_files rows)
    const { error: delErr } = await svc.from("avatars").delete().eq("id", avatarId);
    if (delErr) return json({ error: delErr.message }, 500);

    return json({ success: true, deleted_file_count: deletedFileCount });
  } catch (e) {
    return json({ error: (e as Error).message ?? "Unknown error" }, 500);
  }
});
