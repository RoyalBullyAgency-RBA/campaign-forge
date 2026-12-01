import { defineConfig, devices } from "@playwright/test";
import { appPort } from "./e2e/port.ts";

/** For what is shown on the live test account. Never part of the check. The port is as strict as the other's. */
const PORT = appPort();
const baseURL = `http://localhost:${String(PORT)}`;

export default defineConfig<{ liveAccount: boolean }>({
  testDir: "./e2e",
  testMatch: "**/*signed-in.spec.ts",
  fullyParallel: true,
  forbidOnly: !!process.env["CI"],
  reporter: "list",
  use: { baseURL, liveAccount: true },
  projects: [{ name: "chromium", use: { ...devices["Desktop Chrome"] } }],
  webServer: {
    command: `bun run dev --port ${String(PORT)} --strictPort`,
    url: baseURL,
    reuseExistingServer: false,
    timeout: 120_000,
  },
});
