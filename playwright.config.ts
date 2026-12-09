// Browser journeys against the real app, this run's own database and a fake ElevenLabs.
// Every run leaves each journey's screenshots in .proof/runs/ and lists them in .proof/proof.json,
// which the check holds to the proof rules (tests/proof/). PROOF=1 also records a video of each journey.
import { defineConfig, devices } from "@playwright/test";

// The check starts the database and picks the ports, so two checkouts can run at once.
function given(name: string): string {
  const value = process.env[name];
  if (!value) {
    throw new Error(
      `${name} isn't set. Journeys run through the check, which starts their database: node scripts/check.ts, or node scripts/test.ts <file> <junit> for one file.`,
    );
  }
  return value;
}

const app = `http://127.0.0.1:${given("APP_PORT")}`;
const fake = `http://127.0.0.1:${given("FAKE_ELEVENLABS_PORT")}`;
const proof = Boolean(process.env["PROOF"]);

export default defineConfig({
  testDir: "tests/e2e",
  outputDir: ".proof/runs",
  workers: 1,
  forbidOnly: Boolean(process.env["CI"]),
  reporter: process.env["CI"]
    ? [
        ["list"],
        ["html", { open: "never", outputFolder: ".proof/report" }],
        ["./tests/proof/reporter.ts"],
      ]
    : [["list"], ["./tests/proof/reporter.ts"]],
  use: {
    baseURL: app,
    ...devices["Desktop Chrome"],
    viewport: { width: 1440, height: 900 },
    // A journey pastes what the app copied, as the person who clicked "copy" would.
    permissions: ["clipboard-read", "clipboard-write"],
    video: proof ? "on" : "retain-on-failure",
    screenshot: "only-on-failure",
    trace: "retain-on-failure",
  },
  webServer: [
    {
      command: "node tests/fakes/elevenlabs.ts",
      url: `${fake}/__requests`,
    },
    {
      command: `node node_modules/vite/bin/vite.js dev --port ${given("APP_PORT")} --strictPort --host 127.0.0.1`,
      url: `${app}/sign-in`,
      // Set outright, so they win over production's values in .env.
      env: {
        VITE_SUPABASE_URL: given("LOCAL_SUPABASE_URL"),
        VITE_SUPABASE_PUBLISHABLE_KEY: given("LOCAL_SUPABASE_KEY"),
        ELEVENLABS_API_KEY: "test-key",
        ELEVENLABS_BASE_URL: fake,
      },
    },
  ],
});
