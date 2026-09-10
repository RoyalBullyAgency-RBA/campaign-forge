// Verify Meta signed_request bodies used for deauth + data-deletion callbacks.
// Signed request format: `<base64url_hmac>.<base64url_json_payload>`.

function b64UrlDecode(input: string): Uint8Array {
  const norm = input.replace(/-/g, "+").replace(/_/g, "/");
  const padded = norm + "=".repeat((4 - (norm.length % 4)) % 4);
  const bin = atob(padded);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

function constantTimeEqual(a: Uint8Array, b: Uint8Array): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a[i] ^ b[i];
  return diff === 0;
}

export interface SignedRequestPayload {
  user_id?: string;
  algorithm?: string;
  issued_at?: number;
  [k: string]: unknown;
}

export interface VerifiedSignedRequest {
  ok: boolean;
  payload?: SignedRequestPayload;
  reason?: string;
}

export async function verifySignedRequest(
  signedRequest: string,
  appSecret: string,
): Promise<VerifiedSignedRequest> {
  if (typeof signedRequest !== "string" || signedRequest.length === 0) {
    return { ok: false, reason: "missing" };
  }
  const parts = signedRequest.split(".");
  if (parts.length !== 2) return { ok: false, reason: "malformed" };
  const [sigB64, payloadB64] = parts;

  let providedSig: Uint8Array;
  let payloadRaw: Uint8Array;
  try {
    providedSig = b64UrlDecode(sigB64);
    payloadRaw = b64UrlDecode(payloadB64);
  } catch {
    return { ok: false, reason: "decode_failed" };
  }

  let payload: SignedRequestPayload;
  try {
    payload = JSON.parse(new TextDecoder().decode(payloadRaw)) as SignedRequestPayload;
  } catch {
    return { ok: false, reason: "payload_not_json" };
  }

  if (payload.algorithm !== "HMAC-SHA256") {
    return { ok: false, reason: "unsupported_algorithm" };
  }

  const key = await crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(appSecret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"],
  );
  const expected = new Uint8Array(
    await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(payloadB64)),
  );

  if (!constantTimeEqual(providedSig, expected)) {
    return { ok: false, reason: "bad_signature" };
  }

  return { ok: true, payload };
}
