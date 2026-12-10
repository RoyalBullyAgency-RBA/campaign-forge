// Times are written the same wherever the code runs: in the zone given, in one language.
import { describe, expect, it } from "vitest";

import { formatAgo, formatDay, formatMoment, isTimeZone, lastDays } from "./time";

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

describe("formatAgo", () => {
  const before = (ms: number) => new Date(at.getTime() - ms);
  const minutes = 60 * 1000;

  it("says just now for the last minute, and for a moment the clock puts after now", () => {
    expect(formatAgo(before(59 * 1000), at, "UTC")).toBe("just now");
    expect(formatAgo(before(-5 * 1000), at, "UTC")).toBe("just now");
  });

  it("counts minutes for the last hour", () => {
    expect(formatAgo(before(35 * minutes), at, "UTC")).toBe("35 min ago");
  });

  it("counts hours the same day, in the zone it's given", () => {
    expect(formatAgo(before(60 * minutes), at, "UTC")).toBe("1 hour ago");
    expect(formatAgo(before(150 * minutes), at, "UTC")).toBe("2 hours ago");
    // 23:30 UTC is 7:30 AM in Manila, so 9 hours before is yesterday there.
    expect(formatAgo(before(9 * 60 * minutes), at, "UTC")).toBe("9 hours ago");
    expect(formatAgo(before(9 * 60 * minutes), at, "Asia/Manila")).toBe("yesterday");
  });

  it("says yesterday for the day before, and the day itself before that", () => {
    expect(formatAgo(new Date("2026-12-08T01:00:00Z"), at, "UTC")).toBe("yesterday");
    expect(formatAgo(new Date("2026-12-07T23:00:00Z"), at, "UTC")).toBe("Dec 7, 2026");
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
