// The server's settings and secrets, read and checked in one place. Lint fails a read of
// `process` anywhere else in src/. Production's values are in Lovable's Secrets; the check and
// `node scripts/dev.ts` set this checkout's own database's instead.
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
