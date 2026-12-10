import { describe, expect, it } from "vitest";

import { keptEmail } from "./email";

describe("keptEmail", () => {
  it("keeps an address as the auth server does: trimmed and in lowercase", () => {
    expect(keptEmail("  Stefan.Marsh@Example.COM ")).toBe("stefan.marsh@example.com");
  });

  it("leaves an address the auth server already keeps as it is", () => {
    expect(keptEmail("stefan@example.com")).toBe("stefan@example.com");
  });
});
