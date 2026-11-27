// Lets a process start only Node under the permission model, with the guard loaded first. Such a child can
// start no process, thread or native addon of its own: Node refuses each one. No other way to start code
// outside the guard is left: threads, loader hooks, native addons and Node's internal bindings are refused.
import childProcess, { ChildProcess } from "node:child_process";
import module from "node:module";
import { resolve } from "node:path";
import workerThreads from "node:worker_threads";
import { underPermission } from "./names.ts";

export const REFUSED = "the fake run refuses";

/**
 * What a child is allowed to be started with. Any other flag fails it. --allow-net is all-or-nothing, with no
 * host or port, so blockNetwork(ports) in preload.ts stays the only network filter, as on Node 24.
 */
const FLAGS = /^--(permission|allow-fs-read=.*|allow-fs-write=.*|allow-net|disable-warning=SecurityWarning)$/;
const WITH_VALUE = new Set(["--import", "-e", "--eval"]);
/** How Playwright stops a worker that does not stop on Windows. */
const TASKKILL = /^taskkill \/pid \d+ \/T \/F$/;

function refused(what: string, why: string): Error {
  return Object.assign(new Error(`${REFUSED} ${what}: ${why}`), { code: "E2E_NO_PROCESS" });
}

/** Splits NODE_OPTIONS as Node does: on spaces, except inside double quotes. */
export function splitOptions(options: string): string[] {
  const tokens: string[] = [];
  let token: string | undefined;
  let quoted = false;
  for (let index = 0; index < options.length; index++) {
    const char = options.charAt(index);
    if (quoted && char === "\\" && index + 1 < options.length) {
      token = (token ?? "") + options.charAt(++index);
    } else if (char === '"') {
      quoted = !quoted;
      token ??= "";
    } else if (!quoted && /\s/.test(char)) {
      if (token !== undefined) tokens.push(token);
      token = undefined;
    } else {
      token = (token ?? "") + char;
    }
  }
  if (token !== undefined) tokens.push(token);
  return tokens;
}

/** Node's flags in a child's NODE_OPTIONS and before its script, with each value joined to its flag. */
function flagsOf(args: readonly string[], env: readonly string[]): string[] | Error {
  const options = env.filter((pair) => pair.slice(0, pair.indexOf("=")).toUpperCase() === "NODE_OPTIONS");
  if (options.length > 1) return refused("a child with NODE_OPTIONS twice", "Node reads only one of them");
  const flags: string[] = [];
  const read = (tokens: readonly string[]) => {
    for (let index = 0; index < tokens.length; index++) {
      const token = tokens[index] ?? "";
      // The script, and what follows it, are the script's.
      if (token === "--" || !token.startsWith("-")) return;
      flags.push(WITH_VALUE.has(token) ? `${token}=${tokens[++index] ?? ""}` : token);
    }
  };
  read(splitOptions(options[0]?.slice(options[0].indexOf("=") + 1) ?? ""));
  read(args.slice(1));
  return flags;
}

/** Why Node may not be started with these arguments and environment, if it may not. */
export function whyNot(args: readonly string[], env: readonly string[], guard: string): string | undefined {
  const flags = flagsOf(args, env);
  if (flags instanceof Error) return flags.message;
  if (!flags.includes("--permission")) return "it must run under --permission, so that it can start nothing itself";
  if (!flags.includes(`--import=${guard}`)) return `it must load the guard first: --import=${guard}`;
  const other = flags.find((flag) => !FLAGS.test(flag) && flag !== `--import=${guard}` && !/^(-e|--eval)=/.test(flag));
  if (other !== undefined) return `it may not be started with ${other}`;
  return undefined;
}

const samePath = (a: string, b: string) =>
  process.platform === "win32" ? resolve(a).toLowerCase() === resolve(b).toLowerCase() : resolve(a) === resolve(b);

interface SpawnOptions {
  file: string;
  args: string[];
  envPairs: string[];
}

export function guardProcesses(guard: string): void {
  const spawn = Reflect.get(ChildProcess.prototype, "spawn") as (this: ChildProcess, options: SpawnOptions) => unknown;
  // spawn, fork, exec, execFile and cluster all start their process here. One that is refused fails as a
  // program that is not there does, so that what can do without it goes on.
  Reflect.set(ChildProcess.prototype, "spawn", function (this: ChildProcess, options: SpawnOptions): unknown {
    const why = samePath(options.file, process.execPath)
      ? whyNot(options.args, options.envPairs, guard)
      : "a process started here may only be Node itself";
    if (why === undefined) return spawn.call(this, options);
    const error = refused(`to start ${options.file}`, why);
    process.nextTick(() => this.emit("error", error));
    return undefined;
  });

  const spawnSync = childProcess.spawnSync;
  Reflect.set(childProcess, "spawnSync", function (command: string, ...rest: unknown[]): unknown {
    const [options] = rest;
    const shell = typeof options === "object" && options !== null && Reflect.get(options, "shell") === true;
    if (process.platform === "win32" && rest.length === 1 && shell && TASKKILL.test(command)) {
      const result: unknown = Reflect.apply(spawnSync, childProcess, [command, options]);
      return result;
    }
    const error = refused(
      `to start ${command}`,
      "a process started here may only be Node itself, and not to wait for it",
    );
    return { error, pid: 0, output: null, stdout: null, stderr: null, status: null, signal: null };
  });
  for (const name of ["execSync", "execFileSync"] as const) {
    Reflect.set(childProcess, name, function (command: string): never {
      throw refused(`to start ${command}`, "a process started here may only be Node itself, and not to wait for it");
    });
  }

  const refuse = (what: string, why: string) =>
    function (): never {
      throw refused(what, why);
    };
  const outside = "it would run code outside the guard";
  Reflect.set(process, "binding", refuse("process.binding", outside));
  Reflect.set(process, "_linkedBinding", refuse("process._linkedBinding", outside));
  // Under the permission model, Node refuses them unless the process was started with --allow-addons,
  // which only the app server is: its bundler is one.
  if (!underPermission()) process.dlopen = refuse("native addons", outside);
  Reflect.set(process, "execve", refuse("process.execve", "it would replace Node with another program"));
  Reflect.set(workerThreads, "Worker", refuse("worker threads", "the guard does not run in them"));
  Reflect.set(module, "register", refuse("module.register", "its hooks run in a thread the guard does not run in"));
  // So that `import { spawn } from "node:child_process"` sees the same as `require`.
  module.syncBuiltinESMExports();
}
