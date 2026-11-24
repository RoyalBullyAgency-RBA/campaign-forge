import { defineConfig, devices } from "@playwright/test";

/**
 * Port 8080 is Lovable's convention, so *every* Lovable-derived project on this
 * machine defaults to it -- and a sibling project's dev server left running will
 * answer on it. Playwright cannot tell the difference: with `reuseExistingServer`
 * it happily adopts whatever is already listening, and the suite then asserts
 * against a completely different application. That is not hypothetical; it
 * happened here, against `crm-frontend`.
 *
 * So: never reuse, and pass `--strictPort` so Vite refuses to quietly slide to
 * 8081 and leave `baseURL` pointing at the squatter. A busy port now fails the
 * run with a port-in-use error instead of producing confident wrong answers.
 *
 * Set `E2E_PORT` to run alongside a dev server you want to keep.
 */
const PORT = Number(process.env.E2E_PORT ?? 8080);
const baseURL = `http://localhost:${PORT}`;

export default defineConfig({
  testDir: "./e2e",
  // Playwright empties this folder at the start of every run. Screenshots go to
  // test-results/screens (e2e/helpers.ts), beside it, so they outlive a run.
  outputDir: "test-results/run",
  // Many full page loads from a dev server, on a machine that may be busy.
  timeout: 60_000,
  expect: { timeout: 15_000 },
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 2 : 0,
  workers: process.env.CI ? 1 : undefined,
  reporter: process.env.CI ? "github" : "list",
  use: {
    baseURL,
    trace: "on-first-retry",
    // Second lock behind e2e/fake-backend.ts: the browser can look up no host but this machine.
    launchOptions: {
      args: ["--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE localhost"],
    },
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
