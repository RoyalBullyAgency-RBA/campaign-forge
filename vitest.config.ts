import { defineConfig } from "vitest/config";
import react from "@vitejs/plugin-react";
import path from "node:path";

export default defineConfig({
  plugins: [react()],
  resolve: {
    alias: { "@": path.resolve(__dirname, "./src") },
  },
  test: {
    // One file at a time and in a shuffled order, so a test that leans on another one fails.
    fileParallelism: false,
    sequence: { shuffle: true },
    // A spy one test sets up is gone before the next begins.
    restoreMocks: true,
    projects: [
      {
        extends: true,
        test: {
          name: "app",
          environment: "jsdom",
          globals: true,
          setupFiles: ["./src/test/setup.ts"],
          include: ["src/**/*.{test,spec}.{ts,tsx}"],
        },
      },
      {
        // The repo's own tools: lint rules, the check's scripts, the proof rules.
        extends: true,
        test: { name: "tools", environment: "node", include: ["tests/unit/**/*.test.ts"] },
      },
      {
        // Against the database the check starts: node scripts/check.ts, or scripts/test.ts for one file.
        extends: true,
        test: { name: "db", environment: "node", include: ["tests/db/**/*.test.ts"] },
      },
    ],
  },
});
