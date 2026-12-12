// The server's settings and secrets, read and checked in one place. Lint fails a read of
// `process` anywhere else in src/. Production's values are in Lovable's Secrets; the check and
// `node scripts/dev.ts` set this checkout's own database's instead, and send ElevenLabs and Leonardo
// calls to their fakes.
import { z } from "zod";

const Env = z.object({
  SUPABASE_URL: z.url(),
  SUPABASE_PUBLISHABLE_KEY: z.string().min(20),
});

export type ServerEnv = z.infer<typeof Env>;

/** The server's settings, or an error that names each one missing or wrong. */
export function serverEnv(): ServerEnv {
  const read = Env.safeParse({
    SUPABASE_URL: process.env["SUPABASE_URL"],
    SUPABASE_PUBLISHABLE_KEY: process.env["SUPABASE_PUBLISHABLE_KEY"],
  });
  if (!read.success) {
    const wrong = read.error.issues.map((issue) => issue.path.join(".")).join(", ");
    throw new Error(`The server's settings are missing or wrong: ${wrong}.`);
  }
  return read.data;
}

const ElevenLabsEnv = z.object({
  ELEVENLABS_URL: z.url().default("https://api.elevenlabs.io"),
  ELEVENLABS_API_KEY: z.string().min(1),
});

export type ElevenLabsSettings = z.infer<typeof ElevenLabsEnv>;

/**
 * Where ElevenLabs is and the agency account's key, which src/server/services/elevenlabs.ts calls
 * it with. Read only when the app talks to ElevenLabs, so the rest of the app works before its key
 * is in Lovable's Secrets.
 */
export function elevenLabsEnv(): ElevenLabsSettings {
  const read = ElevenLabsEnv.safeParse({
    ELEVENLABS_URL: process.env["ELEVENLABS_URL"] || undefined,
    ELEVENLABS_API_KEY: process.env["ELEVENLABS_API_KEY"] || undefined,
  });
  if (!read.success) {
    const wrong = read.error.issues.map((issue) => issue.path.join(".")).join(", ");
    throw new Error(`The server's ElevenLabs settings are missing or wrong: ${wrong}.`);
  }
  return read.data;
}

const LeonardoEnv = z.object({
  LEONARDO_URL: z.url().default("https://cloud.leonardo.ai"),
  LEONARDO_API_KEY: z.string().min(1),
});

export type LeonardoSettings = z.infer<typeof LeonardoEnv>;

/**
 * Where Leonardo is and the agency account's key, which src/server/services/leonardo.ts calls it
 * with. Read only when the app asks Leonardo for something, so the rest of the app works before its
 * key is in Lovable's Secrets.
 */
export function leonardoEnv(): LeonardoSettings {
  const read = LeonardoEnv.safeParse({
    LEONARDO_URL: process.env["LEONARDO_URL"] || undefined,
    LEONARDO_API_KEY: process.env["LEONARDO_API_KEY"] || undefined,
  });
  if (!read.success) {
    const wrong = read.error.issues.map((issue) => issue.path.join(".")).join(", ");
    throw new Error(`The server's Leonardo settings are missing or wrong: ${wrong}.`);
  }
  return read.data;
}
