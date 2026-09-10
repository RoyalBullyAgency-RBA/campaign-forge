// AES-GCM encrypt/decrypt for Meta tokens using Web Crypto.
// META_TOKEN_ENCRYPTION_KEY must be base64 (standard or url-safe) of 32 raw
// bytes (AES-256). Fresh 12-byte IV per encryption. IVs and ciphertexts are
// base64-encoded before storage.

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

/**
 * Copy a Uint8Array onto a fresh ArrayBuffer so its type is
 * `Uint8Array<ArrayBuffer>` (never `SharedArrayBuffer`). Web Crypto's
 * BufferSource requires the ArrayBuffer variant; this avoids any cast.
 */
function toArrayBufferView(u8: Uint8Array): Uint8Array<ArrayBuffer> {
  const ab = new ArrayBuffer(u8.byteLength);
  const view = new Uint8Array(ab);
  view.set(u8);
  return view;
}

let cachedKey: CryptoKey | null = null;
let cachedKeyMaterialLen = 0;

async function getKey(rawKeyB64: string): Promise<CryptoKey> {
  if (cachedKey) return cachedKey;
  const raw = b64Decode(rawKeyB64);
  if (raw.length !== 32) {
    throw new Error(
      `META_TOKEN_ENCRYPTION_KEY must be base64 of exactly 32 bytes (AES-256). Got ${raw.length} bytes.`,
    );
  }
  cachedKeyMaterialLen = raw.length;
  cachedKey = await crypto.subtle.importKey(
    "raw",
    toArrayBufferView(raw),
    { name: "AES-GCM" },
    false,
    ["encrypt", "decrypt"],
  );
  return cachedKey;
}

export interface EncryptedToken {
  ciphertext: string; // base64
  iv: string; // base64
  version: number;
}

export async function encryptToken(
  plaintext: string,
  rawKeyB64: string,
): Promise<EncryptedToken> {
  const key = await getKey(rawKeyB64);
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const enc = new TextEncoder().encode(plaintext);
  const cipher = await crypto.subtle.encrypt(
    { name: "AES-GCM", iv: toArrayBufferView(iv) },
    key,
    toArrayBufferView(enc),
  );
  return {
    ciphertext: b64Encode(new Uint8Array(cipher)),
    iv: b64Encode(iv),
    version: 1,
  };
}

export async function decryptToken(
  ciphertextB64: string,
  ivB64: string,
  rawKeyB64: string,
): Promise<string> {
  const key = await getKey(rawKeyB64);
  const iv = b64Decode(ivB64);
  const cipher = b64Decode(ciphertextB64);
  const plain = await crypto.subtle.decrypt(
    { name: "AES-GCM", iv: toArrayBufferView(iv) },
    key,
    toArrayBufferView(cipher),
  );
  return new TextDecoder().decode(plain);
}

// Test helper only. Not exported for production paths.
export function _debugKeyLen(): number {
  return cachedKeyMaterialLen;
}
