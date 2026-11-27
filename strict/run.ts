// Runs every strict tool on the whole repo and reports what each finds.
// Usage: bun run strict
import {
  baselinePath,
  exceededCounts,
  neverAllowedCounts,
  printBaseline,
  readBaseline,
  staleCounts,
  type Excess,
} from "./baseline.ts";
import { eslint, found } from "./eslint.ts";
import { writeDenoTypes } from "./process.ts";
import { denoCheck, denoLint, imports, tsc, tscFunctions, tscNode, withoutGenerated, type Problem } from "./tools.ts";

if (process.argv.length > 2) {
  console.error("bun run strict takes no arguments: it always checks the whole repo");
  process.exit(2);
}

const denoTypes = writeDenoTypes();
const linted = denoTypes.then(() => eslint(baselinePath));

async function eslintProblems(): Promise<Problem[]> {
  return (await linted).flatMap(({ file, messages }) =>
    messages.map(
      ({ ruleId, message, line, column }): Problem => ({
        files: [file],
        line,
        column,
        rule: ruleId ?? (message.includes("noInlineConfig") ? "noInlineConfig" : "eslint"),
        message: message.replaceAll(/\s+/g, " "),
      }),
    ),
  );
}

const checkedByDeno = denoCheck("strict/deno.json");

let neverAllowed: Excess[] = [];
let exceeded: Excess[] = [];
let stale: Excess[] = [];

/** ESLint itself reports what exceeds the baseline. */
async function baselineProblems(): Promise<Problem[]> {
  const baseline = readBaseline();
  neverAllowed = neverAllowedCounts(baseline);
  const results = await linted;
  exceeded = exceededCounts(baseline, found(results));
  stale = staleCounts(baseline, found(results));
  const problem = (kind: string, { file, rule, allowed, actual }: Excess): Problem => ({
    files: [file],
    rule: kind,
    message: `${rule}: allowed ${String(allowed)}, actual ${String(actual)}`,
  });
  return [
    ...neverAllowed.map((excess) => problem("never allowed", excess)),
    ...stale.map((excess) => problem("stale", excess)),
  ];
}

const tools: [string, Promise<Problem[]>][] = [
  ["tsc src", tsc("strict/tsconfig.app.json")],
  ["tsc config, e2e, strict", tscNode("strict/tsconfig.node.json")],
  ["deno check", checkedByDeno],
  ["tsc functions, beyond deno check", denoTypes.then(() => tscFunctions("strict/tsconfig.functions.json", checkedByDeno))],
  ["eslint", eslintProblems()],
  ["baseline", baselineProblems()],
  ["deno lint", denoLint("strict/deno.json")],
  ["dependency-cruiser", imports("strict/dependency-cruiser.js")],
];
const results = await Promise.allSettled(tools.map(([, problems]) => problems));

let total = 0;
let broken = 0;
const perFile = new Map<string, Map<string, number>>();
const summary: string[] = [];

for (const [index, result] of results.entries()) {
  const tool = tools[index]?.[0] ?? "";
  if (result.status === "rejected") {
    broken += 1;
    console.log(`\n${tool} could not run: ${String(result.reason)}`);
    summary.push(`${"broken".padStart(6)}  ${tool}`);
    continue;
  }
  const problems = withoutGenerated(result.value);
  total += problems.length;
  summary.push(`${String(problems.length).padStart(6)}  ${tool}`);
  const rules = new Map<string, number>();
  for (const { files, line, column, rule, message } of problems) {
    const [file] = files;
    rules.set(rule, (rules.get(rule) ?? 0) + 1);
    const counts = perFile.get(file) ?? new Map<string, number>();
    perFile.set(file, counts.set(tool, (counts.get(tool) ?? 0) + 1));
    const place = line === undefined ? file : [file, line, column ?? 1].join(":");
    console.log(`${place}  ${tool}  ${rule}  ${message}`);
  }
  for (const [rule, count] of [...rules].sort((a, b) => b[1] - a[1])) {
    summary.push(`${String(count).padStart(14)}  ${rule}`);
  }
}

console.log("\nPer file");
for (const [file, counts] of [...perFile].sort(([a], [b]) => a.localeCompare(b))) {
  const sum = [...counts.values()].reduce((a, b) => a + b, 0);
  const parts = [...counts].map(([tool, count]) => `${tool} ${String(count)}`);
  console.log(`${String(sum).padStart(6)}  ${file}  (${parts.join("; ")})`);
}
console.log(`\nPer tool\n${summary.join("\n")}`);
console.log(`\n${String(total)} problems in ${String(perFile.size)} files, ${String(broken)} tools could not run`);

printBaseline({ neverAllowed, stale, raised: [], exceeded });
process.exitCode = total > 0 || broken > 0 ? 1 : 0;
