// What every journey is built from. A journey takes a screenshot with `shot("name")` at each step
// a person would look at, after waiting for what that step shows. Each screenshot, and the page
// every journey ends on, is checked with axe for WCAG 2.2 A and AA, so no journey has to remember
// to. The check fails a journey that passes without a screenshot, and a screen no journey took one
// on: tests/proof/proof.ts. Every outside service's fake (tests/fakes/index.ts) is served here, in
// the journeys' own process, at the address the app was started with: a journey changes a fake's
// state by calling the fake's own functions. Each journey starts from the database and the mailbox
// as the run started them, so the same commit takes the same screenshots on every run.
import AxeBuilder from "@axe-core/playwright";
import { expect, test as base, type Page } from "@playwright/test";

import { startOver } from "../../scripts/stack.ts";
import { FAKES } from "../fakes/index.ts";
import type { Shot } from "../proof/proof.ts";
import { serveAll } from "../support/fakes.ts";
import { emptyMailbox } from "../support/mailbox.ts";

/** A screenshot of the journey's page, or of another page it opened, such as a second person's. */
type Shoot = (name: string, of?: Page) => Promise<void>;

/**
 * Every fade and slide on the page that ends has ended, so what's shown is what a person sees.
 * Journeys run with reduced motion (playwright.config.ts), which the app honors by ending each one
 * at once, so none can start between this wait and the read after it: a toast that times out is
 * there or it's gone. This wait is for what a library animates from a script regardless.
 */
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

export const test = base.extend<
  { world: undefined; shot: Shoot; usable: undefined },
  { fakes: undefined }
>({
  // On for every journey, before it makes anything: the rows and the mail the run started with,
  // and nothing a test before it left. What a screen lists is then what this journey made, so it
  // names its things plainly, and the lists' order and counts are the same on every run.
  world: [
    async ({}, provide) => {
      startOver();
      await emptyMailbox();
      await provide(undefined);
    },
    { auto: true },
  ],
  // On for every journey: each outside service's fake is up where the app was sent.
  fakes: [
    async ({}, provide) => {
      const close = await serveAll(FAKES);
      await provide(undefined);
      await close();
    },
    { scope: "worker", auto: true },
  ],
  shot: async ({ page }, provide, info) => {
    const taken: Shot[] = [];
    await provide(async (name, of = page) => {
      const file = info.outputPath(`${String(taken.length + 1).padStart(2, "0")}-${name}.png`);
      await settled(of);
      // The run's own address, as in an invite link, is on a free port that differs on every run,
      // so it's covered, with what follows it in the same text, such as the link's secret token.
      await of.screenshot({ path: file, mask: [of.getByText(new URL(of.url()).host)] });
      taken.push({ name, file, screen: new URL(of.url()).pathname });
      expect(await unusable(of), `Not usable by everyone at "${name}"`).toEqual([]);
    });
    // The proof reporter reads this list: tests/proof/reporter.ts.
    await info.attach("proof", { body: JSON.stringify(taken), contentType: "application/json" });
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
