// tsc, deno check, deno lint, dependency-cruiser and knip, each run with a given config and read as problems per file and rule.
// `bun run strict` runs them with every strict setting; the check runs them with each tool's own strict preset.
import { readdirSync } from "node:fs";
import { fileURLToPath } from "node:url";
import type { Counts, Found } from "./baseline.ts";
import { generated } from "./generated.js";
import { failure, parseJson, repoPath, root, run, runPackage, type Output } from "./process.ts";

export interface Problem {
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

/** `config` is a tsconfig file, from the root of the repo. */
export async function tsc(config: string): Promise<Problem[]> {
  const args = ["-p", config, "--pretty", "false"];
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

/** The config, e2e and strict files. A file outside src that imports one from src must not report it a second time. */
export async function tscNode(config: string): Promise<Problem[]> {
  return (await tsc(config)).filter(({ files }) => !/^(src|supabase)[/]/.test(files[0]));
}

/** The edge functions. deno check decides; this adds only what tsc alone sees, such as a URL import with no types. */
export async function tscFunctions(config: string, checkedByDeno: Promise<Problem[]>): Promise<Problem[]> {
  const key = ({ files, line, column, rule }: Problem) => [files[0], line, column, rule].join(":");
  const known = checkedByDeno.catch((): Problem[] => []);
  const problems = await tsc(config);
  const knownKeys = new Set((await known).map(key));
  return problems.filter((problem) => !knownKeys.has(key(problem)));
}

/** `config` is a deno.json, from the root of the repo. */
export async function denoCheck(config: string): Promise<Problem[]> {
  const output = await run("deno", ["check", "--no-lock", "--config", config, "supabase/functions"]);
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

/** `config` is a deno.json, from the root of the repo. */
export async function denoLint(config: string): Promise<Problem[]> {
  const output = await run("deno", ["lint", "--config", config, "--json", "supabase/functions"]);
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

async function dependencyCruiser(config: string, tsConfig: string, paths: string[]): Promise<Problem[]> {
  const output = await runPackage("dependency-cruiser/bin/dependency-cruiser.mjs", [
    ...["--config", config, "--ts-config", tsConfig, "--output-type", "json"],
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

/** `config` is a dependency-cruiser config, from the root of the repo. */
export async function imports(config: string): Promise<Problem[]> {
  const rootFiles = readdirSync(root).filter((file) => sourceFile.test(file));
  const [app, functions] = await Promise.all([
    // dependency-cruiser cannot read a list of extends, as in strict/tsconfig.app.json. The paths are the same.
    dependencyCruiser(config, "tsconfig.app.json", ["src", "e2e", "strict", ...rootFiles]),
    dependencyCruiser(config, "strict/tsconfig.functions.preset.json", ["supabase/functions"]),
  ]);
  return [...app, ...functions];
}

interface KnipItem {
  name: string;
  line?: number;
  col?: number;
}

/**
 * `config` is a knip config, from the root of the repo. The rule is knip's issue type, such as `exports` or `files`.
 * A finding outside the code, such as an unused dependency, is in package.json.
 */
export async function unused(config: string): Promise<Problem[]> {
  const output = await runPackage("knip/bin/knip.js", ["--config", config, "--reporter", "json", "--no-progress"]);
  const report = parseJson(output) as { issues: ({ file: string } & Record<string, unknown>)[] };
  const problems: Problem[] = [];
  for (const { file, ...types } of report.issues) {
    for (const [rule, items] of Object.entries(types)) {
      if (!Array.isArray(items)) continue;
      // Duplicates are a list of the names that are the same export.
      for (const item of items as (KnipItem | KnipItem[])[]) {
        const [first, ...others] = Array.isArray(item) ? item : [item];
        if (first === undefined) continue;
        problems.push({
          files: [repoPath(file)],
          line: first.line,
          column: first.col,
          rule,
          message: [first, ...others].map(({ name }) => name).join(", "),
        });
      }
    }
  }
  return expectReport(output, problems, [1]);
}

/** A cycle through a generated file is also a problem of the others in it. */
export function withoutGenerated(problems: Problem[]): Problem[] {
  return problems.filter(({ files }) => !files.every((file) => generated.includes(file)));
}

/** The counts per file and rule, as the baseline compares them. A tool that ran read every file. */
export function counted(problems: Problem[]): Found {
  const actual: Counts = new Map();
  for (const { files, rule } of problems) {
    const rules = actual.get(files[0]) ?? new Map<string, number>();
    actual.set(files[0], rules.set(rule, (rules.get(rule) ?? 0) + 1));
  }
  return { actual, unreadable: new Set() };
}
