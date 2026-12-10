// What every journey is built from. A journey takes a screenshot with `shot("name")` at each step
// a person would look at, after waiting for what that step shows. Each screenshot, and the page
// every journey ends on, is checked with axe for WCAG 2.2 A and AA, so no journey has to remember
// to. The check fails a journey that passes without a screenshot, and a screen no journey took one
// on: tests/proof/proof.ts.
import AxeBuilder from "@axe-core/playwright";
import { expect, test as base, type BrowserContext, type Page } from "@playwright/test";

import type { Shot } from "../proof/proof.ts";

/** A screenshot of the journey's page, or of another page it opened, such as a second person's. */
type Shoot = (name: string, of?: Page) => Promise<void>;

/** Every fade and slide on the page that ends has ended, so what's shown is what a person sees. */
const settled = (page: Page) =>
  page.evaluate(async () => {
    const ending = document
      .getAnimations()
      .filter((animation) => animation.effect?.getComputedTiming().endTime !== Infinity);
    await Promise.allSettled(ending.map((animation) => animation.finished));
  });

/** What a keyboard or a screen reader can't use on the page as it is now: WCAG 2.2, A and AA. */
async function unusable(page: Page): Promise<string[]> {
  await settled(page);
  const { violations } = await new AxeBuilder({ page })
    .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"])
    .analyze();
  return violations.flatMap((violation) =>
    violation.nodes.map(
      (node) => `${violation.id}: ${violation.help}. ${node.failureSummary ?? ""}\n  ${node.html}`,
    ),
  );
}

/** A page of a browser of its own, for a second person: someone opening a link they were sent. */
type Another = () => Promise<Page>;

export const test = base.extend<{ shot: Shoot; another: Another; usable: undefined }>({
  shot: async ({ page }, provide, info) => {
    const taken: Shot[] = [];
    await provide(async (name, of = page) => {
      const file = info.outputPath(`${String(taken.length + 1).padStart(2, "0")}-${name}.png`);
      await settled(of);
      await of.screenshot({ path: file });
      taken.push({ name, file, screen: new URL(of.url()).pathname });
      expect(await unusable(of), `Not usable by everyone at "${name}"`).toEqual([]);
    });
    // The proof reporter reads this list: tests/proof/reporter.ts.
    await info.attach("proof", { body: JSON.stringify(taken), contentType: "application/json" });
  },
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
  // On for every journey: the page it ends on is one everyone can use.
  usable: [
    async ({ page }, provide, info) => {
      await provide(undefined);
      if (info.status !== "passed") return;
      expect(await unusable(page), "Not usable by everyone where the journey ended").toEqual([]);
    },
    { auto: true },
  ],
});

export { expect };
