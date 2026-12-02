// The check has no part that runs tsc and deno check with the repo's own configs: the strict presets run them with
// empty baselines (strict/presets.ts), so any error the repo's configs would report fails there. These keep that true.
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import ts from "typescript";
import { expect, test } from "vitest";
import { parseRaises, zeroTolerance } from "./baseline.ts";

const root = dirname(import.meta.dirname);
const json = (path: string): Record<string, unknown> => JSON.parse(readFileSync(join(root, path), "utf8")) as Record<string, unknown>;
/** A tsconfig, which may hold comments. */
const tsconfig = (path: string): Record<string, unknown> =>
  ts.parseConfigFileTextToJson(path, readFileSync(join(root, path), "utf8")).config as Record<string, unknown>;

/** The files tsc checks with `config`, outside node_modules. */
function filesOf(config: string): string[] {
  const tsc = join(root, "node_modules", "typescript", "bin", "tsc");
  const output = execFileSync(process.execPath, [tsc, "-p", config, "--listFilesOnly"], { cwd: root, encoding: "utf8" });
  return output
    .split("\n")
    .map((line) => line.trim())
    .filter((line) => line !== "" && !line.includes("/node_modules/"));
}

/** The settings a preset may add over the config it extends: each only makes tsc stricter or checks more files. */
const tightening: Record<string, (value: unknown, own: Record<string, unknown>) => boolean> = {
  strict: (value) => value === true,
  noImplicitAny: (value) => value === true,
  allowJs: (value) => value === true,
  checkJs: (value) => value === true,
  types: (value, own) => JSON.stringify(value) === JSON.stringify(own["types"]),
};

test.each([
  ["tsconfig.app.json", "strict/tsconfig.app.preset.json"],
  ["tsconfig.node.json", "strict/tsconfig.node.preset.json"],
])("the strict preset checks every file %s checks, with nothing looser", (own, preset) => {
  const presetConfig = tsconfig(preset);
  expect(presetConfig["extends"]).toBe(`../${own}`);
  const ownOptions = (tsconfig(own)["compilerOptions"] ?? {}) as Record<string, unknown>;
  for (const [option, value] of Object.entries((presetConfig["compilerOptions"] ?? {}) as Record<string, unknown>)) {
    expect(tightening[option]?.(value, ownOptions), `${preset} sets ${option} to ${JSON.stringify(value)}`).toBe(true);
  }
  const checked = new Set(filesOf(preset));
  expect(filesOf(own).filter((file) => !checked.has(file))).toEqual([]);
});

test("deno check's preset reads the functions' imports, and neither sets compiler options", () => {
  // Without compilerOptions both run with Deno's defaults, which are strict.
  const preset = json("strict/deno.preset.json");
  expect(preset["importMap"]).toBe("../supabase/functions/deno.json");
  expect(preset["compilerOptions"]).toBeUndefined();
  expect(json("supabase/functions/deno.json")["compilerOptions"]).toBeUndefined();
});

test.each(zeroTolerance)("a raise for %s is refused", (tool) => {
  const raises = JSON.stringify([{ tool, file: "src/main.ts", rule: "TS2322", count: 1, reason: "an upgrade raised it" }]);
  expect(() => parseRaises(raises, "strict/raises.json", () => true)).toThrow(`${tool} allows no problems`);
});

test("a raise for ESLint is still allowed", () => {
  const raises = JSON.stringify([{ tool: "eslint", file: "src/main.ts", rule: "no-console", count: 1, reason: "a reason" }]);
  expect(parseRaises(raises, "strict/raises.json", () => true)).toHaveLength(1);
});

test.each(zeroTolerance)("%s's baseline is empty", (tool) => {
  const file = `strict/${tool.replaceAll(" ", "-")}-baseline.json`;
  expect(json(file)).toEqual({});
});
