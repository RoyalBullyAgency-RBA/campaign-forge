// Browser journeys through the frozen prototype, as screenshots the owner says "go" to.
// One command starts the prototype on a port of its own and walks every journey:
//   bunx playwright test -c playwright.journeys.config.ts
// Each journey's screenshots land in .proof/runs/, listed in .proof/proof.json by tests/proof/reporter.ts.
// The existing playwright.config.ts and e2e/ belong to the old app and are left alone.
import { defineConfig, devices } from "@playwright/test";

const PORT = 8191;
const app = `http://127.0.0.1:${String(PORT)}`;

export default defineConfig({
  testDir: "tests/e2e",
  outputDir: ".proof/runs",
  workers: 1,
  fullyParallel: false,
  retries: 0,
  forbidOnly: Boolean(process.env["CI"]),
  reporter: [["list"], ["./tests/proof/reporter.ts"]],
  use: {
    ...devices["Desktop Chrome"],
    baseURL: app,
    viewport: { width: 1440, height: 900 },
    locale: "en-US",
    timezoneId: "America/Chicago",
    // Create and copy link writes the link to the clipboard, as it would for a person.
    permissions: ["clipboard-read", "clipboard-write"],
    screenshot: "only-on-failure",
    trace: "retain-on-failure",
  },
  webServer: {
    // The prototype's own dev server, without opening a browser.
    command: `node node_modules/vite/bin/vite.js --port ${String(PORT)} --strictPort --host 127.0.0.1`,
    url: `${app}/v2/dashboard`,
    reuseExistingServer: false,
    timeout: 120_000,
    // Empty keys win over .env.local: the prototype stays on its made-up ElevenLabs account and voices, and no
    // journey spends anything or depends on what a real account holds.
    env: { ELEVENLABS_API_KEY: "", LEONARDO_API_KEY: "" },
  },
});
