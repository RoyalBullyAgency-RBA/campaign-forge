import { defineConfig, devices } from "@playwright/test";

/** For what is shown on the live test account. Never part of the check. The port is as strict as the other's. */
const PORT = Number(process.env.E2E_PORT ?? 8390);
const baseURL = `http://localhost:${String(PORT)}`;

export default defineConfig<{ liveAccount: boolean }>({
  testDir: "./e2e",
  testMatch: "**/*signed-in.spec.ts",
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  reporter: "list",
  use: { baseURL, liveAccount: true },
  projects: [{ name: "chromium", use: { ...devices["Desktop Chrome"] } }],
  webServer: {
    command: `pnpm dev --port ${String(PORT)} --strictPort`,
    url: baseURL,
    reuseExistingServer: false,
    timeout: 120_000,
  },
});
