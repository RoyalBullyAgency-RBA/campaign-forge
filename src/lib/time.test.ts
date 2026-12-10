// Times are written the same wherever the code runs: in the zone given, in one language.
import { describe, expect, it } from "vitest";

import { formatDay, formatMoment, isTimeZone, lastDays } from "./time";

const at = new Date("2026-12-09T23:30:00Z");

describe("formatMoment", () => {
  it("writes a moment in the zone it's given, not the machine's", () => {
    expect(formatMoment(at, "Asia/Manila")).toBe("Dec 10, 2026, 7:30 AM");
    expect(formatMoment(at, "America/New_York")).toBe("Dec 9, 2026, 6:30 PM");
  });
});

describe("formatDay", () => {
  it("writes the day the moment falls on in that zone", () => {
    expect(formatDay(at, "Asia/Manila")).toBe("Dec 10, 2026");
    expect(formatDay(at, "UTC")).toBe("Dec 9, 2026");
  });
});

describe("lastDays", () => {
  it("is the days up to the time it's given", () => {
    expect(lastDays(at, 7)).toEqual({
      from: new Date("2026-12-02T23:30:00Z"),
      to: new Date("2026-12-09T23:30:00Z"),
    });
  });

  it("refuses a period that isn't a whole number of days", () => {
    expect(() => lastDays(at, 0)).toThrow("Not a number of days: 0");
    expect(() => lastDays(at, 1.5)).toThrow("Not a number of days: 1.5");
  });
});

describe("isTimeZone", () => {
  it("takes a zone's name, and nothing else a cookie might bring", () => {
    expect(isTimeZone("Asia/Manila")).toBe(true);
    expect(isTimeZone("UTC")).toBe(true);
    expect(isTimeZone("Not/AZone")).toBe(false);
    expect(isTimeZone("")).toBe(false);
  });
});
