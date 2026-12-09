// Browser journeys against the real app, the local database (bunx supabase start) and a fake ElevenLabs.
// Every run leaves each journey's screenshots in .proof/runs/ and lists them in .proof/proof.json,
// which the check holds to the proof rules (tests/proof/). PROOF=1 also records a video of each journey.
import { defineConfig, devices } from "@playwright/test";
import { readFileSync } from "node:fs";
import { parseEnv } from "node:util";

const PORT = 4310;
const FAKE = 54400;
const proof = Boolean(process.env["PROOF"]);
// Set outright: a VITE_ value already in the environment (bun loads .env, which is production's)
// would otherwise win over .env.local-db.
const local = parseEnv(readFileSync(".env.local-db", "utf8"));

export default defineConfig({
  testDir: "tests/e2e",
  outputDir: ".proof/runs",
  fullyParallel: false,
  workers: 1,
  forbidOnly: Boolean(process.env["CI"]),
  retries: 0,
  reporter: process.env["CI"]
    ? [
        ["list"],
        ["html", { open: "never", outputFolder: ".proof/report" }],
        ["./tests/proof/reporter.ts"],
      ]
    : [["list"], ["./tests/proof/reporter.ts"]],
  timeout: 60_000,
  expect: { timeout: 10_000 },
  use: {
    baseURL: `http://127.0.0.1:${PORT}`,
    ...devices["Desktop Chrome"],
    viewport: { width: 1440, height: 900 },
    video: proof ? "on" : "retain-on-failure",
    screenshot: "only-on-failure",
    trace: "retain-on-failure",
  },
  webServer: [
    {
      command: "bun tests/fakes/elevenlabs.ts",
      url: `http://127.0.0.1:${FAKE}/__requests`,
      env: { FAKE_ELEVENLABS_PORT: String(FAKE) },
      reuseExistingServer: !process.env["CI"],
    },
    {
      command: `bunx vite dev --mode local-db --port ${PORT} --strictPort --host 127.0.0.1`,
      url: `http://127.0.0.1:${PORT}/sign-in`,
      env: {
        VITE_SUPABASE_URL: local["VITE_SUPABASE_URL"] ?? "",
        VITE_SUPABASE_PUBLISHABLE_KEY: local["VITE_SUPABASE_PUBLISHABLE_KEY"] ?? "",
        ELEVENLABS_API_KEY: "test-key",
        ELEVENLABS_BASE_URL: `http://127.0.0.1:${FAKE}`,
      },
      reuseExistingServer: !process.env["CI"],
      timeout: 120_000,
    },
  ],
});
