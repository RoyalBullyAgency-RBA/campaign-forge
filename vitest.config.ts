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
    projects: [
      {
        extends: true,
        test: {
          name: "unit",
          environment: "jsdom",
          globals: true,
          setupFiles: ["./src/test/setup.ts"],
          include: ["src/**/*.{test,spec}.{ts,tsx}", "tests/unit/**/*.test.ts"],
        },
      },
      {
        // Needs the local database: bunx supabase start.
        extends: true,
        test: { name: "db", environment: "node", include: ["tests/db/**/*.test.ts"] },
      },
    ],
  },
});
