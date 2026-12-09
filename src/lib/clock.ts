// The app's one clock. Everything that needs the time asks here, so tests can hold it still.

let fixed: Date | null = null;

export function now(): Date {
  return fixed ? new Date(fixed.getTime()) : new Date();
}

/** Tests only: hold the clock at `at`, or release it with null. */
export function holdClock(at: Date | null) {
  fixed = at;
}

export function timeAgo(at: Date): string {
  const min = Math.round((now().getTime() - at.getTime()) / 60_000);
  if (min < 1) return "just now";
  if (min < 60) return `${min} min ago`;
  const h = Math.round(min / 60);
  if (h < 24) return `${h} hour${h === 1 ? "" : "s"} ago`;
  const d = Math.round(h / 24);
  if (d < 7) return d === 1 ? "yesterday" : `${d} days ago`;
  return `on ${shortDate(at)}`;
}

export function shortDate(at: Date): string {
  return at.toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" });
}

/** A database timestamp as a Date. */
export function parseTimestamp(iso: string): Date {
  const at = new Date(iso);
  if (Number.isNaN(at.getTime())) throw new Error(`Not a timestamp: ${iso}`);
  return at;
}
