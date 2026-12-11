// The check starts its database once more only when the database tool lost touch with it, and
// deletes only stacks it can tell are its own or left by a checkout that's gone.
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

import {
  folderGone,
  orphansOf,
  ownStacks,
  PREFIX,
  startedOrOnceMore,
  stacksFrom,
  type Said,
} from "../../scripts/stack.ts";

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

// What a start deletes: never a stack it can't tell is its own or orphaned.
describe("stacksFrom", () => {
  const listing = (stacks: unknown): Said => ({ ok: true, out: JSON.stringify({ stacks }) });

  it("reads each stack's ID, name and folder", () => {
    const stack = { id: "a1", name: `${PREFIX}x`, project_root: "/w/.stack", runtime: "docker" };
    expect(stacksFrom(listing([stack]))).toEqual([
      { id: "a1", name: `${PREFIX}x`, root: "/w/.stack" },
    ]);
  });

  it("says nothing when the list failed, wasn't JSON, or had no list of stacks", () => {
    expect(stacksFrom({ ok: false, out: "" })).toBeNull();
    expect(stacksFrom({ ok: true, out: "A new version of Supabase CLI is available" })).toBeNull();
    expect(stacksFrom({ ok: true, out: JSON.stringify({ items: [] }) })).toBeNull();
  });

  it("leaves out a stack without an ID, and keeps one without a folder as having none", () => {
    expect(
      stacksFrom(
        listing([
          { name: "n", project_root: "/w" },
          { id: "b2", name: "n" },
        ]),
      ),
    ).toEqual([{ id: "b2", name: "n", root: "" }]);
  });
});

describe("orphansOf", () => {
  const gone = (folder: string) => folder.startsWith("/gone");

  it("is this script's stacks whose folder is gone", () => {
    const orphan = { id: "1", name: `${PREFIX}a`, root: "/gone/.stack" };
    const live = { id: "2", name: `${PREFIX}b`, root: "/here/.stack" };
    expect(orphansOf([orphan, live], gone)).toEqual([orphan]);
  });

  it("never names a stack of another name, or one that doesn't say its folder", () => {
    const others = { id: "3", name: "default", root: "/gone/.stack" };
    const unsaid = { id: "4", name: `${PREFIX}c`, root: "" };
    expect(orphansOf([others, unsaid], () => true)).toEqual([]);
  });
});

describe("folderGone", () => {
  it("is true only for a folder the system says doesn't exist", () => {
    const here = mkdtempSync(join(tmpdir(), "folder-gone-"));
    expect(folderGone(here)).toBe(false);
    rmSync(here, { recursive: true });
    expect(folderGone(here)).toBe(true);
  });

  it("is false for a folder the system can't read, or on a drive that's offline", () => {
    for (const code of ["EPERM", "EACCES", "EBUSY", "EIO"]) {
      const refused = () => {
        throw Object.assign(new Error(code), { code });
      };
      expect(folderGone("/w/.stack", refused)).toBe(false);
    }
  });
});

describe("ownStacks", () => {
  const here = (folder: string) => folder === "/w/.stack";
  const stacks = [
    { id: "kept", name: `${PREFIX}a`, root: "/w/.stack" },
    { id: "named", name: `${PREFIX}b`, root: "/elsewhere" },
    { id: "same-folder", name: "default", root: "/w/.stack" },
    { id: "someone-else", name: "default", root: "/other/.stack" },
  ];

  it("is the kept ID, the kept name's stack, and any stack from this folder", () => {
    expect(ownStacks(stacks, { id: "kept", name: `${PREFIX}b` }, here)).toEqual([
      "kept",
      "named",
      "same-folder",
    ]);
  });

  it("finds a stack whose start was stopped before it said its ID, by the name kept first", () => {
    expect(ownStacks(stacks, { id: "", name: `${PREFIX}b` }, () => false)).toEqual(["named"]);
  });

  it("names nothing when nothing was kept and no stack is from this folder", () => {
    expect(ownStacks(stacks, { id: "", name: "" }, () => false)).toEqual([]);
  });
});
