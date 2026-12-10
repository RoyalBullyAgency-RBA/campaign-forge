import { describe, expect, it } from "vitest";

import { aRole, initials, roleName } from "./people";

describe("initials", () => {
  it("takes the first letter of the first two words", () => {
    expect(initials("Stefan")).toBe("S");
    expect(initials("priya nair")).toBe("PN");
    expect(initials("  Jordan   Reyes Cruz ")).toBe("JR");
  });

  it("stands in a question mark for a name with no letters", () => {
    expect(initials("   ")).toBe("?");
  });
});

describe("roleName", () => {
  it("writes each role as the app shows it", () => {
    expect([roleName("owner"), roleName("admin"), roleName("member")]).toEqual([
      "Owner",
      "Admin",
      "Member",
    ]);
  });
});

describe("aRole", () => {
  it("puts the article each role's name takes before it", () => {
    expect([aRole("owner"), aRole("admin"), aRole("member")]).toEqual([
      "an Owner",
      "an Admin",
      "a Member",
    ]);
  });
});
