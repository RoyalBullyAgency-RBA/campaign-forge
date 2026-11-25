// Runs every strict tool on the whole repo and reports what each finds.
// Usage: pnpm strict
import { readdirSync } from "node:fs";
import { fileURLToPath } from "node:url";
import {
  baselinePath,
  compareWithDefaultBranch,
  exceededCounts,
  mergeFirst,
  pruneCommand,
  raisedCounts,
  readBaseline,
  staleCounts,
  type Excess,
} from "./baseline.ts";
import { eslint } from "./eslint.ts";
import { generated } from "./generated.js";
import { failure, parseJson, repoPath, root, run, runPackage, writeDenoTypes, type Output } from "./process.ts";

if (process.argv.length > 2) {
  console.error("pnpm strict takes no arguments: it always checks the whole repo");
  process.exit(2);
}

interface Problem {
  /** Every file the problem is in. It is counted under the first. */
  files: [string, ...string[]];
  line?: number | undefined;
  column?: number | undefined;
  rule: string;
  message: string;
}

const sourceFile = /[.]([cm]?[jt]s|[jt]sx)$/;

/**
 * Throws when the tool broke, so a tool that could not run never counts as clean.
 * A status other than 0 is a report only if it is one the tool exits with when it finds problems.
 */
function expectReport(output: Output, problems: Problem[], foundStatuses: number[]): Problem[] {
  const { status } = output;
  if (status === 0 || (status !== null && foundStatuses.includes(status) && problems.length > 0)) return problems;
  throw failure(output);
}

async function tsc(project: string): Promise<Problem[]> {
  const args = ["-p", `strict/tsconfig.${project}.json`, "--pretty", "false"];
  // After a syntax or config error anywhere, tsc checks no types in any file.
  const [blocking, output] = await Promise.all([
    runPackage("typescript/bin/tsc", [...args, "--noCheck"]),
    runPackage("typescript/bin/tsc", args),
  ]);
  if (blocking.status !== 0) throw failure(blocking);
  const problems: Problem[] = [];
  for (const text of output.stdout.split(/\r?\n/)) {
    const [, file, line, column, rule, message] = /^(?:(.+)\((\d+),(\d+)\): )?error (TS\d+): (.*)$/.exec(text) ?? [];
    if (rule === undefined || message === undefined) continue;
    if (file === undefined) throw new Error(text);
    problems.push({
      files: [repoPath(file)],
      line: Number(line),
      column: Number(column),
      rule,
      message,
    });
  }
  return expectReport(output, problems, [1, 2]);
}

/** A file outside src that imports one from src must not report it a second time. */
async function tscNode(): Promise<Problem[]> {
  return (await tsc("node")).filter(({ files }) => !/^(src|supabase)[/]/.test(files[0]));
}

async function denoCheck(): Promise<Problem[]> {
  const output = await run("deno", ["check", "--no-lock", "--config", "strict/deno.json", "supabase/functions"]);
  const text = output.stderr + output.stdout;
  if (text.includes("Unsupported compiler options")) throw new Error(text);
  const problems: Problem[] = [];
  for (const report of text.split(/^(?=TS\d+ \[ERROR\])/m)) {
    const [, rule, message] = /^(TS\d+) \[ERROR\]: (.*)/.exec(report) ?? [];
    const [, url, line, column] = /^ {4}at (file:\S+):(\d+):(\d+)/m.exec(report) ?? [];
    if (rule === undefined || message === undefined || url === undefined) continue;
    problems.push({
      files: [repoPath(fileURLToPath(url))],
      line: Number(line),
      column: Number(column),
      rule,
      message,
    });
  }
  const found = Number(/^Found (\d+) errors/m.exec(text)?.[1] ?? problems.length);
  if (found !== problems.length) {
    throw new Error(`deno found ${String(found)} errors, read ${String(problems.length)}\n${text}`);
  }
  return expectReport(output, problems, [1]);
}

async function denoLint(): Promise<Problem[]> {
  const output = await run("deno", ["lint", "--config", "strict/deno.json", "--json", "supabase/functions"]);
  const report = parseJson(output) as {
    diagnostics: { filename: string; range: { start: { line: number; col: number } }; message: string; code: string }[];
    errors: { file_path: string; message: string }[];
  };
  const problems = [
    ...report.diagnostics.map(
      ({ filename, range, message, code }): Problem => ({
        files: [repoPath(fileURLToPath(filename))],
        line: range.start.line,
        column: range.start.col + 1,
        rule: code,
        message,
      }),
    ),
    ...report.errors.map(
      ({ file_path, message }): Problem => ({
        files: [repoPath(file_path.startsWith("file:") ? fileURLToPath(file_path) : file_path)],
        rule: "parse-error",
        message,
      }),
    ),
  ];
  return expectReport(output, problems, [1]);
}

const denoTypes = writeDenoTypes();
const linted = denoTypes.then(() => eslint(baselinePath, { prune: false }));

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

async function dependencyCruiser(tsConfig: string, paths: string[]): Promise<Problem[]> {
  const output = await runPackage("dependency-cruiser/bin/dependency-cruiser.mjs", [
    ...["--config", "strict/dependency-cruiser.js", "--ts-config", tsConfig, "--output-type", "json"],
    ...paths,
  ]);
  const report = parseJson(output) as {
    summary: {
      totalCruised: number;
      violations: { rule: { name: string }; from: string; to: string; cycle?: { name: string }[] }[];
    };
  };
  if (report.summary.totalCruised === 0) throw new Error("no files were read");
  return expectReport(
    output,
    report.summary.violations.map(({ rule, from, to, cycle }) => ({
      files: [from, ...(cycle ?? []).map(({ name }) => name)],
      rule: rule.name,
      message: [from, ...(cycle?.map(({ name }) => name) ?? [to])].join(" -> "),
    })),
    [],
  );
}

