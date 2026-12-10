import { describe, expect, it } from "vitest";

import { doubtText, editedAgo, isReady, needs, needsInShort } from "./clients";

describe("what a client needs to be ready", () => {
  it("needs the name in content and a phone number when it has neither", () => {
    const client = { businessName: null, phone: null };
    expect(isReady(client)).toBe(false);
    expect(needs(client)).toBe("Needs the name in content and a phone number");
    expect(needsInShort(client)).toBe("Needs name and phone");
  });

  it("needs only what's missing", () => {
    const noPhone = { businessName: "Summit Pest Control", phone: null };
    expect(needs(noPhone)).toBe("Needs a phone number");
    expect(needsInShort(noPhone)).toBe("Needs phone");
    const noName = { businessName: null, phone: "(217) 555-0148" };
    expect(needs(noName)).toBe("Needs the name in content");
    expect(needsInShort(noName)).toBe("Needs name");
  });

  it("counts a fact of only spaces as missing", () => {
    expect(isReady({ businessName: "  ", phone: "(217) 555-0148" })).toBe(false);
  });

  it("is ready with both, and needs nothing", () => {
    const client = { businessName: "Riverside Roofing", phone: "(217) 555-0148" };
    expect(isReady(client)).toBe(true);
    expect(needs(client)).toBeNull();
    expect(needsInShort(client)).toBeNull();
  });
});

describe("when a client was last edited", () => {
  const readAt = "2026-12-09T23:30:00Z";

  it("says by whom", () => {
    const client = { editedAt: "2026-12-09T22:55:00Z", editedBy: "Stefan" };
    expect(editedAgo(client, readAt, "UTC")).toBe("35 min ago by Stefan");
  });

  it("says only when, once that teammate has left the team", () => {
    const client = { editedAt: "2026-12-09T23:29:30Z", editedBy: null };
    expect(editedAgo(client, readAt, "UTC")).toBe("just now");
  });
});

describe("a fact marked not sure, in a sentence", () => {
  it("says its note and its source", () => {
    expect(doubtText({ note: "Might be the old office line", source: "2019 flyer" })).toBe(
      "Not sure: Might be the old office line. Source: 2019 flyer",
    );
  });

  it("leaves out what's blank", () => {
    expect(doubtText({ note: "Old line", source: "" })).toBe("Not sure: Old line.");
    expect(doubtText({ note: "", source: "A business card" })).toBe(
      "Not sure: Source: A business card",
    );
    expect(doubtText({ note: "", source: "" })).toBe("Not sure");
  });
});
