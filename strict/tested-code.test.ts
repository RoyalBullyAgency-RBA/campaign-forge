import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { expect, test } from "vitest";
import { context, skips, type Status } from "./tested-code.ts";

const tree = "4b825dc642cb6eb9a060e54bf8d69288fbee4904";
const passed: Status = { context, state: "success", description: tree };

test("a tree that passed is skipped on the first attempt", () => {
  expect(skips(tree, [passed], 1)).toBe(true);
});

test.each([
  ["another tree", { ...passed, description: "0".repeat(40) }],
  ["a failed run", { ...passed, state: "failure" }],
  ["another status", { ...passed, context: "orchestrator/checks" }],
])("%s doesn't skip", (_, status) => {
  expect(skips(tree, [status], 1)).toBe(false);
});

test("a rerun runs whole, even for a tree that passed", () => {
  expect(skips(tree, [passed], 2)).toBe(false);
});

test("the workflow records the tested tree under the same status this reads", () => {
  const workflow = readFileSync(join(dirname(import.meta.dirname), ".github/workflows/check.yml"), "utf8");
  expect(workflow).toContain(`-f context="${context}"`);
  expect(workflow).toContain("node strict/tested-code.ts");
});