async function imports(): Promise<Problem[]> {
  const rootFiles = readdirSync(root).filter((file) => sourceFile.test(file));
  const [app, functions] = await Promise.all([
    // dependency-cruiser cannot read the list of extends in strict/tsconfig.app.json. The paths are the same.
    dependencyCruiser("tsconfig.app.json", ["src", "e2e", "strict", ...rootFiles]),
    dependencyCruiser("strict/tsconfig.functions.json", ["supabase/functions"]),
  ]);
  return [...app, ...functions];
}

async function knip(): Promise<Problem[]> {
  const output = await runPackage("knip/bin/knip.js", [
    ...["--config", "strict/knip.config.js", "--no-progress"],
    // Issues do not change the status, so any status but 0 is a failure.
    ...["--reporter", "json", "--reporter", "./strict/knip-hints.js", "--no-exit-code"],
    ...["--include", "files,dependencies,unlisted,binaries,unresolved,exports,nsExports,types,nsTypes"],
    ...["--include", "enumMembers,namespaceMembers,duplicates"],
  ]);
  const [issues = "", hints = ""] = output.stdout.split("\n");
  const report = parseJson({ ...output, stdout: issues }) as { issues: ({ file: string } & Record<string, unknown>)[] };
  const problems = (parseJson({ ...output, stdout: hints }) as string[]).map(
    (message): Problem => ({ files: ["strict/knip.config.js"], rule: "config hint", message }),
  );
  for (const { file, ...kinds } of report.issues) {
    for (const [rule, entries] of Object.entries(kinds)) {
      if (!Array.isArray(entries)) continue;
      for (const entry of entries as ({ name?: string; line?: number; col?: number } | { name: string }[])[]) {
        const problem: Problem = Array.isArray(entry)
          ? { files: [file], rule, message: entry.map(({ name }) => name).join(", ") }
          : { files: [file], rule, message: entry.name ?? "", line: entry.line, column: entry.col };
        problems.push(problem);
      }
    }
  }
  return expectReport(output, problems, []);
}

const checkedByDeno = denoCheck();

/** deno check decides. This adds only what tsc alone sees, such as a URL import with no types. */
async function tscFunctions(): Promise<Problem[]> {
  const key = ({ files, line, column, rule }: Problem) => [files[0], line, column, rule].join(":");
  const known = checkedByDeno.catch((): Problem[] => []);
  await denoTypes;
  const problems = await tsc("functions");
  const knownKeys = new Set((await known).map(key));
  return problems.filter((problem) => !knownKeys.has(key(problem)));
}

let raised: Excess[] = [];
let exceeded: Excess[] = [];
let stale: Excess[] = [];
const notes: string[] = [];

/** ESLint itself reports what exceeds the baseline. */
async function baselineProblems(): Promise<Problem[]> {
  const baseline = readBaseline();
  const [compared, results] = await Promise.allSettled([compareWithDefaultBranch(), linted]);
  if (compared.status === "fulfilled") {
    raised = raisedCounts(baseline, compared.value.limits);
    if (compared.value.behind && raised.length > 0) notes.push(mergeFirst);
  }
  if (results.status === "fulfilled") {
    exceeded = exceededCounts(baseline, results.value);
    stale = staleCounts(baseline, results.value);
  }
  if (compared.status === "rejected") throw compared.reason;
  if (results.status === "rejected") throw results.reason;
  const problem = (kind: string, { file, rule, allowed, actual }: Excess): Problem => ({
    files: [file],
    rule: kind,
    message: `${rule}: allowed ${String(allowed)}, actual ${String(actual)}`,
  });
  return [...raised.map((excess) => problem("raised", excess)), ...stale.map((excess) => problem("stale", excess))];
}

const tools: [string, Promise<Problem[]>][] = [
  ["tsc src", tsc("app")],
  ["tsc config, e2e, strict", tscNode()],
  ["deno check", checkedByDeno],
  ["tsc functions, beyond deno check", tscFunctions()],
  ["eslint", eslintProblems()],
  ["baseline", baselineProblems()],
  ["deno lint", denoLint()],
  ["dependency-cruiser", imports()],
  ["knip", knip()],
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
  // A cycle through a generated file is also a problem of the others in it.
  const problems = result.value.filter(({ files }) => !files.every((file) => generated.includes(file)));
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

/** Last, and short, so that the end of the output always has the counts. */
function printExcess(title: string, excesses: Excess[], limit: number): void {
  if (excesses.length === 0) return;
  const shown = excesses.slice(0, limit);
  console.log(`\n${title}`);
  for (const { file, rule, allowed, actual } of shown) {
    console.log(`${file}  ${rule}  allowed ${String(allowed)}  actual ${String(actual)}`);
  }
  if (excesses.length > shown.length) console.log(`and ${String(excesses.length - shown.length)} more`);
}
printExcess(`Fewer problems than the baseline allows, or the file moved: run ${pruneCommand}`, stale, 8);
for (const note of notes) console.log(`\n${note}`);
printExcess("Baseline raised above what the default branch allows", raised, 12);
printExcess("More problems than the baseline allows", exceeded, 25);
process.exitCode = total > 0 || broken > 0 ? 1 : 0;
