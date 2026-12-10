// Takes: each line ElevenLabs read aloud, kept against exactly what it was read from, the voice, the
// model and the words, so hearing the same again plays the take kept and spends no more credits.
// Anything else asked is a new take.

/** What a take is read from. Any change to any of it is another take. */
export type TakeOf = { voice: string; model: string; line: string };

/** The most takes kept at once: the oldest goes when another is kept past it. */
export const TAKES_KEPT = 50;

/** Takes kept, by what each was read from. */
export type Takes<T> = {
  /** The take read from exactly this, or undefined when none is kept. */
  find: (of: TakeOf) => T | undefined;
  /** Keeps this take as the one read from this, in place of any kept before. */
  keep: (of: TakeOf, take: T) => void;
};

const keyOf = (of: TakeOf): string => JSON.stringify([of.voice, of.model, of.line]);

export function takes<T>(most = TAKES_KEPT): Takes<T> {
  const kept = new Map<string, T>();
  return {
    find: (of) => kept.get(keyOf(of)),
    keep: (of, take) => {
      const key = keyOf(of);
      kept.delete(key);
      kept.set(key, take);
      for (const oldest of kept.keys()) {
        if (kept.size <= most) break;
        kept.delete(oldest);
      }
    },
  };
}
