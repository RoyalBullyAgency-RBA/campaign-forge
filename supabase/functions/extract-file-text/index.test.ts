// Pins what extract-file-text does today: only a Bearer token whose claims the
// auth server accepts gets in; the body must name one of four tables with its
// own bucket, a file id and a path; the caller's own client must see the row,
// the row must be the caller's (user_id, or uploaded_by for team files and chat
// attachments) and carry that path; the service role downloads the file and
// writes back extracted_text, extraction_status and extraction_error. Text-like
// files are read as text and PDF through unpdf, each cut at 8000 characters;
// every DOCX fails in mammoth today; anything else, an empty document or a
// failed extraction gets a one-line descriptor instead. The auth server, the database and storage
// are faked at fetch, behind the real Supabase client; the DOCX and PDF files
// are made here, so mammoth and unpdf run for real.

import { assertEquals, assertMatch } from "https://deno.land/std@0.224.0/assert/mod.ts";
import { strToU8, zipSync } from "https://esm.sh/fflate@0.8.2";
import { loadFunction, type RecordedRequest, type Route } from "../_shared/testing/functionHarness.ts";

const URL_BASE = "https://project.example";
const ENV = {
  SUPABASE_URL: URL_BASE,
  SUPABASE_ANON_KEY: "anon-key",
  SUPABASE_SERVICE_ROLE_KEY: "service-role-key",
};
const USER_ID = "b3c4d5e6-f708-4192-a3b4-c5d6e7f8a9b0";
const OTHER_USER_ID = "c4d5e6f7-0819-42a3-b4c5-d6e7f8a9b0c1";
const FILE_ID = "d5e6f708-192a-43b4-c5d6-e7f8a9b0c1d2";
const FILE_PATH = `${USER_ID}/notes.txt`;

const fn = await loadFunction("extract-file-text", ENV);

