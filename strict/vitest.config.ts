import { availableParallelism } from "node:os";
import { defineConfig } from "vitest/config";

/** The tool processes one test keeps busy at a time: a check runs up to nine side by side, most of them briefly. */
export const processesPerTest = 6;

// A test's timeout counts the time it waits for a core, so the suite runs one file at a time and no more tests in it
// than the cores can run: 2 on 12 cores, 1 on 4.
export default defineConfig({
  test: {
    include: ["strict/**/*.test.ts"],
    testTimeout: 600_000,
    hookTimeout: 60_000,
    maxWorkers: 1,
    maxConcurrency: Math.max(1, Math.floor(availableParallelism() / processesPerTest)),
  },
});
