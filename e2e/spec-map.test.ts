// Every spec the fake run runs is in e2e/spec-map.ts, so the check knows what each can be affected by.
import { expect, test } from "vitest";
import { mapProblems, worktreeFiles } from "../strict/e2e-specs.ts";
import { specMap } from "./spec-map.ts";

test("every spec of the fake run is in the map, and every path in it names a file", () => {
  expect(mapProblems(specMap, worktreeFiles(process.cwd()))).toEqual([]);
});
