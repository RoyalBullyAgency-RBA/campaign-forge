import { defineConfig, devices } from "@playwright/test";
import { appPort } from "./e2e/port.ts";
import { BROWSER_ENDPOINT, isolated } from "./e2e/isolation/names.ts";

/**
 * e2e/isolation/run.ts starts the app and the browser, and this run under a guard that lets Node reach
 * only them. A run started any other way would not be guarded, so it stops here.
 *
 * The runner picks the port (`E2E_PORT`, or a free one) and passes it on, so two checkouts can run at once.
 */
const wsEndpoint = process.env[BROWSER_ENDPOINT];
// `--list` runs no test, so the wrapper starts no browser for it.
const listing = process.argv.includes("--list");
if (!isolated() || (wsEndpoint === undefined && !listing)) {
  throw new Error("Run the fake browser tests with `bun run test:e2e [file]` or `bun run test:e2e:ui`.");
}
const PORT = appPort();
const baseURL = `http://localhost:${String(PORT)}`;

export default defineConfig({
  testDir: "./e2e",
  // Those need the live test account: playwright.signed-in.config.ts. The isolation tests run on Vitest.
  testIgnore: ["**/*signed-in.spec.ts", "e2e/isolation/**"],
  fullyParallel: true,
  forbidOnly: !!process.env["CI"],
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
  // The browser finds no host, nor any port of this machine, but the app's: e2e/isolation/run.ts.
  projects: [{ name: "chromium", use: { ...devices["Desktop Chrome"], connectOptions: { wsEndpoint: wsEndpoint ?? "" } } }],
});
