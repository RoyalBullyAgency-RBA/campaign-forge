// The check starts its database once more only when the database tool lost touch with it, and
// deletes only stacks it can tell are its own or left by a checkout that's gone.
import { mkdirSync, mkdtempSync, rmSync, symlinkSync, unlinkSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

import {
  destroyWith,
  Failed,
  folderGone,
  isStackId,
  type Listed,
  orphansOf,
  PREFIX,
  sameFolder,
  startedOrOnceMore,
  stacksFrom,
  startReply,
  toDelete,
  type Said,
  type Tools,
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
const full = (c: string) => c.repeat(64);

describe("stacksFrom", () => {
  const listing = (stacks: unknown): Said => ({ ok: true, out: JSON.stringify({ stacks }) });

  it("reads each stack's ID, name and folder", () => {
    const stack = { id: full("a"), name: `${PREFIX}x`, project_root: "/w/.stack", runtime: "x" };
    expect(stacksFrom(listing([stack]))).toEqual([
      { id: full("a"), name: `${PREFIX}x`, root: "/w/.stack" },
    ]);
  });

  it("says nothing when the list failed, wasn't JSON, or had no list of stacks", () => {
    expect(stacksFrom({ ok: false, out: "" })).toBeNull();
    expect(stacksFrom({ ok: true, out: "A new version of Supabase CLI is available" })).toBeNull();
    expect(stacksFrom({ ok: true, out: JSON.stringify({ items: [] }) })).toBeNull();
  });

  it("leaves out a stack without a full ID, and keeps one without a folder as having none", () => {
    const stacks = [
      { name: "n", project_root: "/w" },
      { id: "6b", name: "n", project_root: "/w" },
      { id: full("b"), name: "n" },
    ];
    expect(stacksFrom(listing(stacks))).toEqual([{ id: full("b"), name: "n", root: "" }]);
  });
});

describe("isStackId", () => {
  it("is a full ID only: --stack also takes names and the start of an ID", () => {
    expect(isStackId(full("0"))).toBe(true);
    expect(isStackId("6b")).toBe(false);
    expect(isStackId(`${PREFIX}abc`)).toBe(false);
    expect(isStackId(full("A"))).toBe(false);
  });
});

describe("orphansOf", () => {
  const gone = (folder: string) => folder.startsWith("/gone");

  it("is this script's stacks whose folder is gone", () => {
    const orphan = { id: full("1"), name: `${PREFIX}a`, root: "/gone/.stack" };
    const live = { id: full("2"), name: `${PREFIX}b`, root: "/here/.stack" };
    expect(orphansOf([orphan, live], gone)).toEqual([orphan]);
  });

  it("never names a stack of another name, or one that doesn't say its folder", () => {
    const others = { id: full("3"), name: "default", root: "/gone/.stack" };
    const unsaid = { id: full("4"), name: `${PREFIX}c`, root: "" };
    expect(orphansOf([others, unsaid], () => true)).toEqual([]);
  });
});

describe("folderGone", () => {
  const missing = Object.assign(new Error("ENOENT"), { code: "ENOENT" });
  /** A system where only the given folders exist. */
  const only =
    (...there: string[]) =>
    (path: string) => {
      if (!there.includes(path)) throw missing;
    };

  it("is true only for a folder the system says doesn't exist", () => {
    const here = mkdtempSync(join(tmpdir(), "folder-gone-"));
    expect(folderGone(here)).toBe(false);
    rmSync(here, { recursive: true });
    expect(folderGone(here)).toBe(true);
  });

  it("is false for a folder the system can't read", () => {
    for (const code of ["EPERM", "EACCES", "EBUSY", "EIO"]) {
      const refused = () => {
        throw Object.assign(new Error(code), { code });
      };
      expect(folderGone("/w/.stack", refused, "linux")).toBe(false);
    }
  });

  it("is false on a drive this process can't see, such as another session's substituted drive", () => {
    expect(folderGone("Q:\\nope\\.stack", only("C:\\"), "win32")).toBe(false);
    expect(folderGone("C:\\gone\\.stack", only("C:\\"), "win32")).toBe(true);
    expect(folderGone("/gone/.stack", only("/"), "linux")).toBe(true);
  });

  it("is false on Windows for a folder that isn't a Windows path, such as one from WSL", () => {
    expect(folderGone("/home/w/.stack", only("/", "\\"), "win32")).toBe(false);
    expect(folderGone("\\\\server\\share\\w\\.stack", only("\\\\server\\share\\"), "win32")).toBe(
      true,
    );
  });
});

describe("sameFolder", () => {
  it("matches a folder through a link to it", () => {
    const base = mkdtempSync(join(tmpdir(), "same-folder-"));
    const folder = join(base, "real");
    const link = join(base, "link");
    mkdirSync(folder);
    symlinkSync(folder, link, "junction");
    try {
      expect(sameFolder(link, folder)).toBe(true);
      expect(sameFolder(join(link, "."), folder)).toBe(true);
      expect(sameFolder(base, folder)).toBe(false);
    } finally {
      unlinkSync(link);
      rmSync(base, { recursive: true });
    }
  });

  it.runIf(process.platform === "win32")(
    "matches a folder written in another case on Windows",
    () => {
      const folder = mkdtempSync(join(tmpdir(), "same-folder-"));
      try {
        expect(sameFolder(folder.toUpperCase(), folder.toLowerCase())).toBe(true);
      } finally {
        rmSync(folder, { recursive: true });
      }
    },
  );
});

describe("toDelete", () => {
  const here = (folder: string) => folder === "/w/.stack";
  const stacks = [
    { id: full("1"), name: `${PREFIX}a`, root: "/w/.stack" },
    { id: full("2"), name: `${PREFIX}b`, root: "/elsewhere" },
    { id: full("3"), name: "default", root: "/w/.stack" },
    { id: full("4"), name: "default", root: "/other/.stack" },
  ];

  it("is the kept ID, the kept name's stack, and any stack from this folder", () => {
    expect(toDelete(stacks, { id: full("1"), name: `${PREFIX}b` }, here)).toEqual([
      full("1"),
      full("2"),
      full("3"),
    ]);
  });

  it("finds a stack whose start was stopped before it said its ID, by the name kept first", () => {
    expect(toDelete(stacks, { id: "", name: `${PREFIX}b` }, () => false)).toEqual([full("2")]);
  });

  it("names nothing when nothing was kept and no stack is from this folder", () => {
    expect(toDelete(stacks, { id: "", name: "" }, () => false)).toEqual([]);
  });

  it("keeps everything when the stacks couldn't be listed", () => {
    expect(toDelete(null, { id: full("1"), name: `${PREFIX}a` }, here)).toBeNull();
  });

  it("never passes on a kept ID that isn't a full one, which --stack would read as a prefix", () => {
    const live = [{ id: `6b${full("0").slice(2)}`, name: "default", root: "/someone/.stack" }];
    expect(toDelete(live, { id: "6b", name: "" }, () => false)).toEqual([]);
  });
});

describe("destroyWith", () => {
  const kept = { id: full("1"), name: `${PREFIX}a` };

  function system(options: { folder: boolean; listing: Listed[] | null }) {
    const deleted: string[] = [];
    const said: string[] = [];
    let cleared = false;
    const tools: Tools = {
      folder: () => options.folder,
      kept: () => kept,
      list: () => options.listing,
      here: () => false,
      destroyById: (id) => {
        deleted.push(id);
        return true;
      },
      clear: () => {
        cleared = true;
      },
      say: (line) => said.push(line),
    };
    return { tools, deleted, said, cleared: () => cleared };
  }

  it("deletes this checkout's stacks and clears what pointed at them", () => {
    const run = system({ folder: true, listing: [] });
    expect(destroyWith(run.tools, { id: "", name: "" })).toBe(true);
    expect(run.deleted).toEqual([full("1")]);
    expect(run.cleared()).toBe(true);
  });

  it("keeps .stack when the stacks can't be listed, and says what to delete by hand", () => {
    const run = system({ folder: true, listing: null });
    expect(destroyWith(run.tools, { id: "", name: "" })).toBe(false);
    expect(run.deleted).toEqual([]);
    expect(run.cleared()).toBe(false);
    expect(run.said.join("\n")).toContain(
      `bun x supabase stack destroy --yes --stack ${full("1")}`,
    );
    expect(run.said.join("\n")).toContain(kept.name);
  });

  it("deletes the stack this run started by its ID when .stack went while it ran", () => {
    const run = system({ folder: false, listing: [] });
    expect(destroyWith(run.tools, { id: full("9"), name: `${PREFIX}z` })).toBe(true);
    expect(run.deleted).toEqual([full("9")]);
  });

  it("does nothing when there's no .stack and this run started nothing", () => {
    const run = system({ folder: false, listing: null });
    expect(destroyWith(run.tools, { id: "", name: "" })).toBe(true);
    expect(run.deleted).toEqual([]);
  });
});

describe("startReply", () => {
  it("reads what the start said", () => {
    expect(startReply('{"id":"x"}')).toEqual({ id: "x" });
  });

  it("fails the run with what the start said when that isn't JSON", () => {
    expect(() => startReply("Stack is ready.")).toThrow(Failed);
    expect(() => startReply("Stack is ready.")).toThrow(/Stack is ready\./);
  });
});
