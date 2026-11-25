// Runs every strict tool and counts what each reports, per tool and per file.
// Usage: pnpm strict [file or directory ...]
// With paths, only problems in those are counted, and each is printed.
import { spawn } from "node:child_process";
import { existsSync, mkdirSync, writeFileSync } from "node:fs";
import { dirname, join, relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { generated } from "./generated.js";

interface Problem {
  /** Every file the problem is in. It is counted under the first. */
  files: [string, ...string[]];
  line?: number | undefined;
  column?: number | undefined;
  rule: string;
  message: string;
  /** About the tool's own config, so it counts whichever paths are asked for. */
  always?: boolean;
}

interface Output {
  status: number | null;
  stdout: string;
  stderr: string;
}

const root = dirname(import.meta.dirname);
const sourceFile = /[.]([cm]?[jt]s|[jt]sx)$/;
const escapeCodes = new RegExp(String.raw`\u001b\[[0-9;]*m`, "g");

/** The path from the root of the repo, with forward slashes. */
function repoPath(path: string): string {
  return relative(root, resolve(root, path)).replaceAll("\\", "/");
}

function run(command: string, args: string[]): Promise<Output> {
  return new Promise((done, fail) => {
    const child = spawn(command, args, { cwd: root, env: { ...process.env, NO_COLOR: "1" } });
    let stdout = "";
    let stderr = "";
    child.stdout.setEncoding("utf8").on("data", (chunk: string) => (stdout += chunk));
    child.stderr.setEncoding("utf8").on("data", (chunk: string) => (stderr += chunk));
    child.on("error", fail);
    child.on("close", (status) => {
      done({ status, stdout: stdout.replace(escapeCodes, ""), stderr: stderr.replace(escapeCodes, "") });
    });
  });
}

const runPackage = (bin: string, args: string[]) => run(process.execPath, [join(root, "node_modules", bin), ...args]);

function failure({ status, stdout, stderr }: Output): Error {
  return new Error(`exit ${String(status)}\n${stdout.slice(0, 2000)}\n${stderr}`);
}

/**
 * Throws when the tool broke, so a tool that could not run never counts as clean.
 * A status other than 0 is a report only if it is one the tool exits with when it finds problems.
 */
function expectReport(output: Output, problems: Problem[], foundStatuses: number[]): Problem[] {
  const { status } = output;
  if (status === 0 || (status !== null && foundStatuses.includes(status) && problems.length > 0)) return problems;
  throw failure(output);
}

function parseJson(output: Output): unknown {
  try {
    return JSON.parse(output.stdout);
  } catch {
    throw failure(output);
  }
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

async function eslint(paths: string[]): Promise<Problem[]> {
  await denoTypes;
  const output = await runPackage("eslint/bin/eslint.js", [
    ...["--config", "strict/eslint.config.js", "--format", "json", "--max-warnings", "0"],
    ...["--no-warn-ignored", "--no-error-on-unmatched-pattern"],
    ...(paths.length > 0 ? paths : ["."]),
  ]);
  const report = parseJson(output) as {
    filePath: string;
    messages: { ruleId: string | null; message: string; line?: number; column?: number }[];
  }[];
  return expectReport(
    output,
    report.flatMap(({ filePath, messages }) =>
      messages.map(
        ({ ruleId, message, line, column }): Problem => ({
          files: [repoPath(filePath)],
          line,
          column,
          rule: ruleId ?? (message.includes("noInlineConfig") ? "noInlineConfig" : "eslint"),
          message: message.replaceAll(/\s+/g, " "),
        }),
      ),
    ),
    [1],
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
  const rootFiles = (await repoFiles(["."])).filter((file) => sourceFile.test(file) && !file.includes("/"));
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
    (message): Problem => ({ files: ["strict/knip.config.js"], rule: "config hint", message, always: true }),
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

async function repoFiles(paths: string[]): Promise<string[]> {
  const { status, stdout, stderr } = await run("git", [
    ...["ls-files", "--cached", "--others", "--exclude-standard", "--"],
    ...paths,
  ]);
  if (status !== 0) throw new Error(stderr);
  return stdout.split("\n").filter((file) => file !== "" && existsSync(join(root, file)));
}

const isChecked = (file: string) => (sourceFile.test(file) && !generated.includes(file)) || file === "package.json";

const paths = process.argv
  .slice(2)
  .filter((argument) => argument !== "--")
  .map(repoPath);
for (const path of paths) {
  if (!(await repoFiles([path === "" ? "." : path])).some(isChecked)) {
    console.error(`${path}: no file here is checked by the strict tools`);
    process.exit(2);
  }
}
const wanted = paths.includes("") ? [] : paths;

/** A cycle through a generated file is also a problem of the others in it. */
function isWanted({ files, always }: Problem): boolean {
  if (always) return true;
  if (files.every((file) => generated.includes(file))) return false;
  return wanted.length === 0 || files.some((file) => wanted.some((path) => file === path || file.startsWith(`${path}/`)));
}

/** tsc and ESLint have no Deno globals of their own. */
async function writeDenoTypes(): Promise<void> {
  const { status, stdout, stderr } = await run("deno", ["types"]);
  if (status !== 0) throw new Error(stderr);
  const directory = join(root, "node_modules/.cache/strict");
  mkdirSync(directory, { recursive: true });
  // tsc does not have the libs Deno names, and their contents follow in the same output.
  const types = stdout.replaceAll(/^\/\/\/ <reference (no-default-lib|lib="(deno|node)).*$/gm, "");
  writeFileSync(join(directory, "deno.d.ts"), types);
}

const denoTypes = writeDenoTypes();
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

const tools: [string, Promise<Problem[]>][] = [
  ["tsc src", tsc("app")],
  ["tsc config, e2e, strict", tscNode()],
  ["deno check", checkedByDeno],
  ["tsc functions, beyond deno check", tscFunctions()],
  ["eslint", eslint(wanted)],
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
  const problems = result.value.filter(isWanted);
  total += problems.length;
  summary.push(`${String(problems.length).padStart(6)}  ${tool}`);
  const rules = new Map<string, number>();
  for (const { files, line, column, rule, message } of problems) {
    const [file] = files;
    rules.set(rule, (rules.get(rule) ?? 0) + 1);
    const counts = perFile.get(file) ?? new Map<string, number>();
    perFile.set(file, counts.set(tool, (counts.get(tool) ?? 0) + 1));
    if (wanted.length > 0) {
      const place = line === undefined ? file : [file, line, column ?? 1].join(":");
      console.log(`${place}  ${tool}  ${rule}  ${message}`);
    }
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
process.exitCode = total > 0 || broken > 0 ? 1 : 0;
