import { describe, expect, it } from "vitest";

import { FIRST_PAGE, nextPage } from "./next-page";

describe("nextPage", () => {
  it("goes to the page that was asked for", () => {
    expect(nextPage("/settings/account")).toBe("/settings/account");
    expect(nextPage("/settings/account?tab=1")).toBe("/settings/account?tab=1");
  });

  it("goes to the first page when none was asked for", () => {
    expect(nextPage(undefined)).toBe(FIRST_PAGE);
    expect(nextPage("")).toBe(FIRST_PAGE);
  });

  it("never goes to another site", () => {
    expect(nextPage("https://elsewhere.example/")).toBe(FIRST_PAGE);
    expect(nextPage("//elsewhere.example/")).toBe(FIRST_PAGE);
    expect(nextPage("/\\elsewhere.example/")).toBe(FIRST_PAGE);
  });

  it("doesn't go back to the sign-in page", () => {
    expect(nextPage("/sign-in")).toBe(FIRST_PAGE);
    expect(nextPage("/sign-in?next=%2Fdashboard")).toBe(FIRST_PAGE);
  });
});
