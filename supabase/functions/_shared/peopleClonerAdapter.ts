// Internal adapter around the People Cloner provider API.
//
// Everything that touches the remote origin goes through this module so tests
// can substitute a deterministic fake. It enforces:
//   * a hard request timeout,
//   * manual redirect handling (never follow a redirect off the configured
//     origin),
//   * a maximum response size,
//   * strict JSON parsing.
//
// It never logs the bearer credential or any Markdown content.

export const REQUEST_TIMEOUT_MS = 15_000;
export const MAX_RESPONSE_BYTES = 2 * 1024 * 1024; // 2 MiB per response

export type ProviderErrorKind =
  | "unauthorized" // 401/403 -> credential revoked
  | "not_found" // 404
  | "retryable" // 429 / 5xx / timeout / network
  | "validation"; // malformed payload, oversized, bad redirect

export class ProviderError extends Error {
  readonly kind: ProviderErrorKind;
  readonly status: number | null;
  readonly code: string;
  constructor(kind: ProviderErrorKind, code: string, status: number | null = null) {
    super(code);
    this.name = "ProviderError";
    this.kind = kind;
    this.code = code;
    this.status = status;
  }
}

export interface ProviderPersonSummary {
  externalPersonId: string;
  displayName: string;
  availability?: string;
}

export interface ProviderProfileFile {
  filename: string;
  content: string;
}

export interface ProviderProfile {
  externalPersonId: string;
  externalProfileId: string;
  version: number;
  schemaVersion: number;
  publishedAt: string | null;
  lastConsentUpdatedAt: string | null;
  allowOutputRetention: boolean;
  files: ProviderProfileFile[];
}

export interface PeopleClonerAdapter {
  listPeople(): Promise<ProviderPersonSummary[]>;
  getPublishedProfile(externalPersonId: string): Promise<ProviderProfile>;
}

export const REQUIRED_FILENAMES = [
  "00-start-here.md",
  "01-personal-background.md",
  "02-writing-style.md",
  "03-speaking-style.md",
  "04-examples.md",
  "05-accuracy-notes.md",
] as const;

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function isUuid(value: unknown): value is string {
  return typeof value === "string" && UUID_RE.test(value);
}

function str(value: unknown): string | null {
  return typeof value === "string" && value.trim() ? value.trim() : null;
}

function pick(obj: Record<string, unknown>, keys: string[]): unknown {
  for (const k of keys) {
    if (obj[k] !== undefined && obj[k] !== null) return obj[k];
  }
  return undefined;
}

export function parsePersonSummary(raw: unknown): ProviderPersonSummary {
  if (!raw || typeof raw !== "object") {
    throw new ProviderError("validation", "invalid_person_shape");
  }
  const o = raw as Record<string, unknown>;
  const id = pick(o, ["id", "person_id", "personId", "external_person_id"]);
  if (!isUuid(id)) throw new ProviderError("validation", "invalid_person_id");
  const name =
    str(pick(o, ["display_name", "displayName", "name", "full_name"])) ?? "Unnamed person";
  const availability = str(pick(o, ["availability", "status"])) ?? undefined;
  return { externalPersonId: id, displayName: name.slice(0, 200), availability };
}

export function parseProfile(externalPersonId: string, raw: unknown): ProviderProfile {
  if (!raw || typeof raw !== "object") {
    throw new ProviderError("validation", "invalid_profile_shape");
  }
  const envelope = raw as Record<string, unknown>;
  const body = (envelope.profile && typeof envelope.profile === "object"
    ? envelope.profile
    : envelope) as Record<string, unknown>;

  const profileId = pick(body, ["id", "profile_id", "profileId", "external_profile_id"]);
  if (!isUuid(profileId)) throw new ProviderError("validation", "invalid_profile_id");

  const versionRaw = pick(body, ["version", "version_number", "versionNumber"]);
  const version = typeof versionRaw === "number" ? versionRaw : Number.parseInt(String(versionRaw), 10);
  if (!Number.isInteger(version) || version < 1) {
    throw new ProviderError("validation", "invalid_version");
  }

  const schemaRaw = pick(body, ["schema_version", "schemaVersion"]) ?? 1;
  const schemaVersion = typeof schemaRaw === "number"
    ? schemaRaw
    : Number.parseInt(String(schemaRaw), 10);
  if (!Number.isInteger(schemaVersion) || schemaVersion < 1) {
    throw new ProviderError("validation", "invalid_schema_version");
  }

  const consent = (body.consent && typeof body.consent === "object"
    ? body.consent
    : {}) as Record<string, unknown>;
  const retentionRaw = pick(body, ["allow_output_retention", "allowOutputRetention"]) ??
    pick(consent, ["allow_output_retention", "allowOutputRetention"]);
  if (retentionRaw !== undefined && typeof retentionRaw !== "boolean") {
    throw new ProviderError("validation", "invalid_consent_flag");
  }

  const filesRaw = pick(body, ["files", "documents"]);
  const files = normalizeFiles(filesRaw);

  return {
    externalPersonId,
    externalProfileId: profileId,
    version,
    schemaVersion,
    publishedAt: str(pick(body, ["published_at", "publishedAt"])),
    lastConsentUpdatedAt:
      str(pick(body, ["last_consent_updated_at", "lastConsentUpdatedAt"])) ??
      str(pick(consent, ["updated_at", "updatedAt"])),
    allowOutputRetention: retentionRaw === true,
    files,
  };
}

