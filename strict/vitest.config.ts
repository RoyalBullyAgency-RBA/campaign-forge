import { defineConfig } from "vitest/config";

export default defineConfig({
  test: { include: ["strict/**/*.test.ts"], testTimeout: 600_000, hookTimeout: 60_000, maxConcurrency: 4 },
});
