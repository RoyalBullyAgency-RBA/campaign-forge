// The check starts its database once more only when the database tool lost touch with it.
import { describe, expect, it } from "vitest";

import { startedOrOnceMore, type Said } from "../../scripts/stack.ts";

function starts(...answers: Said[]) {
  const said: string[] = [];
  let tries = 0;
  const startOnce = () => {
    const answer = answers[tries];
    tries += 1;
    if (!answer) throw new Error("started more often than the test expected");
    return answer;
  };
  return { startOnce, said, tries: () => tries, say: (line: string) => said.push(line) };
}

const lost: Said = {
  ok: false,
  out: "Owner response unavailable; the request outcome is uncertain ... ECONNRESET",
};

describe("startedOrOnceMore", () => {
  it("starts once when the start works", () => {
    const run = starts({ ok: true, out: "{}" });
    expect(startedOrOnceMore(run.startOnce, run.say)).toEqual({ ok: true, out: "{}" });
    expect(run.tries()).toBe(1);
    expect(run.said).toEqual([]);
  });

  it("starts once more, and says so, when the tool lost touch with the stack", () => {
    const run = starts(lost, { ok: true, out: "{}" });
    expect(startedOrOnceMore(run.startOnce, run.say).ok).toBe(true);
    expect(run.tries()).toBe(2);
    expect(run.said).toEqual([expect.stringContaining("started once more")]);
  });

  it("lets any other failure stand, such as a migration's", () => {
    const failed = { ok: false, out: 'ERROR: column "owner" contains null values' };
    const run = starts(failed);
    expect(startedOrOnceMore(run.startOnce, run.say)).toEqual(failed);
    expect(run.tries()).toBe(1);
  });

  it("tries no more than twice", () => {
    const run = starts(lost, lost);
    expect(startedOrOnceMore(run.startOnce, run.say)).toEqual(lost);
    expect(run.tries()).toBe(2);
  });
});
