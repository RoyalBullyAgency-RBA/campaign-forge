// The tools the check runs with their own strict preset and nothing more, each with a baseline like ESLint's: tsc with
// "strict": true, deno check as it checks by default, deno lint's recommended rules, dependency-cruiser's
// recommended-strict and knip's default rules. The settings beyond the presets stay in `bun run strict`, which blocks
// nothing.
import { baselineOf } from "./baseline.ts";
import { denoCheck, denoLint, imports, tsc, tscFunctions, tscNode, unused, withoutGenerated, type Problem } from "./tools.ts";

export interface Preset {
  name: string;
  baseline: string;
  problems: Promise<Problem[]>;
}

export const presetsPrune = "bun run strict:presets:prune";

/** Runs the tools. tsc's edge functions need the Deno types written first. */
export function runPresets(denoTypes: Promise<void>): Preset[] {
  const checkedByDeno = denoCheck("strict/deno.preset.json");
  const types = Promise.all([
    tsc("strict/tsconfig.app.preset.json"),
    tscNode("strict/tsconfig.node.preset.json"),
    denoTypes.then(() => tscFunctions("strict/tsconfig.functions.preset.json", checkedByDeno)),
  ]).then((found) => found.flat());
  const tools: [string, Promise<Problem[]>][] = [
    ["tsc", types],
    ["deno check", checkedByDeno],
    ["deno lint", denoLint("strict/deno.preset.json")],
    ["dependency-cruiser", imports("strict/dependency-cruiser.preset.js")],
    ["knip", unused("strict/knip.json")],
  ];
  return tools.map(([name, problems]) => ({
    name,
    baseline: baselineOf(name),
    problems: problems.then(withoutGenerated),
  }));
}
