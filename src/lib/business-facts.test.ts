import { describe, expect, it } from "vitest";

import { BUSINESS_CHANGES } from "./business-facts";

describe("a client's business facts as a save changes them", () => {
  it("takes every email address the form's email field takes", () => {
    for (const email of [
      "office@riversideroofingil.com",
      "dispatch=roof@example.com",
      "o'brien+jobs@example.co",
      "front.desk@mail.example-roofing.com",
    ]) {
      expect(BUSINESS_CHANGES.parse({ email })).toEqual({ email });
    }
  });

  it("refuses what the form's email field refuses", () => {
    for (const email of ["not an email", "two@@example.com", "@example.com", "office@"]) {
      expect(BUSINESS_CHANGES.safeParse({ email }).success).toBe(false);
    }
  });

  it("holds a fact without the spaces around it, and takes a blank one away", () => {
    expect(BUSINESS_CHANGES.parse({ phone: " (217) 555-0148 ", address: "  " })).toEqual({
      phone: "(217) 555-0148",
      address: null,
    });
  });

  it("leaves out a fact the save doesn't change", () => {
    expect(BUSINESS_CHANGES.parse({ phone: "(217) 555-0148" })).toEqual({
      phone: "(217) 555-0148",
    });
  });
});