export const MAX_FILE_CHARS = 400_000;

function normalizeFiles(raw: unknown): ProviderProfileFile[] {
  const out = new Map<string, string>();

  const add = (filename: unknown, content: unknown) => {
    const name = str(filename);
    if (!name) throw new ProviderError("validation", "invalid_filename");
    if (!(REQUIRED_FILENAMES as readonly string[]).includes(name)) {
      throw new ProviderError("validation", "unexpected_filename");
    }
    if (typeof content !== "string" || !content.trim()) {
      throw new ProviderError("validation", "empty_file_content");
    }
    if (content.length > MAX_FILE_CHARS) {
      throw new ProviderError("validation", "file_too_large");
    }
    if (out.has(name)) throw new ProviderError("validation", "duplicate_filename");
    out.set(name, content);
  };

  if (Array.isArray(raw)) {
    for (const entry of raw) {
      if (!entry || typeof entry !== "object") {
        throw new ProviderError("validation", "invalid_file_entry");
      }
      const o = entry as Record<string, unknown>;
      add(pick(o, ["filename", "name", "path"]), pick(o, ["content", "body", "markdown"]));
    }
  } else if (raw && typeof raw === "object") {
    for (const [k, v] of Object.entries(raw as Record<string, unknown>)) add(k, v);
  } else {
    throw new ProviderError("validation", "missing_files");
  }

  for (const required of REQUIRED_FILENAMES) {
    if (!out.has(required)) throw new ProviderError("validation", "missing_required_file");
  }

  return REQUIRED_FILENAMES.map((filename) => ({ filename, content: out.get(filename)! }));
}

export async function sha256Hex(content: string): Promise<string> {
  const bytes = new TextEncoder().encode(content);
  const buf = new ArrayBuffer(bytes.byteLength);
  new Uint8Array(buf).set(bytes);
  const digest = await crypto.subtle.digest("SHA-256", buf);
  return Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}

interface HttpAdapterOptions {
  baseUrl: string;
  token: string;
  fetchImpl?: typeof fetch;
  timeoutMs?: number;
}

async function requestJson(
  opts: Required<Pick<HttpAdapterOptions, "baseUrl" | "token">> & {
    fetchImpl: typeof fetch;
    timeoutMs: number;
  },
  path: string,
): Promise<unknown> {
  const base = new URL(opts.baseUrl);
  const url = new URL(path, base);
  if (url.origin !== base.origin) {
    throw new ProviderError("validation", "cross_origin_request");
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), opts.timeoutMs);
  let res: Response;
  try {
    res = await opts.fetchImpl(url.toString(), {
      method: "GET",
      redirect: "manual",
      signal: controller.signal,
      headers: {
        Authorization: `Bearer ${opts.token}`,
        Accept: "application/json",
      },
    });
  } catch (_e) {
    throw new ProviderError("retryable", "network_or_timeout");
  } finally {
    clearTimeout(timer);
  }

  if (res.status >= 300 && res.status < 400) {
    const location = res.headers.get("location") ?? "";
    let sameOrigin = false;
    try {
      sameOrigin = new URL(location, base).origin === base.origin;
    } catch {
      sameOrigin = false;
    }
    throw new ProviderError("validation", sameOrigin ? "unexpected_redirect" : "cross_origin_redirect", res.status);
  }
  if (res.status === 401 || res.status === 403) {
    throw new ProviderError("unauthorized", "credential_rejected", res.status);
  }
  if (res.status === 404) {
    throw new ProviderError("not_found", "person_not_found", res.status);
  }
  if (res.status === 429 || res.status >= 500) {
    throw new ProviderError("retryable", "provider_unavailable", res.status);
  }
  if (!res.ok) {
    throw new ProviderError("validation", "unexpected_status", res.status);
  }

  const declared = Number.parseInt(res.headers.get("content-length") ?? "", 10);
  if (Number.isFinite(declared) && declared > MAX_RESPONSE_BYTES) {
    throw new ProviderError("validation", "response_too_large", res.status);
  }

  const text = await res.text();
  if (text.length > MAX_RESPONSE_BYTES) {
    throw new ProviderError("validation", "response_too_large", res.status);
  }
  try {
    return JSON.parse(text);
  } catch {
    throw new ProviderError("validation", "invalid_json", res.status);
  }
}

export function createHttpAdapter(opts: HttpAdapterOptions): PeopleClonerAdapter {
  const cfg = {
    baseUrl: opts.baseUrl,
    token: opts.token,
    fetchImpl: opts.fetchImpl ?? fetch,
    timeoutMs: opts.timeoutMs ?? REQUEST_TIMEOUT_MS,
  };

  return {
    async listPeople() {
      const raw = await requestJson(cfg, "/api/integrations/v1/people");
      const list = Array.isArray(raw)
        ? raw
        : raw && typeof raw === "object"
        ? ((raw as Record<string, unknown>).people ??
          (raw as Record<string, unknown>).data ??
          (raw as Record<string, unknown>).items)
        : undefined;
      if (!Array.isArray(list)) throw new ProviderError("validation", "invalid_list_shape");
      return list.map(parsePersonSummary);
    },
    async getPublishedProfile(externalPersonId: string) {
      if (!isUuid(externalPersonId)) {
        throw new ProviderError("validation", "invalid_person_id");
      }
      const raw = await requestJson(
        cfg,
        `/api/integrations/v1/people/${externalPersonId}/profile`,
      );
      return parseProfile(externalPersonId, raw);
    },
  };
}
