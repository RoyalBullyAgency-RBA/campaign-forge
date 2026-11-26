import { defineConfig, devices } from "@playwright/test";
import { appPort } from "./e2e/port.ts";

/**
 * Never reuse a running server: it may belong to another checkout. `strictPort`
 * stops Vite moving to the next port, so a busy port fails the run.
 */
const PORT = appPort();
const baseURL = `http://localhost:${String(PORT)}`;

export default defineConfig({
  testDir: "./e2e",
  // Those need the live test account: playwright.signed-in.config.ts.
  testIgnore: "**/*signed-in.spec.ts",
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  retries: 0,
  // A run that hangs fails instead: the whole suite takes under 4 minutes on CI.
  globalTimeout: 20 * 60_000,
  reporter: [["list"], ["./e2e/causes-reporter.ts"]],
  use: {
    baseURL,
    locale: "en-US",
    timezoneId: "America/New_York",
    serviceWorkers: "block",
  },
  projects: [
    {
      name: "chromium",
      use: {
        ...devices["Desktop Chrome"],
        // Even what is not intercepted finds no host, nor any port of this machine, but the app's.
        launchOptions: {
          args: [`--host-resolver-rules=MAP localhost:${String(PORT)} 127.0.0.1:${String(PORT)}, MAP * ~NOTFOUND`],
        },
      },
    },
  ],
  webServer: {
    command: `node e2e/serve.ts ${PORT}`,
    url: baseURL,
    reuseExistingServer: false,
    timeout: 120_000,
  },
});
