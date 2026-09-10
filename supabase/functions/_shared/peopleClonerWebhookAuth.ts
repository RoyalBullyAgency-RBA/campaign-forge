// Phase 6: versioned HMAC verification for the (not yet operational) People
// Cloner webhook receiver.
//
// Contract v1 — headers on every delivery:
//   X-PeopleCloner-Signature: v1=<hex HMAC-SHA256>
//   X-PeopleCloner-Timestamp: <unix seconds>
//   X-PeopleCloner-Event-Id:  <opaque, stable per event, <=200 chars>
//
// Signed payload string: `v1:<timestamp>:<raw request body>`
// Key: the shared secret stored as PEOPLE_CLONER_WEBHOOK_SECRET on both sides.
//
// Rules enforced here:
//   * missing secret            -> receiver is DISABLED (503). Never open.
//   * timestamp skew > 300s     -> rejected (replay protection).
//   * signature mismatch        -> rejected, constant-time comparison.
//   * event id required         -> the caller deduplicates on it.

export const WEBHOOK_TOLERANCE_SECONDS = 300;

export type WebhookVerdict =
  | { ok: true; eventId: string }
  | { ok: false; status: number; code: string };

function timingSafeEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

export async function signPayload(secret: string, timestamp: number, body: string): Promise<string> {
  const key = await crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"],
  );
  const mac = await crypto.subtle.sign(
    "HMAC",
    key,
    new TextEncoder().encode(`v1:${timestamp}:${body}`),
  );
  return Array.from(new Uint8Array(mac))
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}

export async function verifyWebhook(
  headers: Headers,
  rawBody: string,
  secret: string | undefined,
  nowSeconds = Math.floor(Date.now() / 1000),
): Promise<WebhookVerdict> {
  if (!secret) return { ok: false, status: 503, code: "webhook_not_enabled" };

  const signature = headers.get("X-PeopleCloner-Signature") ?? "";
  const timestampRaw = headers.get("X-PeopleCloner-Timestamp") ?? "";
  const eventId = (headers.get("X-PeopleCloner-Event-Id") ?? "").trim();

  if (!signature.startsWith("v1=")) return { ok: false, status: 401, code: "bad_signature_format" };
  if (!eventId || eventId.length > 200) return { ok: false, status: 400, code: "missing_event_id" };

  const timestamp = Number(timestampRaw);
  if (!Number.isFinite(timestamp)) return { ok: false, status: 400, code: "bad_timestamp" };
  if (Math.abs(nowSeconds - timestamp) > WEBHOOK_TOLERANCE_SECONDS) {
    return { ok: false, status: 401, code: "timestamp_out_of_tolerance" };
  }

  const expected = await signPayload(secret, timestamp, rawBody);
  if (!timingSafeEqual(signature.slice(3), expected)) {
    return { ok: false, status: 401, code: "signature_mismatch" };
  }

  return { ok: true, eventId };
}
