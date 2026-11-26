// The baseline holds the ESLint problems that may stay, as counts per file and rule.
import { join } from "node:path";
import type { FileResult } from "./eslint.ts";
import { readIfPresent, root } from "./process.ts";

type Counts = Map<string, Map<string, number>>;

export interface Excess {
  file: string;
  rule: string;
  allowed: number;
  actual: number;
}

export const baselinePath = "strict/eslint-baseline.json";
/** ESLint only ever lowers the counts with this. */
export const pruneCommand = `pnpm exec eslint --config strict/eslint.config.js --suppressions-location ${baselinePath} --prune-suppressions .`;

/** Inline suppressions are never allowed. */
function isNeverAllowed(rule: string): boolean {
  return rule === "no-warning-comments" || rule === "@typescript-eslint/ban-ts-comment";
}

function entriesOf(value: unknown, source: string): [string, unknown][] {
  if (typeof value !== "object" || value === null || Array.isArray(value)) throw new Error(`${source} is not an object`);
  return Object.entries(value);
}

function parseBaseline(json: string, source: string): Counts {
  const counts: Counts = new Map();
  for (const [file, rules] of entriesOf(JSON.parse(json), source)) {
    const perRule = new Map<string, number>();
    for (const [rule, entry] of entriesOf(rules, `${source}: ${file}`)) {
      const count = new Map(entriesOf(entry, `${source}: ${rule} in ${file}`)).get("count");
      if (typeof count !== "number" || !Number.isInteger(count) || count < 1) {
        throw new Error(`${source}: the count of ${rule} in ${file} is not a whole number above 0`);
      }
      perRule.set(rule, count);
    }
    counts.set(file, perRule);
  }
  return counts;
}

export function readBaseline(): Counts {
  const json = readIfPresent(join(root, baselinePath));
  if (json === undefined) throw new Error(`${baselinePath} is missing`);
  return parseBaseline(json, baselinePath);
}

/** Entries for what the baseline may not hold at all. */
export function neverAllowedCounts(baseline: Counts): Excess[] {
  return [...baseline].flatMap(([file, rules]) =>
    [...rules]
      .filter(([rule]) => isNeverAllowed(rule))
      .map(([rule, actual]) => ({ file, rule, allowed: 0, actual })),
  );
}

/** Where ESLint finds more than the baseline has. */
export function exceededCounts(baseline: Counts, results: FileResult[]): Excess[] {
  return results.flatMap(({ file, counts }) =>
    [...counts]
      .map(([rule, actual]) => ({ file, rule, allowed: baseline.get(file)?.get(rule) ?? 0, actual }))
      .filter(({ allowed, actual }) => actual > allowed),
  );
}

/** Where the baseline has more than ESLint finds. */
export function staleCounts(baseline: Counts, results: FileResult[]): Excess[] {
  const byFile = new Map(results.map((result) => [result.file, result]));
  const stale: Excess[] = [];
  for (const [file, rules] of baseline) {
    const result = byFile.get(file);
    if (result?.unreadable) continue;
    for (const [rule, allowed] of rules) {
      const actual = result?.counts.get(rule) ?? 0;
      if (actual < allowed) stale.push({ file, rule, allowed, actual });
    }
  }
  return stale;
}

/** Last, and short, so that the end of the output always has the counts. */
export function printExcess(title: string, excesses: Excess[], limit: number): void {
  if (excesses.length === 0) return;
  const shown = excesses.slice(0, limit);
  console.log(`
${title}`);
  for (const { file, rule, allowed, actual } of shown) {
    console.log(`${file}  ${rule}  allowed ${String(allowed)}  actual ${String(actual)}`);
  }
  if (excesses.length > shown.length) console.log(`and ${String(excesses.length - shown.length)} more`);
}

/** Prints the three lists, the counts that exceed the baseline last. */
export function printBaseline(neverAllowed: Excess[], stale: Excess[], exceeded: Excess[]): void {
  printExcess(`Fewer problems than the baseline allows: run ${pruneCommand}`, stale, 8);
  printExcess("Never allowed in the baseline", neverAllowed, 12);
  printExcess("More problems than the baseline allows", exceeded, 25);
}
