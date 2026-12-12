// Journeys: browser tests against the built app, served by Node on this run's own port, and this
// run's own database. Every run leaves each journey's screenshots in .proof/runs/ and lists them
// in .proof/proof.json, which the check holds to the proof rules (tests/proof/). On CI it also
// records a video of each journey. Every outside service the app talks to is its fake
// (tests/fakes/index.ts): the app is started with the settings that send it there, and the
// journeys' fixture serves each one (tests/e2e/fixtures.ts).
import { defineConfig, devices } from "@playwright/test";

import { FAKES } from "./tests/fakes/index.ts";
import { appSettings } from "./tests/support/fakes.ts";

// The check and scripts/test.ts start the database, build the app and pick the port.
function given(name: string): string {
  const value = process.env[name];
  if (!value) {
    throw new Error(
      `${name} isn't set. Journeys run through the check, which starts their database: node scripts/check.ts, or node scripts/test.ts <file> <junit report> for one file.`,
    );
  }
  return value;
}

const app = `http://127.0.0.1:${given("APP_PORT")}`;
const ci = Boolean(process.env["CI"]);

export default defineConfig({
  testDir: "tests/e2e",
  outputDir: ".proof/runs",
  workers: 1,
  forbidOnly: true,
  reporter: [["list"], ["./tests/proof/reporter.ts"]],
  use: {
    baseURL: app,
    ...devices["Desktop Chrome"],
    viewport: { width: 1440, height: 900 },
    // A journey pastes what the app copied, as the person who clicked "copy" would.
    permissions: ["clipboard-read", "clipboard-write"],
    // The app ends every fade and slide at once when a person asks for less motion (src/styles.css),
    // so nothing on a journey's page is ever halfway: a toast that times out is there or it's gone.
    reducedMotion: "reduce",
    // The same time zone on every machine, so a date on a screen doesn't depend on where the run
    // was: GitHub's runner is in UTC. A journey about another zone says so with test.use()
    // (tests/e2e/time-zone.spec.ts).
    timezoneId: "UTC",
    video: ci ? "on" : "retain-on-failure",
    screenshot: "only-on-failure",
    trace: "retain-on-failure",
  },
  webServer: {
    command: "node .output/server/index.mjs",
    url: `${app}/`,
    // Set outright, so nothing from the machine or a .env file points the app elsewhere.
    env: {
      HOST: "127.0.0.1",
      PORT: given("APP_PORT"),
      SUPABASE_URL: given("LOCAL_SUPABASE_URL"),
      SUPABASE_PUBLISHABLE_KEY: given("LOCAL_SUPABASE_PUBLISHABLE_KEY"),
      ...appSettings(FAKES),
    },
  },
});
