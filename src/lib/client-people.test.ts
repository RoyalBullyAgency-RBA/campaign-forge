import { describe, expect, it } from "vitest";

import { nameLine, personForm } from "./client-people";

describe("nameLine", () => {
  it("says the name as written when nothing says how it sounds", () => {
    expect(nameLine("Dale Whitaker", "")).toBe("This is Dale Whitaker.");
    expect(nameLine("  Dale Whitaker ", "   ")).toBe("This is Dale Whitaker.");
  });

  it("says the name the way it was typed to sound, in its place", () => {
    expect(nameLine("Dale Whitaker", " dayl WIT-uh-ker ")).toBe("This is dayl WIT-uh-ker.");
  });
});

describe("personForm", () => {
  it("sends how the name is said, blank when it's read as written", () => {
    const save = { name: "Dale", title: "", voice: "v1", kept: [], added: [] };
    expect(personForm({ client: "c" }, { ...save, sayAs: "dayl" }).get("sayAs")).toBe("dayl");
    expect(personForm({ id: "p", version: 2 }, { ...save, sayAs: "" }).get("sayAs")).toBe("");
  });
});
