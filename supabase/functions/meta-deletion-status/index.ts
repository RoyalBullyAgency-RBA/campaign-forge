// meta-deletion-status: public GET keyed by high-entropy confirmation code.
// Returns minimum data: confirmation_code, status, requested_at, completed_at.
// Basic in-memory rate limit per IP.

import { createClient } from "https://esm.sh/@supabase/supabase-js@2.49.4";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "content-type",
  "Access-Control-Allow-Methods": "GET, OPTIONS",
};

const RATE_BUCKETS = new Map<string, { count: number; ts: number }>();
const WINDOW_MS = 60_000;
const MAX_PER_WINDOW = 20;

function rateLimited(ip: string): boolean {
  const now = Date.now();
  const cur = RATE_BUCKETS.get(ip);
  if (!cur || now - cur.ts > WINDOW_MS) {
    RATE_BUCKETS.set(ip, { count: 1, ts: now });
    return false;
  }
  cur.count += 1;
  return cur.count > MAX_PER_WINDOW;
}

async function sha256Hex(s: string): Promise<string> {
  const buf = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(s));
  return Array.from(new Uint8Array(buf)).map((b) => b.toString(16).padStart(2, "0")).join("");
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { headers: corsHeaders });
  if (req.method !== "GET") {
    return new Response(JSON.stringify({ error: "Method not allowed" }), {
      status: 405,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  }

  const ip = req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || "unknown";
  if (rateLimited(ip)) {
    return new Response(JSON.stringify({ error: "Too many requests" }), {
      status: 429,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  }

  const url = new URL(req.url);
  const code = url.searchParams.get("code")?.trim();
  // High-entropy confirmation codes are 48 hex chars.
  if (!code || !/^[a-f0-9]{16,128}$/i.test(code)) {
    return new Response(JSON.stringify({ error: "Not found" }), {
      status: 404,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  }

  const SUPABASE_URL = Deno.env.get("SUPABASE_URL")!;
  const SERVICE = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
  const admin = createClient(SUPABASE_URL, SERVICE);

  const hash = await sha256Hex(code);
  const { data } = await admin.from("meta_data_deletion_requests")
    .select("status, requested_at, completed_at")
    .eq("confirmation_code_hash", hash)
    .maybeSingle();

  if (!data) {
    return new Response(JSON.stringify({ error: "Not found" }), {
      status: 404,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  }

  return new Response(JSON.stringify({
    confirmation_code: code,
    status: data.status,
    requested_at: data.requested_at,
    completed_at: data.completed_at,
  }), { status: 200, headers: { ...corsHeaders, "Content-Type": "application/json" } });
});
