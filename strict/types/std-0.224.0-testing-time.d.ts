// The parts of https://deno.land/std@0.224.0/testing/time.ts the function tests use.

/** Replaces Date, setTimeout and setInterval with a clock that moves only when told to, until `restore`. */
export declare class FakeTime {
  constructor(start?: number | string | Date | null);
  /** Runs the next timer due, moving the clock to it, after pending microtasks; false when no timer is waiting. */
  nextAsync(): Promise<boolean>;
  restore(): void;
}
