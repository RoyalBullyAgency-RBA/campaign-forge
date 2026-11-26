import { defineConfig } from "vitest/config";

// Each test runs `bun run test:e2e` itself, so they take turns.
export default defineConfig({
  test: { include: ["e2e/isolation/**/*.test.ts"], testTimeout: 180_000, fileParallelism: false },
});
