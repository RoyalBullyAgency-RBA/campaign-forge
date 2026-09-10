import { createClient } from "https://esm.sh/@supabase/supabase-js@2.57.4";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
};

const MAX_TEXT = 8000;

const TEXT_MIME_PREFIXES = ["text/"];
const TEXT_MIME_EXACT = new Set([
  "application/json",
  "application/xml",
  "application/xhtml+xml",
  "application/javascript",
  "application/x-yaml",
  "application/yaml",
  "application/csv",
]);

const TEXT_EXTS = new Set([
  "txt", "md", "markdown", "csv", "tsv", "json", "html", "htm", "xml",
  "yaml", "yml", "log", "ini", "conf", "env",
]);

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });
}

function extOf(name: string): string {
  const i = name.lastIndexOf(".");
  return i >= 0 ? name.slice(i + 1).toLowerCase() : "";
}

function isTextLike(mime: string | null, name: string): boolean {
  const m = (mime || "").toLowerCase();
  if (TEXT_MIME_PREFIXES.some((p) => m.startsWith(p))) return true;
  if (TEXT_MIME_EXACT.has(m)) return true;
  if (TEXT_EXTS.has(extOf(name))) return true;
  return false;
}

function descriptor(name: string, mime: string | null, size: number): string {
  const mb = (size / (1024 * 1024)).toFixed(2);
  return `[File: ${name}, type: ${mime || "unknown"}, size: ${mb} MB]`;
}

function truncate(s: string): string {
  if (s.length <= MAX_TEXT) return s;
  return s.slice(0, MAX_TEXT) + "\n... [truncated]";
}

const DOCX_MIME = "application/vnd.openxmlformats-officedocument.wordprocessingml.document";
function isDocx(mime: string | null, name: string): boolean {
  return (mime || "").toLowerCase() === DOCX_MIME || extOf(name) === "docx";
}
function isPdf(mime: string | null, name: string): boolean {
  return (mime || "").toLowerCase() === "application/pdf" || extOf(name) === "pdf";
}

async function extractDocxText(buf: Uint8Array): Promise<string> {
  const mammoth: any = await import("https://esm.sh/mammoth@1.8.0?target=denonext");
  const result = await mammoth.extractRawText({ arrayBuffer: buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength) });
  return String(result?.value ?? "");
}

async function extractPdfText(buf: Uint8Array): Promise<string> {
  const { extractText } = await import("https://esm.sh/unpdf@0.12.1");
  const { text } = await extractText(buf, { mergePages: true });
  return Array.isArray(text) ? text.join("\n") : String(text ?? "");
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });

  try {
    const authHeader = req.headers.get("Authorization");
    if (!authHeader?.startsWith("Bearer ")) return json({ error: "Unauthorized" }, 401);

    const SUPABASE_URL = Deno.env.get("SUPABASE_URL")!;
    const SERVICE_KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
    const ANON_KEY = Deno.env.get("SUPABASE_ANON_KEY")!;

    const userClient = createClient(SUPABASE_URL, ANON_KEY, {
      global: { headers: { Authorization: authHeader } },
    });
    const token = authHeader.replace("Bearer ", "");
    const { data: claims, error: claimsErr } = await userClient.auth.getClaims(token);
    if (claimsErr || !claims?.claims) return json({ error: "Unauthorized" }, 401);
    const userId = claims.claims.sub as string;

    const body = await req.json().catch(() => ({}));
    const table = String(body.table || "");
    const bucket = String(body.bucket || "");
    const file_id = String(body.file_id || "");
    const file_path = String(body.file_path || "");

    const ALLOWED: Record<string, string> = {
      avatar_files: "avatar-files",
      team_files: "team-files",
      product_files: "product-files",
      ai_chat_attachments: "ai-chat-files",
    };
    if (!ALLOWED[table] || ALLOWED[table] !== bucket || !file_id || !file_path) {
      return json({ error: "Invalid parameters" }, 400);
    }

    const admin = createClient(SUPABASE_URL, SERVICE_KEY);

    // Authorize: row must be visible to caller via RLS
    const selectCols =
      table === "team_files"
        ? "id, uploaded_by, team_id, file_name, mime_type, size_bytes, file_path"
        : table === "ai_chat_attachments"
          ? "id, uploaded_by, conversation_id, file_name, mime_type, size_bytes, file_path"
          : "id, user_id, file_name, mime_type, size_bytes, file_path";
    const { data: row, error: rowErr } = await userClient
      .from(table)
      .select(selectCols)
      .eq("id", file_id)
      .maybeSingle();
    if (rowErr) return json({ error: rowErr.message }, 500);
    if (!row) return json({ error: "File not found or not authorized" }, 403);
    const ownerField = (table === "team_files" || table === "ai_chat_attachments")
      ? (row as any).uploaded_by
      : (row as any).user_id;
    if (ownerField !== userId) return json({ error: "Not authorized" }, 403);
    if ((row as any).file_path !== file_path) return json({ error: "Path mismatch" }, 400);



    // Download via service role
    const { data: blob, error: dlErr } = await admin.storage.from(bucket).download(file_path);
    if (dlErr || !blob) {
      await admin.from(table).update({
        extraction_status: "failed",
        extraction_error: dlErr?.message || "Download failed",
      }).eq("id", file_id);
      return json({ error: dlErr?.message || "Download failed" }, 500);
    }

    const name = (row as any).file_name as string;
    const mime = ((row as any).mime_type as string | null) ?? null;
    const size = Number((row as any).size_bytes) || blob.size;

    let extracted = "";
    let status: "complete" | "unsupported" | "failed" = "complete";
    let error: string | null = null;

    try {
      if (isTextLike(mime, name)) {
        const text = await blob.text();
        extracted = truncate(text);
      } else if (isDocx(mime, name)) {
        try {
          const buf = new Uint8Array(await blob.arrayBuffer());
          const text = await extractDocxText(buf);
          if (text.trim().length === 0) {
            extracted = descriptor(name, mime, size);
            status = "unsupported";
          } else {
            extracted = truncate(text);
          }
        } catch (e: any) {
          status = "failed";
          error = `DOCX extraction failed: ${e?.message || e}`;
          extracted = descriptor(name, mime, size);
        }
      } else if (isPdf(mime, name)) {
        try {
          const buf = new Uint8Array(await blob.arrayBuffer());
          const text = await extractPdfText(buf);
          if (text.trim().length === 0) {
            extracted = descriptor(name, mime, size);
            status = "unsupported";
          } else {
            extracted = truncate(text);
          }
        } catch (e: any) {
          status = "failed";
          error = `PDF extraction failed: ${e?.message || e}`;
          extracted = descriptor(name, mime, size);
        }
      } else {
        extracted = descriptor(name, mime, size);
        status = "unsupported";
      }
    } catch (e: any) {
      status = "failed";
      error = e?.message || "Extraction error";
      extracted = descriptor(name, mime, size);
    }

    const { error: upErr } = await admin
      .from(table)
      .update({
        extracted_text: extracted,
        extraction_status: status,
        extraction_error: error,
      })
      .eq("id", file_id);
    if (upErr) return json({ error: upErr.message }, 500);

    return json({ success: true, status, length: extracted.length });
  } catch (err: any) {
    console.error("extract-file-text error:", err);
    return json({ error: err?.message ?? "Internal error" }, 500);
  }
});

