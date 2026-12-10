// The journeys' fixtures, with a second person's browser: someone opening a link they were sent,
// or a teammate looking at what another one saved.
import type { BrowserContext, Page } from "@playwright/test";

import { test as journey } from "./fixtures";

/** A page of a browser of its own, for a second person. */
type Another = () => Promise<Page>;

export const test = journey.extend<{ another: Another }>({
  // Each second person's browser is closed when the journey ends.
  another: async ({ browser }, provide) => {
    const opened: BrowserContext[] = [];
    await provide(async () => {
      const context = await browser.newContext();
      opened.push(context);
      return context.newPage();
    });
    for (const context of opened) await context.close();
  },
});

export { expect } from "./fixtures";
