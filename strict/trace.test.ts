import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, expect, test } from "vitest";
import { repeats, trace } from "./trace.ts";

const directory = mkdtempSync(join(tmpdir(), "trace-"));
afterAll(() => {
  rmSync(directory, { recursive: true, force: true });
});

test("each traced run is one line, and nothing is written without a file", () => {
  const file = join(directory, "trace.log");
  trace("node node_modules/typescript/bin/tsc -p strict/tsconfig.app.preset.json", file);
  trace("vite build e2e 0123456789abcdef", file);
  trace("ignored", "");
  expect(readFileSync(file, "utf8")).toBe(
    "node node_modules/typescript/bin/tsc -p strict/tsconfig.app.preset.json\nvite build e2e 0123456789abcdef\n",
  );
});

test("the same tool given the same input twice is a repeat; the same tool given another input isn't", () => {
  const tsc = (config: string) => `node node_modules/typescript/bin/tsc -p ${config}`;
  expect(repeats([tsc("tsconfig.app.json"), tsc("strict/tsconfig.app.preset.json"), ""])).toEqual([]);
  expect(repeats([tsc("tsconfig.app.json"), "vite build e2e 0123456789abcdef", tsc("tsconfig.app.json"), tsc("tsconfig.app.json")])).toEqual([
    `3 times: ${tsc("tsconfig.app.json")}`,
  ]);
});

test("a repeat listed as cheaper than avoiding it isn't reported", () => {
  expect(repeats(["deno types", "deno types"])).toEqual([]);
});
