import { spawn } from "node:child_process";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { basename, dirname, join, relative, resolve } from "node:path";
import { trace } from "./trace.ts";

export interface Output {
  status: number | null;
  stdout: string;
  stderr: string;
}

export const root = dirname(import.meta.dirname);
const escapeCodes = new RegExp(String.raw`\u001b\[[0-9;]*m`, "g");

/** The path from the root of the repo, with forward slashes. */
export function repoPath(path: string): string {
  return relative(root, resolve(root, path)).replaceAll("\\", "/");
}

export function run(command: string, args: string[], env: NodeJS.ProcessEnv = process.env): Promise<Output> {
  // git reads the repo many times on purpose, each with other arguments; the tools are what may repeat work.
  if (command !== "git") {
    // A file in a fresh temporary folder, such as ESLint's suppressions, would make two same runs look different.
    const shown = (part: string) =>
      resolve(part) !== part ? part : part.startsWith(tmpdir()) ? `<temp>/${basename(part)}` : part.startsWith(root) ? repoPath(part) : part;
    trace([command === process.execPath ? "node" : command, ...args].map(shown).join(" "));
  }
  return new Promise((done, fail) => {
    const child = spawn(command, args, { cwd: root, env: { ...env, NO_COLOR: "1" } });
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

export const runPackage = (bin: string, args: string[]) =>
  run(process.execPath, [join(root, "node_modules", bin), ...args]);

export function failure({ status, stdout, stderr }: Output): Error {
  return new Error(`exit ${String(status)}\n${stdout.slice(0, 2000)}\n${stderr}`);
}

export function parseJson(output: Output): unknown {
  try {
    return JSON.parse(output.stdout);
  } catch {
    throw failure(output);
  }
}

export function readIfPresent(file: string): string | undefined {
  try {
    return readFileSync(file, "utf8");
  } catch (error) {
    if (error instanceof Error && "code" in error && error.code === "ENOENT") return undefined;
    throw error;
  }
}

/** tsc and ESLint have no Deno globals of their own. */
export async function writeDenoTypes(): Promise<void> {
  const output = await run("deno", ["types"]);
  if (output.status !== 0) throw failure(output);
  const directory = join(root, "node_modules/.cache/strict");
  const file = join(directory, "deno.d.ts");
  // tsc does not have the libs Deno names. The deno ones' contents follow in the same output; the node one's, which
  // declare globals such as setTimeout, do not, so @types/node stands in for them. A reference counts only at the top.
  const types = `/// <reference types="node" />\n${output.stdout.replaceAll(/^\/\/\/ <reference (no-default-lib|lib="(deno|node)).*$/gm, "")}`;
  mkdirSync(directory, { recursive: true });
  // Another run may be reading it.
  if (readIfPresent(file) !== types) writeFileSync(file, types);
}
