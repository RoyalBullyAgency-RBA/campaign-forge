import type { Page } from "@playwright/test";
import { expect, type FakeBackend } from "./fake-backend";
import { everythingStored } from "./helpers";

/**
 * Proves made-up secrets are nowhere but, with `typed`, in the inputs they were typed into: not
 * stored, sent, logged, in the address or its history entry, or on the page.
 */
export async function expectNowhere(
  page: Page,
  backend: FakeBackend,
  secrets: string[],
  logged: string[],
  { typed = false } = {},
) {
  const shown = await page.evaluate(() => ({
    html: document.documentElement.outerHTML,
    history: JSON.stringify(window.history.state),
    inputs: Array.from(
      document.querySelectorAll<HTMLInputElement | HTMLTextAreaElement>("input, textarea"),
      (input) => input.value,
    ),
  }));
  const places = {
    stored: await everythingStored(page),
    sent: JSON.stringify(backend.sent),
    address: page.url(),
    logged: logged.join("\n"),
    html: shown.html,
    history: shown.history,
    inputs: typed ? "" : shown.inputs.join("\n"),
  };
  for (const [place, text] of Object.entries(places)) {
    for (const secret of secrets) expect(text.includes(secret), `a secret in ${place}`).toBe(false);
  }
}
