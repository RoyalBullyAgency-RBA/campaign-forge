// Takes are kept against exactly the voice, model and words they were read from, and found again
// only by all three, so a take played again is the one that was paid for.
import { describe, expect, it } from "vitest";

import { takes } from "./takes";

const DALE = { voice: "eric", model: "eleven_v4", line: "This is Dale Whitaker." };

describe("takes", () => {
  it("finds the take kept for exactly the same voice, model and words", () => {
    const kept = takes<string>();
    expect(kept.find(DALE)).toBeUndefined();
    kept.keep(DALE, "take 1");
    expect(kept.find({ ...DALE })).toBe("take 1");
  });

  it("finds none once any of the voice, the model or the words is another", () => {
    const kept = takes<string>();
    kept.keep(DALE, "take 1");
    expect(kept.find({ ...DALE, voice: "sarah" })).toBeUndefined();
    expect(kept.find({ ...DALE, model: "eleven_v3" })).toBeUndefined();
    expect(kept.find({ ...DALE, line: "This is dayl WIT-uh-ker." })).toBeUndefined();
    // Parts that run together the same way are still different takes.
    kept.keep({ voice: "a", model: "bc", line: "d" }, "take 2");
    expect(kept.find({ voice: "ab", model: "c", line: "d" })).toBeUndefined();
  });

  it("keeps the newest take for the same input, in place of the one before", () => {
    const kept = takes<string>();
    kept.keep(DALE, "take 1");
    kept.keep(DALE, "take 2");
    expect(kept.find(DALE)).toBe("take 2");
  });

  it("lets the oldest take go once more are kept than it holds", () => {
    const kept = takes<string>(2);
    const line = (words: string) => ({ ...DALE, line: words });
    kept.keep(line("one"), "1");
    kept.keep(line("two"), "2");
    // Kept again, "one" is the newest, so "two" is the oldest.
    kept.keep(line("one"), "1 again");
    kept.keep(line("three"), "3");
    expect(kept.find(line("two"))).toBeUndefined();
    expect(kept.find(line("one"))).toBe("1 again");
    expect(kept.find(line("three"))).toBe("3");
  });
});
