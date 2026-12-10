// The one place a time becomes words or a period. Each takes the time it works on, and the time
// zone to write it in, so the page the server renders and the one the browser renders say the
// same. Lint fails toLocale*String, Intl's date formats and date libraries' formatting elsewhere.

/** One language for every time the app writes. */
const LANGUAGE = "en-US";

const DAY_MS = 24 * 60 * 60 * 1000;

/** A stretch of time: from its start up to, not including, its end. */
export type Period = { from: Date; to: Date };

/** The `days` days up to `now`. Work it out once, from the `now` the entry point was given. */
export function lastDays(now: Date, days: number): Period {
  if (!Number.isInteger(days) || days < 1) throw new Error(`Not a number of days: ${days}`);
  return { from: new Date(now.getTime() - days * DAY_MS), to: new Date(now.getTime()) };
}

/** A moment, as in "Dec 10, 2026, 3:04 PM", in the time zone given, such as "Asia/Manila". */
export function formatMoment(at: Date, timeZone: string): string {
  return new Intl.DateTimeFormat(LANGUAGE, {
    timeZone,
    year: "numeric",
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
  }).format(at);
}

/** The day a moment falls on, as in "Dec 10, 2026", in the time zone given. */
export function formatDay(at: Date, timeZone: string): string {
  return new Intl.DateTimeFormat(LANGUAGE, {
    timeZone,
    year: "numeric",
    month: "short",
    day: "numeric",
  }).format(at);
}

/** The time zone a page is written in until the browser has said its own. */
export const FIRST_TIME_ZONE = "UTC";

/** The time zone this browser is set to, as in "Asia/Manila". Only a browser asks. */
export const browserTimeZone = (): string => new Intl.DateTimeFormat().resolvedOptions().timeZone;

/** Whether `zone` names a time zone times can be written in, such as one a cookie brought. */
export function isTimeZone(zone: string): boolean {
  try {
    return new Intl.DateTimeFormat(LANGUAGE, { timeZone: zone }).resolvedOptions().timeZone !== "";
  } catch (error) {
    if (error instanceof RangeError) return false;
    throw error;
  }
}
