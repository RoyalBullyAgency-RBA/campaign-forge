// The check starts its database once, and once more only when the CLI lost touch with it.
import { describe, expect, it } from "vitest";

import { type Said, startedOrOnceMore } from "../../scripts/stack.ts";

const up: Said = { ok: true, out: "{}" };
const lost: Said = {
  ok: false,
  out: "Owner response unavailable; the request outcome is uncertain: ECONNRESET",
};
const migration: Said = {
  ok: false,
  out: 'ERROR: column "phone" of relation "clients" contains null values',
};

/** Starts with these answers in turn, and says how many starts it took and what was said. */
function starting(...answers: Said[]) {
  const said: string[] = [];
  const left = [...answers];
  const result = startedOrOnceMore(
    () => left.shift() ?? up,
    (line) => said.push(line),
  );
  return { result, starts: answers.length - left.length, said };
}

describe("starting the check's database", () => {
  it("starts once when the start works, and says nothing", () => {
    expect(starting(up)).toEqual({ result: up, starts: 1, said: [] });
  });

  it("doesn't try a migration that failed again", () => {
    expect(starting(migration, up)).toEqual({ result: migration, starts: 1, said: [] });
  });

  it("starts once more when the CLI lost touch with its stack, and says so", () => {
    const { result, starts, said } = starting(lost, up);
    expect(result).toBe(up);
    expect(starts).toBe(2);
    expect(said.join()).toContain("started once more");
  });

  it("fails when the second start loses touch too", () => {
    expect(starting(lost, lost, up)).toMatchObject({ result: lost, starts: 2 });
  });
});