function base64url(value: unknown): string {
  return btoa(JSON.stringify(value)).replace(/=+$/, "").replace(/\+/g, "-").replace(/\//g, "_");
}

/** An HS256 access token, so getClaims asks the auth server instead of checking a signature. */
function accessToken(claims: Record<string, unknown>): string {
  return `${base64url({ alg: "HS256", typ: "JWT" })}.${base64url(claims)}.ZmFrZS1zaWduYXR1cmU`;
}

const TOKEN = accessToken({ sub: USER_ID, role: "authenticated", aud: "authenticated", exp: 4102444800 });

const BUCKETS = {
  avatar_files: "avatar-files",
  team_files: "team-files",
  product_files: "product-files",
  ai_chat_attachments: "ai-chat-files",
} as const;
type Table = keyof typeof BUCKETS;

const COLUMNS: Record<Table, string> = {
  avatar_files: "id,user_id,file_name,mime_type,size_bytes,file_path",
  product_files: "id,user_id,file_name,mime_type,size_bytes,file_path",
  team_files: "id,uploaded_by,team_id,file_name,mime_type,size_bytes,file_path",
  ai_chat_attachments: "id,uploaded_by,conversation_id,file_name,mime_type,size_bytes,file_path",
};

const DEFAULT_BODY = { table: "avatar_files", bucket: "avatar-files", file_id: FILE_ID, file_path: FILE_PATH };

function extractRequest(body: unknown = DEFAULT_BODY, authorization: string | null = `Bearer ${TOKEN}`) {
  const headers = new Headers({ "Content-Type": "application/json" });
  if (authorization !== null) headers.set("Authorization", authorization);
  return new Request(`${URL_BASE}/functions/v1/extract-file-text`, {
    method: "POST",
    headers,
    body: typeof body === "string" ? body : JSON.stringify(body),
  });
}

/** GoTrue's GET /auth/v1/user answer for a valid access token. */
const signedIn: Route = {
  method: "GET",
  url: `${URL_BASE}/auth/v1/user`,
  respond: () =>
    Response.json({
      id: USER_ID,
      aud: "authenticated",
      role: "authenticated",
      email: "person@example.test",
      app_metadata: { provider: "email", providers: ["email"] },
      user_metadata: {},
      identities: [],
      created_at: "2026-01-01T00:00:00Z",
      updated_at: "2026-01-01T00:00:00Z",
      is_anonymous: false,
    }),
};

/** A file row as the table holds it: user_id for avatar and product files, uploaded_by for the others. */
function fileRow(table: Table, row: Record<string, unknown> = {}): Record<string, unknown> {
  const owner = table === "team_files" || table === "ai_chat_attachments"
    ? { uploaded_by: USER_ID, ...(table === "team_files" ? { team_id: "team-1" } : { conversation_id: "conv-1" }) }
    : { user_id: USER_ID };
  return {
    id: FILE_ID,
    ...owner,
    file_name: "notes.txt",
    mime_type: "text/plain",
    size_bytes: 2048,
    file_path: FILE_PATH,
    ...row,
  };
}

/** PostgREST's error body. */
function postgrestError(message: string, status = 400) {
  return () => Response.json({ code: "42501", details: null, hint: null, message }, { status });
}

/** Storage's error body for a download it refuses. */
const storageMissing = () => Response.json({ statusCode: "404", error: "not_found", message: "Object not found" }, { status: 400 });

interface World {
  table?: Table;
  /** The row the caller's client reads, null when none is visible. */
  row?: Record<string, unknown> | null;
  /** The row read's answer instead of the row. */
  rowRead?: Route["respond"];
  /** The stored file's bytes, or the download's answer. */
  file?: Uint8Array | string | Route["respond"];
  path?: string;
  /** The update's answer. */
  update?: Route["respond"];
}

function routes(world: World = {}): Route[] {
  const table = world.table ?? "avatar_files";
  const row = world.row === undefined ? fileRow(table) : world.row;
  const file = world.file ?? "Plain notes from the brief.";
  return [
    signedIn,
    {
      method: "GET",
      url: `${URL_BASE}/rest/v1/${table}`,
      respond: world.rowRead ?? (() => Response.json(row ? [row] : [])),
    },
    {
      method: "GET",
      url: `${URL_BASE}/storage/v1/object/${BUCKETS[table]}/${world.path ?? FILE_PATH}`,
      respond: typeof file === "function" ? file : () => new Response(typeof file === "string" ? file : new Uint8Array(file)),
    },
    { method: "PATCH", url: `${URL_BASE}/rest/v1/${table}`, respond: world.update ?? (() => new Response(null, { status: 204 })) },
  ];
}

function summary(requests: RecordedRequest[]) {
  return requests.map((r) => `${r.method} ${decodeURIComponent(r.url)}`);
}

function bodyOf(request: RecordedRequest | undefined): unknown {
  return request?.body ? JSON.parse(request.body) : undefined;
}

function updateOf(requests: RecordedRequest[]): unknown {
  return bodyOf(requests.find((r) => r.method === "PATCH"));
}

/** One key of a JSON body, read without trusting its shape. */
function field(body: unknown, key: string): unknown {
  return typeof body === "object" && body !== null && key in body ? Reflect.get(body, key) : undefined;
}

const AUTH = `GET ${URL_BASE}/auth/v1/user`;
function readRow(table: Table) {
  return `GET ${URL_BASE}/rest/v1/${table}?select=${COLUMNS[table]}&id=eq.${FILE_ID}`;
}
function download(table: Table, path = FILE_PATH) {
  return `GET ${URL_BASE}/storage/v1/object/${BUCKETS[table]}/${path}`;
}
function update(table: Table) {
  return `PATCH ${URL_BASE}/rest/v1/${table}?id=eq.${FILE_ID}`;
}

/** Runs one extraction of a stored file with this name and type, and gives back the answer and the row update. */
interface FileFacts {
  file_name: string;
  mime_type?: string | null;
  size_bytes?: number | null;
}

async function extract(file: Uint8Array | string, row: FileFacts) {
  const path = `${USER_ID}/${row.file_name}`;
  const { response, requests } = await fn.call(
    extractRequest({ ...DEFAULT_BODY, file_path: path }),
    routes({ row: fileRow("avatar_files", { ...row, file_path: path }), file, path }),
  );
  const answer: unknown = await response.json();
  return { status: response.status, answer, update: updateOf(requests) };
}

/** A Word document whose body has these paragraphs. */
function docx(paragraphs: string[]): Uint8Array {
  const body = paragraphs.map((text) => `<w:p><w:r><w:t>${text}</w:t></w:r></w:p>`).join("");
  return zipSync({
    "[Content_Types].xml": strToU8(
      `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>` +
        `<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">` +
        `<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>` +
        `<Default Extension="xml" ContentType="application/xml"/>` +
        `<Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/>` +
        `</Types>`,
    ),
    "_rels/.rels": strToU8(
      `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>` +
        `<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">` +
        `<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/>` +
        `</Relationships>`,
    ),
    "word/document.xml": strToU8(
      `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>` +
        `<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body>${body}</w:body></w:document>`,
    ),
  });
}

/** A one-page PDF that shows `text`, with no text at all when it is empty. */
function pdf(text: string): Uint8Array {
  const stream = text ? `BT /F1 24 Tf 72 720 Td (${text}) Tj ET` : "";
  const objects = [
    "<< /Type /Catalog /Pages 2 0 R >>",
    "<< /Type /Pages /Kids [3 0 R] /Count 1 >>",
    "<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >>",
    `<< /Length ${String(stream.length)} >>\nstream\n${stream}\nendstream`,
    "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>",
  ];
  let out = "%PDF-1.4\n";
  const offsets: number[] = [];
  objects.forEach((object, index) => {
    offsets.push(out.length);
    out += `${String(index + 1)} 0 obj\n${object}\nendobj\n`;
  });
  const xref = out.length;
  out += `xref\n0 ${String(objects.length + 1)}\n0000000000 65535 f \n`;
  for (const offset of offsets) out += `${String(offset).padStart(10, "0")} 00000 n \n`;
  out += `trailer\n<< /Size ${String(objects.length + 1)} /Root 1 0 R >>\nstartxref\n${String(xref)}\n%%EOF\n`;
  return strToU8(out);
}

Deno.test("extract-file-text: a preflight gets ok with the CORS headers and calls nothing", async () => {
  const { response, requests } = await fn.call(new Request(`${URL_BASE}/functions/v1/extract-file-text`, { method: "OPTIONS" }));
  assertEquals(response.status, 200);
  assertEquals(await response.text(), "ok");
  assertEquals(response.headers.get("Access-Control-Allow-Origin"), "*");
  assertEquals(response.headers.get("Access-Control-Allow-Headers"), "authorization, x-client-info, apikey, content-type");
  assertEquals(requests, []);
});

Deno.test("extract-file-text: without a Bearer token, or with one that isn't a JWT, it is 401 and calls nothing", async () => {
  for (const authorization of [null, "Basic abc", TOKEN, "Bearer not-a-jwt"]) {
    const { response, requests } = await fn.call(extractRequest(DEFAULT_BODY, authorization), routes());
    assertEquals(response.status, 401, String(authorization));
    assertEquals(await response.json(), { error: "Unauthorized" });
    assertEquals(requests, []);
  }
});

Deno.test("extract-file-text: a token the auth server rejects is 401 after the auth check alone", async () => {
  const rejected: Route = {
    method: "GET",
    url: `${URL_BASE}/auth/v1/user`,
    respond: () => Response.json({ code: 403, error_code: "bad_jwt", msg: "invalid JWT" }, { status: 403 }),
  };
  const { response, requests } = await fn.call(extractRequest(), [rejected]);
  assertEquals(response.status, 401);
  assertEquals(await response.json(), { error: "Unauthorized" });
  assertEquals(summary(requests), [AUTH]);
  assertEquals(requests[0]?.headers.authorization, `Bearer ${TOKEN}`);
  assertEquals(requests[0]?.headers.apikey, "anon-key");
});

Deno.test("extract-file-text: an unknown table, a bucket that isn't the table's, or a missing id or path is 400 after the auth check", async () => {
  const bodies: unknown[] = [
    { ...DEFAULT_BODY, table: "campaign_inputs", bucket: "campaign-inputs" },
    { ...DEFAULT_BODY, bucket: "team-files" },
    { ...DEFAULT_BODY, table: "team_files" },
    { ...DEFAULT_BODY, file_id: "" },
    { ...DEFAULT_BODY, file_path: undefined },
    {},
    "not json",
  ];
  for (const body of bodies) {
    const { response, requests } = await fn.call(extractRequest(body), routes());
    assertEquals(response.status, 400, JSON.stringify(body));
    assertEquals(await response.json(), { error: "Invalid parameters" });
    assertEquals(summary(requests), [AUTH]);
  }
});

Deno.test("extract-file-text: each table's row is read with its own columns by the caller's client, then the service role downloads and updates it", async () => {
  for (const table of Object.keys(BUCKETS) as Table[]) {
    const { response, requests } = await fn.call(
      extractRequest({ table, bucket: BUCKETS[table], file_id: FILE_ID, file_path: FILE_PATH }),
      routes({ table }),
    );
    assertEquals(response.status, 200, table);
    assertEquals(summary(requests), [AUTH, readRow(table), download(table), update(table)]);
    assertEquals(requests.map((r) => [r.headers.authorization, r.headers.apikey]), [
      [`Bearer ${TOKEN}`, "anon-key"],
      [`Bearer ${TOKEN}`, "anon-key"],
      ["Bearer service-role-key", "service-role-key"],
      ["Bearer service-role-key", "service-role-key"],
    ]);
  }
});

Deno.test("extract-file-text: a row read error is 500 with its message, and nothing is downloaded", async () => {
  const { response, requests } = await fn.call(extractRequest(), routes({ rowRead: postgrestError("permission denied for table avatar_files", 403) }));
  assertEquals(response.status, 500);
  assertEquals(await response.json(), { error: "permission denied for table avatar_files" });
  assertEquals(summary(requests), [AUTH, readRow("avatar_files")]);
});

Deno.test("extract-file-text: a row the caller can't see is 403", async () => {
  const { response, requests } = await fn.call(extractRequest(), routes({ row: null }));
  assertEquals(response.status, 403);
  assertEquals(await response.json(), { error: "File not found or not authorized" });
  assertEquals(summary(requests), [AUTH, readRow("avatar_files")]);
});

Deno.test("extract-file-text: a row someone else owns is 403, by user_id or by uploaded_by", async () => {
  const cases: Array<[Table, Record<string, unknown>]> = [
    ["avatar_files", { user_id: OTHER_USER_ID }],
    ["product_files", { user_id: OTHER_USER_ID }],
    // A team file or chat attachment is judged by uploaded_by alone, even when user_id is the caller's.
    ["team_files", { uploaded_by: OTHER_USER_ID, user_id: USER_ID }],
    ["ai_chat_attachments", { uploaded_by: OTHER_USER_ID, user_id: USER_ID }],
  ];
  for (const [table, owner] of cases) {
    const { response, requests } = await fn.call(
      extractRequest({ table, bucket: BUCKETS[table], file_id: FILE_ID, file_path: FILE_PATH }),
      routes({ table, row: fileRow(table, owner) }),
    );
    assertEquals(response.status, 403, table);
    assertEquals(await response.json(), { error: "Not authorized" });
    assertEquals(summary(requests), [AUTH, readRow(table)]);
  }
});

Deno.test("extract-file-text: a path that isn't the row's is 400, and nothing is downloaded", async () => {
  const { response, requests } = await fn.call(extractRequest({ ...DEFAULT_BODY, file_path: `${USER_ID}/other.txt` }), routes());
  assertEquals(response.status, 400);
  assertEquals(await response.json(), { error: "Path mismatch" });
  assertEquals(summary(requests), [AUTH, readRow("avatar_files")]);
});

Deno.test("extract-file-text: a failed download marks the row failed and is 500, with \"{}\" as storage's message", async () => {
  // storage-js reads no JSON for a download, so its error's message is the Response stringified: "{}".
  const { response, requests } = await fn.call(extractRequest(), routes({ file: storageMissing }));
  assertEquals(response.status, 500);
  assertEquals(await response.json(), { error: "{}" });
  assertEquals(summary(requests), [AUTH, readRow("avatar_files"), download("avatar_files"), update("avatar_files")]);
  assertEquals(updateOf(requests), { extraction_status: "failed", extraction_error: "{}" });
});

Deno.test("extract-file-text: a text file is stored as its text, complete, and the answer gives its length", async () => {
  const { response, requests, logs } = await fn.call(extractRequest(), routes());
  assertEquals(response.status, 200);
  assertEquals(response.headers.get("Content-Type"), "application/json");
  assertEquals(await response.json(), { success: true, status: "complete", length: 27 });
  assertEquals(updateOf(requests), { extracted_text: "Plain notes from the brief.", extraction_status: "complete", extraction_error: null });
  assertEquals(logs, []);
});

Deno.test("extract-file-text: text is cut at 8000 characters with a truncated marker", async () => {
  const exact = await extract("a".repeat(8000), { file_name: "exact.txt" });
  assertEquals(exact.answer, { success: true, status: "complete", length: 8000 });
  const long = await extract(`${"b".repeat(8000)}tail`, { file_name: "long.txt" });
  assertEquals(long.answer, { success: true, status: "complete", length: 8016 });
  assertEquals(long.update, { extracted_text: `${"b".repeat(8000)}\n... [truncated]`, extraction_status: "complete", extraction_error: null });
});

Deno.test("extract-file-text: a file is read as text by a text/ type, a listed type or a listed extension, in any case", async () => {
  const cases: FileFacts[] = [
    { file_name: "page", mime_type: "TEXT/HTML" },
    { file_name: "data", mime_type: "application/json" },
    { file_name: "feed", mime_type: "application/x-yaml" },
    { file_name: "list.CSV", mime_type: "application/octet-stream" },
    { file_name: "settings.env", mime_type: null },
  ];
  for (const row of cases) {
    const { answer, update } = await extract("key: value", row);
    assertEquals(answer, { success: true, status: "complete", length: 10 }, JSON.stringify(row));
    assertEquals(update, { extracted_text: "key: value", extraction_status: "complete", extraction_error: null });
  }
});

Deno.test("extract-file-text: any other file gets a descriptor, unsupported, sized by the row or else by the download", async () => {
  const image = await extract(new Uint8Array(10), { file_name: "photo.png", mime_type: "image/png", size_bytes: 3145728 });
  assertEquals(image.answer, { success: true, status: "unsupported", length: 49 });
  assertEquals(image.update, {
    extracted_text: "[File: photo.png, type: image/png, size: 3.00 MB]",
    extraction_status: "unsupported",
    extraction_error: null,
  });
  // With no size on the row, the download's size is used; with no type, it says unknown.
  const unsized = await extract(new Uint8Array(524288), { file_name: "blob.bin", mime_type: null, size_bytes: null });
  assertEquals(unsized.update, {
    extracted_text: "[File: blob.bin, type: unknown, size: 0.50 MB]",
    extraction_status: "unsupported",
    extraction_error: null,
  });
});

Deno.test("extract-file-text: every Word document, found by its type or by .docx, is failed with the descriptor, still 200", async () => {
  // The denonext build of mammoth takes only a path or a buffer, not the arrayBuffer the function
  // passes, so a readable document, an empty one and a broken one all fail the same way today.
  const cases: Array<[Uint8Array | string, FileFacts]> = [
    [docx(["Launch plan", "Second paragraph"]), {
      file_name: "plan",
      mime_type: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
    }],
    [docx(["Launch plan"]), { file_name: "plan.DOCX", mime_type: "application/octet-stream" }],
    [docx([]), { file_name: "blank.docx", mime_type: null }],
    ["not a zip", { file_name: "broken.docx", mime_type: null }],
  ];
  for (const [file, row] of cases) {
    const { status, answer, update } = await extract(file, { ...row, size_bytes: 1048576 });
    const descriptor = `[File: ${row.file_name}, type: ${row.mime_type ?? "unknown"}, size: 1.00 MB]`;
    assertEquals(status, 200);
    assertEquals(answer, { success: true, status: "failed", length: descriptor.length });
    assertEquals(update, {
      extracted_text: descriptor,
      extraction_status: "failed",
      extraction_error: "DOCX extraction failed: Could not find file in options",
    });
  }
});

Deno.test("extract-file-text: a PDF is stored as its text, found by its type or by .pdf", async () => {
  const byType = await extract(pdf("Quarterly results"), { file_name: "report", mime_type: "application/pdf" });
  assertEquals(byType.update, { extracted_text: "Quarterly results", extraction_status: "complete", extraction_error: null });
  const byName = await extract(pdf("Quarterly results"), { file_name: "report.PDF", mime_type: "application/octet-stream" });
  assertEquals(byName.answer, { success: true, status: "complete", length: 17 });
});

Deno.test("extract-file-text: a PDF with no text gets the descriptor, unsupported", async () => {
  const { update } = await extract(pdf(""), { file_name: "scan.pdf", mime_type: "application/pdf", size_bytes: 2097152 });
  assertEquals(update, { extracted_text: "[File: scan.pdf, type: application/pdf, size: 2.00 MB]", extraction_status: "unsupported", extraction_error: null });
});

Deno.test("extract-file-text: a PDF unpdf can't read is failed with its message and the descriptor", async () => {
  const { answer, update } = await extract("not a pdf", { file_name: "broken.pdf", mime_type: "application/pdf", size_bytes: 2097152 });
  assertEquals(field(answer, "status"), "failed");
  assertEquals(field(update, "extracted_text"), "[File: broken.pdf, type: application/pdf, size: 2.00 MB]");
  assertMatch(String(field(update, "extraction_error")), /^PDF extraction failed: ./);
});

Deno.test("extract-file-text: a failed update is 500 with its message", async () => {
  const { response } = await fn.call(extractRequest(), routes({ update: postgrestError("column \"extracted_text\" does not exist") }));
  assertEquals(response.status, 500);
  assertEquals(await response.json(), { error: "column \"extracted_text\" does not exist" });
});
