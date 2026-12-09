// What a run of the journeys leaves in .proof/proof.json: each journey, how it ended, and its
// screenshots in order. The reporter (reporter.ts) writes it.
import { z } from "zod";

/** What one screenshot was of: its name, its file beside proof.json, and the page's path when it was taken. */
export const Shot = z.object({ name: z.string(), file: z.string(), screen: z.string() });
export type Shot = z.infer<typeof Shot>;

export const Proof = z.object({
  journeys: z.array(
    z.object({
      title: z.string(),
      file: z.string(),
      status: z.string(),
      shots: z.array(Shot),
    }),
  ),
});
export type Proof = z.infer<typeof Proof>;
