import { defineConfig, devices } from "@playwright/test";
import { APP_PORT_VARIABLE, blockNetwork } from "./e2e/no-network";

/**
 * Never reuse a running server: it may belong to another checkout. `strictPort`
 * stops Vite moving to the next port, so a busy port fails the run.
 *
 * Set `E2E_PORT` to run two checkouts' tests at once.
 */
const PORT = Number(process.env.E2E_PORT ?? 8390);
const baseURL = `http://localhost:${PORT}`;

// Node reaches the app and nothing else: here, and in every process the run starts.
blockNetwork(PORT);
process.env[APP_PORT_VARIABLE] = String(PORT);
const guard = JSON.stringify(new URL("e2e/no-network.ts", import.meta.url).href);
if (!(process.env.NODE_OPTIONS ?? "").includes(guard)) {
  process.env.NODE_OPTIONS = `${process.env.NODE_OPTIONS ?? ""} --import ${guard}`.trim();
}

export default defineConfig({
  testDir: "./e2e",
  // Those need the live test account: playwright.signed-in.config.ts.
  testIgnore: "**/*signed-in.spec.ts",
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  retries: 0,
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
        // Even what is not intercepted finds no host but this one.
        launchOptions: { args: ["--host-resolver-rules=MAP * ~NOTFOUND , EXCLUDE localhost"] },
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
