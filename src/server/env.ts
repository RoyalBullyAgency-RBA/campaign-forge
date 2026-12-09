// The server's secrets. Only src/server/ may read process.env, and only through here.
import { z } from "zod";

const schema = z.object({
  ELEVENLABS_API_KEY: z
    .string()
    .min(1, "ELEVENLABS_API_KEY isn't set. Add it in Lovable's Secrets."),
  // Tests point this at a fake ElevenLabs; production uses the real one.
  ELEVENLABS_BASE_URL: z.url().default("https://api.elevenlabs.io"),
});

export type ServerEnv = z.infer<typeof schema>;

export function serverEnv(): ServerEnv {
  return schema.parse({
    ELEVENLABS_API_KEY: process.env["ELEVENLABS_API_KEY"],
    ELEVENLABS_BASE_URL: process.env["ELEVENLABS_BASE_URL"],
  });
}
