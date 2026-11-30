// The strict suite's tests each run the strict tools in a repo of their own, a few processes at a time, and their
// timeout counts the time they wait for a core. Run side by side beyond the cores, the slowest took 239s of its 600s
// with nothing else on the machine (34s alone), so any other load timed it out.
import { availableParallelism } from "node:os";
import { expect, test } from "vitest";
import config, { processesPerTest } from "./vitest.config.ts";

test("the strict suite runs no more tests at once than the cores can run", () => {
  const cores = availableParallelism();
  // Vitest's defaults: a worker per core but one, and five tests at once in each file.
  const { maxWorkers = cores - 1, maxConcurrency = 5 } = config.test ?? {};
  expect(maxWorkers).toBe(1);
  expect(maxConcurrency * processesPerTest).toBeLessThanOrEqual(Math.max(processesPerTest, cores));
});
