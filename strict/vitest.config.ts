import { defineConfig } from "vitest/config";

/** The tool processes one test keeps busy at a time: a check runs up to nine side by side, most of them briefly. */
export const processesPerTest = 6;

export default defineConfig({
  test: { include: ["strict/**/*.test.ts"], testTimeout: 600_000, hookTimeout: 60_000, maxConcurrency: 4 },
});
