import { readFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { expect, test as base, type Page } from "@playwright/test";

const ACCOUNT_FILE = join(homedir(), ".config", "campaign-forge", "test-account.json");

/** Typing the password into the page would put it in Playwright's failure log. */
async function signIn() {
  // Vite loads a native addon, which the fake run refuses, so only a live sign-in loads it.
  const { loadEnv } = await import("vite");
  const env = loadEnv("development", process.cwd(), "VITE_");
  const url = env["VITE_SUPABASE_URL"];
  if (!url) throw new Error("VITE_SUPABASE_URL is not set");
  const apikey = env["VITE_SUPABASE_PUBLISHABLE_KEY"];
  if (!apikey) throw new Error("VITE_SUPABASE_PUBLISHABLE_KEY is not set");
  const response = await fetch(`${url}/auth/v1/token?grant_type=password`, {
    method: "POST",
    headers: { apikey, "content-type": "application/json" },
    body: readFileSync(ACCOUNT_FILE, "utf8"),
  });
  if (!response.ok) throw new Error(`the test account could not sign in (${String(response.status)})`);
  const [projectRef] = new URL(url).hostname.split(".", 1);
  return { key: `sb-${projectRef ?? ""}-auth-token`, session: await response.text() };
}

/**
 * Answers one edge function with `body`, which must have the shape the real function returns.
 * A string is sent as an event stream, anything else as JSON.
 */
type FakeFunction = (name: string, body: unknown, status?: number) => Promise<void>;

/**
 * A page signed in to the live database as the test account.
 *
 * Edge functions spend AI credits, publish posts and send email, so none is ever
 * reached: a call fails the test unless `fakeFunction` answers it.
 */
export const test = base.extend<{ signedInPage: Page; fakeFunction: FakeFunction; liveAccount: boolean }>({
  /** Only playwright.signed-in.config.ts starts the app on the live database. */
  liveAccount: [false, { option: true }],

  /** Automatic, so every test blocks edge functions whether or not it fakes one. */
  fakeFunction: [
    async ({ context }, provide) => {
      const unanswered: string[] = [];
      const cors = { "access-control-allow-origin": "*", "access-control-allow-headers": "*" };

      await context.route(/[/]functions[/]v1[/]/, async (route) => {
        unanswered.push(new URL(route.request().url()).pathname);
        await route.abort();
      });

      await provide(async (name, body, status = 200) => {
        await context.route(new RegExp(`/functions/v1/${name}([?]|$)`), (route) =>
          route.fulfill(
            route.request().method() === "OPTIONS"
              ? { status: 204, headers: cors }
              : typeof body === "string"
                ? { status, headers: cors, contentType: "text/event-stream", body }
                : { status, headers: cors, json: body },
          ),
        );
      });

      expect(unanswered, "edge functions called without a fake").toEqual([]);
    },
    { auto: true },
  ],

  signedInPage: async ({ page, liveAccount }, provide) => {
    if (!liveAccount) throw new Error("run this with --config playwright.signed-in.config.ts");
    await page.addInitScript(({ key, session }) => {
      if (localStorage.getItem(key) === null) localStorage.setItem(key, session);
    }, await signIn());
    await page.goto("/");
    await expect(page).toHaveURL(/[/]dashboard$/);
    await provide(page);
  },
});

export { expect };
