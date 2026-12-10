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

const MINUTE_MS = 60 * 1000;
const HOUR_MS = 60 * MINUTE_MS;

/** The calendar day a moment falls on in the time zone given, as a count of days. */
function dayNumber(at: Date, timeZone: string): number {
  const parts = new Intl.DateTimeFormat(LANGUAGE, {
    timeZone,
    year: "numeric",
    month: "numeric",
    day: "numeric",
  }).formatToParts(at);
  const part = (type: Intl.DateTimeFormatPartTypes) =>
    Number(parts.find((each) => each.type === type)?.value);
  return Date.UTC(part("year"), part("month") - 1, part("day")) / DAY_MS;
}

/**
 * How long before `now` a moment was: "just now", "35 min ago", "2 hours ago" the same day,
 * "yesterday", and before that its day, as in "Dec 2, 2026". Days are the time zone's own.
 */
export function formatAgo(at: Date, now: Date, timeZone: string): string {
  const since = now.getTime() - at.getTime();
  if (since < MINUTE_MS) return "just now";
  if (since < HOUR_MS) return `${Math.floor(since / MINUTE_MS)} min ago`;
  const days = dayNumber(now, timeZone) - dayNumber(at, timeZone);
  if (days === 0) {
    const hours = Math.floor(since / HOUR_MS);
    return hours === 1 ? "1 hour ago" : `${hours} hours ago`;
  }
  if (days === 1) return "yesterday";
  return formatDay(at, timeZone);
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
