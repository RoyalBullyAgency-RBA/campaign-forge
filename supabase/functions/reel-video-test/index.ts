// TEMPORARY: the reel feasibility test (2 Dec 2026). Delete once the test is done.
// A thin, admin-only pass-through to Lovable's AI gateway for video, so the test can make real clips with sound
// from a starting frame. It stores nothing and touches no table except reading the caller's role.
//
// Actions (POST JSON):
//   { action: "models" }                                    -> the gateway's model list
//   { action: "create", model, prompt, seconds, size,       -> starts a clip; returns the gateway's job
//     image_base64?, image_type? }                             (image = the starting frame)
//   { action: "status", id }                                -> the job, including its video URL when done
//   { action: "content", id }                               -> the MP4 bytes
import { corsHeaders, errorResponse } from "../_shared/utils.ts";

const GATEWAY = "https://ai.gateway.lovable.dev/v1";

interface Body {
  action?: string;
  model?: string;
  prompt?: string;
  seconds?: string;
  size?: string;
  image_base64?: string;
  image_type?: string;
  id?: string;
}

// The caller must be signed in, and their profile's role must be admin. Plain fetch, no client library.
async function isAdmin(req: Request): Promise<boolean> {
  const authHeader = req.headers.get("Authorization");
  if (!authHeader?.startsWith("Bearer ")) return false;
  const url = Deno.env.get("SUPABASE_URL") ?? "";
  const anon = Deno.env.get("SUPABASE_ANON_KEY") ?? "";
  const service = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "";
  const userRes = await fetch(`${url}/auth/v1/user`, { headers: { Authorization: authHeader, apikey: anon } });
  if (!userRes.ok) return false;
  const user = (await userRes.json()) as { id?: unknown };
  if (typeof user.id !== "string") return false;
  const profileRes = await fetch(`${url}/rest/v1/profiles?id=eq.${encodeURIComponent(user.id)}&select=role`, {
    headers: { Authorization: `Bearer ${service}`, apikey: service },
  });
  if (!profileRes.ok) return false;
  const rows = (await profileRes.json()) as { role?: unknown }[];
  return rows[0]?.role === "admin";
}

function fromBase64(b64: string): Uint8Array<ArrayBuffer> {
  const bin = atob(b64);
  const bytes = new Uint8Array(new ArrayBuffer(bin.length));
  for (let i = 0; i < bin.length; i += 1) bytes[i] = bin.charCodeAt(i);
  return bytes;
}

async function passJson(res: Response): Promise<Response> {
  const text = await res.text();
  return new Response(text, { status: res.status, headers: { ...corsHeaders, "Content-Type": res.headers.get("Content-Type") ?? "application/json" } });
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { headers: corsHeaders });
  if (req.method !== "POST") return errorResponse("POST only", 405);
  if (!(await isAdmin(req))) return errorResponse("Admin only", 403);

  const key = Deno.env.get("LOVABLE_API_KEY");
  if (!key) return errorResponse("LOVABLE_API_KEY is not configured", 500);
  const auth = { Authorization: `Bearer ${key}` };

  const body = (await req.json()) as Body;
  switch (body.action) {
    case "models":
      return passJson(await fetch(`${GATEWAY}/models`, { headers: auth }));

    case "create": {
      if (!body.model || !body.prompt) return errorResponse("model and prompt are required");
      const form = new FormData();
      form.append("model", body.model);
      form.append("prompt", body.prompt);
      if (body.seconds) form.append("seconds", body.seconds);
      if (body.size) form.append("size", body.size);
      if (body.image_base64) {
        const type = body.image_type ?? "image/jpeg";
        form.append("input_reference", new Blob([fromBase64(body.image_base64)], { type }), `frame.${type.split("/")[1] ?? "jpg"}`);
      }
      return passJson(await fetch(`${GATEWAY}/videos`, { method: "POST", headers: auth, body: form }));
    }

    case "status":
      if (!body.id) return errorResponse("id is required");
      return passJson(await fetch(`${GATEWAY}/videos/${encodeURIComponent(body.id)}`, { headers: auth }));

    case "content": {
      if (!body.id) return errorResponse("id is required");
      const res = await fetch(`${GATEWAY}/videos/${encodeURIComponent(body.id)}/content`, { headers: auth });
      if (!res.ok) return passJson(res);
      return new Response(res.body, { headers: { ...corsHeaders, "Content-Type": res.headers.get("Content-Type") ?? "video/mp4" } });
    }

    default:
      return errorResponse(`Unknown action: ${String(body.action)}`);
  }
});
