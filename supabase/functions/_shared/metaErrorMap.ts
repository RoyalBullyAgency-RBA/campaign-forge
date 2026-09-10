// Normalize Meta Graph API errors into safe categories our publisher can
// react to. Nothing here logs raw tokens, headers, or full response bodies.

export type MetaErrorCategory =
  | "reconnect_required" // token invalid/expired/revoked
  | "permission_missing" // required scope/task missing
  | "rate_limited"       // transient, backoff
  | "server_error"       // transient upstream 5xx
  | "invalid_media"      // permanent — bad media
  | "policy_rejected"    // permanent — Meta policy
  | "invalid_content"    // permanent — caption/limits
  | "not_found"          // wrong ID/deleted
  | "unknown";

export interface NormalizedMetaError {
  category: MetaErrorCategory;
  transient: boolean;
  httpStatus: number;
  code: number | null;
  subcode: number | null;
  sanitizedMessage: string;
}

const RECONNECT_CODES = new Set([190, 102, 463, 464, 467]); // OAuth family
const PERMISSION_CODES = new Set([10, 200, 294, 299, 3, 106]);
const RATE_LIMIT_CODES = new Set([4, 17, 32, 613, 80004, 80001, 80002, 80003]);
const INVALID_MEDIA_CODES = new Set([36001, 2207003, 2207004, 2207005, 2207006, 2207020, 2207026, 2207052]);
const POLICY_CODES = new Set([368, 1500, 1487]);
const NOT_FOUND_CODES = new Set([100, 803]);

function truncate(input: string, n = 260): string {
  if (input.length <= n) return input;
  return input.slice(0, n - 1) + "…";
}

function sanitize(msg: string | null | undefined): string {
  if (!msg) return "Meta returned an unspecified error.";
  return truncate(
    msg
      .replace(/access_token=[^&\s"]+/gi, "access_token=***")
      .replace(/EAA[A-Za-z0-9]{10,}/g, "***")
      .replace(/[?&](appsecret_proof|access_token)=[^&\s"]+/gi, ""),
  );
}

export function normalizeMetaError(res: {
  ok: boolean;
  status: number;
  errorCode?: string;
  errorSubcode?: string;
  errorTypeMessage?: string;
}): NormalizedMetaError {
  const code = res.errorCode != null && res.errorCode !== "" ? Number(res.errorCode) : null;
  const subcode = res.errorSubcode != null && res.errorSubcode !== "" ? Number(res.errorSubcode) : null;
  const msg = sanitize(res.errorTypeMessage);
  const http = res.status;

  if (code !== null && RECONNECT_CODES.has(code)) {
    return { category: "reconnect_required", transient: false, httpStatus: http, code, subcode, sanitizedMessage: "Meta connection needs to be reconnected." };
  }
  if (code !== null && PERMISSION_CODES.has(code)) {
    return { category: "permission_missing", transient: false, httpStatus: http, code, subcode, sanitizedMessage: "Meta permission missing for this destination." };
  }
  if (http === 429 || (code !== null && RATE_LIMIT_CODES.has(code))) {
    return { category: "rate_limited", transient: true, httpStatus: http, code, subcode, sanitizedMessage: "Meta rate limit reached. Will retry." };
  }
  if (http >= 500) {
    return { category: "server_error", transient: true, httpStatus: http, code, subcode, sanitizedMessage: "Meta server error. Will retry." };
  }
  if (code !== null && INVALID_MEDIA_CODES.has(code)) {
    return { category: "invalid_media", transient: false, httpStatus: http, code, subcode, sanitizedMessage: `Meta rejected the image: ${msg}` };
  }
  if (code !== null && POLICY_CODES.has(code)) {
    return { category: "policy_rejected", transient: false, httpStatus: http, code, subcode, sanitizedMessage: "Meta rejected the post for policy reasons." };
  }
  if (code !== null && NOT_FOUND_CODES.has(code)) {
    return { category: "not_found", transient: false, httpStatus: http, code, subcode, sanitizedMessage: "Meta could not find the destination." };
  }
  if (http >= 400 && http < 500) {
    return { category: "invalid_content", transient: false, httpStatus: http, code, subcode, sanitizedMessage: msg };
  }
  return { category: "unknown", transient: true, httpStatus: http, code, subcode, sanitizedMessage: msg };
}

export function computeBackoff(attempt: number): number {
  // Exponential backoff with jitter, capped at 1 hour.
  const base = Math.min(60 * 60, Math.pow(2, attempt) * 30); // seconds
  const jitter = Math.random() * base * 0.25;
  return Math.round((base + jitter) * 1000); // milliseconds
}

export { sanitize as sanitizeUpstreamMessage };
