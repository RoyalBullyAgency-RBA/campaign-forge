// A guard against work the check repeats. With CHECK_TRACE=<file>, every tool the check starts (strict/process.ts) and
// every build of the app for the fake runs (e2e/serve.ts) appends one line to the file: the tool and what it was given.
// `node strict/trace.ts <file>` then fails, naming them, on lines that appear more than once: the same tool given the
// same input, twice in one run. CI traces every job but the strict suite's, whose tests run the tools on purpose.
import { appendFileSync, readFileSync } from "node:fs";

export function trace(line: string, file = process.env["CHECK_TRACE"]): void {
  if (file !== undefined && file !== "") appendFileSync(file, `${line}\n`);
}

/** Repeats that cost less than avoiding them would, each with why. */
const allowed = new Map([
  [
    "deno types",
    "about 0.1 s: bun run lint and bun run strict:presets each write deno's types, since either runs alone too, and " +
      "telling whether they changed takes deno --version, which is slower",
  ],
]);

/** Each line that appears more than once, with how often, besides the allowed ones. */
export function repeats(lines: readonly string[]): string[] {
  const counts = new Map<string, number>();
  for (const line of lines) if (line !== "" && !allowed.has(line)) counts.set(line, (counts.get(line) ?? 0) + 1);
  return [...counts].filter(([, count]) => count > 1).map(([line, count]) => `${String(count)} times: ${line}`);
}

if (import.meta.main) {
  const file = process.argv[2] ?? "";
  const lines = file === "" ? [] : readFileSync(file, "utf8").split("\n");
  const found = repeats(lines);
  console.log(`traced ${String(lines.filter(Boolean).length)} tool runs and builds`);
  for (const line of found) console.error(`ran more than once: ${line}`);
  process.exit(found.length > 0 ? 1 : 0);
}
