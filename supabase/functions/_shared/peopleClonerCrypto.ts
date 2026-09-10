// AES-256-GCM encryption for the People Cloner bearer credential.
//
// PEOPLE_CLONER_CREDENTIAL_ENCRYPTION_KEY may be either:
//   * base64 (standard or url-safe) of exactly 32 raw bytes, or
//   * any other high-entropy string, in which case a 32-byte key is derived
//     deterministically with SHA-256.
// A fresh 12-byte IV is generated per encryption. IV and ciphertext are
// base64-encoded before storage. The plaintext credential is never logged,
// returned, or persisted.

function b64Decode(input: string): Uint8Array {
  const normalized = input.replace(/-/g, "+").replace(/_/g, "/");
  const padded = normalized + "=".repeat((4 - (normalized.length % 4)) % 4);
  const bin = atob(padded);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

function b64Encode(bytes: Uint8Array): string {
  let s = "";
  for (const b of bytes) s += String.fromCharCode(b);
  return btoa(s);
}

function toArrayBufferView(u8: Uint8Array): Uint8Array<ArrayBuffer> {
  const ab = new ArrayBuffer(u8.byteLength);
  const view = new Uint8Array(ab);
  view.set(u8);
  return view;
}

async function keyMaterial(rawKey: string): Promise<Uint8Array> {
  if (/^[A-Za-z0-9+/\-_]+={0,2}$/.test(rawKey)) {
    try {
      const decoded = b64Decode(rawKey);
      if (decoded.length === 32) return decoded;
    } catch {
      // fall through to derivation
    }
  }
  const digest = await crypto.subtle.digest(
    "SHA-256",
    toArrayBufferView(new TextEncoder().encode(rawKey)),
  );
  return new Uint8Array(digest);
}

const keyCache = new Map<string, CryptoKey>();

async function getKey(rawKey: string): Promise<CryptoKey> {
  const cached = keyCache.get(rawKey);
  if (cached) return cached;
  const material = await keyMaterial(rawKey);
  const key = await crypto.subtle.importKey(
    "raw",
    toArrayBufferView(material),
    { name: "AES-GCM" },
    false,
    ["encrypt", "decrypt"],
  );
  keyCache.set(rawKey, key);
  return key;
}

export interface EncryptedCredential {
  ciphertext: string;
  iv: string;
  keyVersion: number;
}

export function credentialKeyVersion(): number {
  const raw = Deno.env.get("PEOPLE_CLONER_CREDENTIAL_KEY_VERSION") ?? "1";
  const parsed = Number.parseInt(raw, 10);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : 1;
}

export function requireEncryptionKey(): string {
  const key = Deno.env.get("PEOPLE_CLONER_CREDENTIAL_ENCRYPTION_KEY") ?? "";
  if (!key.trim()) {
    throw new Error("missing_encryption_key");
  }
  return key;
}

export async function encryptCredential(
  plaintext: string,
  rawKey: string,
): Promise<EncryptedCredential> {
  const key = await getKey(rawKey);
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const cipher = await crypto.subtle.encrypt(
    { name: "AES-GCM", iv: toArrayBufferView(iv) },
    key,
    toArrayBufferView(new TextEncoder().encode(plaintext)),
  );
  return {
    ciphertext: b64Encode(new Uint8Array(cipher)),
    iv: b64Encode(iv),
    keyVersion: credentialKeyVersion(),
  };
}

export async function decryptCredential(
  ciphertextB64: string,
  ivB64: string,
  rawKey: string,
): Promise<string> {
  const key = await getKey(rawKey);
  const plain = await crypto.subtle.decrypt(
    { name: "AES-GCM", iv: toArrayBufferView(b64Decode(ivB64)) },
    key,
    toArrayBufferView(b64Decode(ciphertextB64)),
  );
  return new TextDecoder().decode(plain);
}

/** Non-sensitive display fragment stored alongside connection metadata. */
export function tokenPrefix(token: string): string {
  return token.slice(0, 11);
}

/** Shape guard for People Cloner credentials. */
export function isValidTokenShape(token: string): boolean {
  return /^pc_live_[A-Za-z0-9._\-]{16,256}$/.test(token);
}
