import { defineConfig, devices } from "@playwright/test";

/**
 * Never reuse a running server: it may belong to another checkout. `--strictPort`
 * stops Vite moving to the next port, so a busy port fails the run.
 *
 * Set `E2E_PORT` to run two checkouts' tests at once.
 */
const PORT = Number(process.env.E2E_PORT ?? 8390);
const baseURL = `http://localhost:${PORT}`;

export default defineConfig({
  testDir: "./e2e",
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 2 : 0,
  workers: process.env.CI ? 1 : undefined,
  reporter: process.env.CI ? "github" : "list",
  use: {
    baseURL,
    trace: "on-first-retry",
  },
  projects: [
    {
      name: "chromium",
      use: { ...devices["Desktop Chrome"] },
    },
  ],
  webServer: {
    command: `pnpm dev --port ${PORT} --strictPort`,
    url: baseURL,
    reuseExistingServer: false,
    timeout: 120_000,
  },
});
