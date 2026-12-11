// Each list of banned shapes fails the mistake it's for, with a message that names the fix, and
// passes the fix itself.
import { ESLint } from "eslint";
import tseslint from "typescript-eslint";
import { describe, expect, it } from "vitest";

import {
  type Banned,
  CHAIN,
  CLOCK_IN_TESTS,
  EARLY_READS,
  HAND_SHOTS,
  MOTION_IN_JOURNEYS,
  PARTIAL_READS,
  RANDOM_IN_JOURNEYS,
  RAW_CONTROLS,
  RERUNS,
  SCRIPTED_MOTION,
  SHARED_STATE,
  SLEEPS,
  STALE_REFRESHES,
  SWALLOWED_ERRORS,
  TIMEOUTS,
  TIMERS_IN_FAKES,
  UNCHECKED_INPUT,
  UNVERSIONED_UPDATES,
} from "../../eslint-rules/banned.js";

async function failures(list: Banned[], code: string) {
  const eslint = new ESLint({
    overrideConfigFile: true,
    overrideConfig: [
      {
        files: ["**/*.{ts,tsx}"],
        languageOptions: {
          parser: tseslint.parser,
          parserOptions: { ecmaFeatures: { jsx: true } },
        },
        rules: { "no-restricted-syntax": ["error", ...list] },
      },
    ],
  });
  const [result] = await eslint.lintText(code, { filePath: "example.tsx" });
  return result?.messages.map((message) => message.message) ?? [];
}

type Case = { name: string; list: Banned[]; fails: string[]; passes: string[] };

const cases: Case[] = [
  {
    name: "sleeps",
    list: SLEEPS,
    fails: [
      "await page.waitForTimeout(5000);",
      "await new Promise((done) => setTimeout(done, 500));",
      "window.setTimeout(next, 500);",
      'import { setTimeout as sleep } from "node:timers/promises";',
    ],
    passes: ["await expect(page.getByText('Saved')).toBeVisible();"],
  },
  {
    name: "a fake on a timer",
    list: TIMERS_IN_FAKES,
    fails: ["setInterval(() => (used += 1), 1000);", "globalThis.setTimeout(expire, 60_000);"],
    passes: ['if (path === "/__use") used += 1;'],
  },
  {
    name: "a test's own time limit",
    list: TIMEOUTS,
    fails: [
      "test.setTimeout(300_000);",
      "test.slow();",
      "test.describe.configure({ mode: 'default' });",
      "await expect(row).toBeVisible({ timeout: 60_000 });",
      "export default defineConfig({ timeout: 60_000 });",
      "export default defineConfig({ expect: { timeout: 10_000 } });",
      'export default defineConfig({ "testTimeout": 60_000 });',
      "page.setDefaultTimeout(60_000);",
      "it('saves', async () => {}, 60_000);",
      "it.skip('saves', async () => {}, 60_000);",
      "it.each(rows)('saves %s', async () => {}, 60_000);",
    ],
    passes: ["test('saves', async ({ page }) => {});", "await expect(row).toBeVisible();"],
  },
  {
    name: "running again until it passes",
    list: RERUNS,
    fails: [
      "await expect(async () => { await save(); }).toPass();",
      "export default defineConfig({ retries: 2 });",
      'export default defineConfig({ test: { "retry": 3 } });',
      "it('saves', { repeats: 5 }, async () => {});",
    ],
    passes: ["await expect.poll(() => count()).toBe(3);"],
  },
  {
    name: "state shared between tests",
    list: SHARED_STATE,
    fails: [
      "beforeAll(async () => { user = await newUser(); });",
      "test.afterAll(async () => {});",
      "let user;",
      "export let user;",
      "describe('rows', () => { let user; it('reads', () => {}); });",
      "test.describe.serial('flow', () => {});",
      "describe.sequential('flow', () => {});",
    ],
    passes: [
      "test('reads', async () => { let user = await newUser(); user = await newUser(); });",
      "const asked = [];",
    ],
  },
  {
    name: "a journey that turns motion back on",
    list: MOTION_IN_JOURNEYS,
    fails: [
      "await page.emulateMedia({ reducedMotion: 'no-preference' });",
      "const context = await browser.newContext({ reducedMotion: 'no-preference' });",
      "test.use({ reducedMotion: null });",
      'test.use({ "reducedMotion": "no-preference" });',
    ],
    passes: ["const context = await browser.newContext();", "await page.goto('/dashboard');"],
  },
  {
    name: "a screenshot a journey takes by hand",
    list: HAND_SHOTS,
    fails: [
      "await page.screenshot({ path: 'saved.png' });",
      "await card.screenshot();",
      "await other.screenshot({ fullPage: true });",
    ],
    passes: ["await shot('saved');", "await shot('their-view', other);"],
  },
  {
    name: "a journey that makes something different on every run",
    list: RANDOM_IN_JOURNEYS,
    fails: [
      "const name = `Harbor Lane Bakery ${randomUUID().slice(0, 4)}`;",
      "const email = `${crypto.randomUUID()}@test.local`;",
      'import { randomUUID } from "node:crypto";',
      'import { randomBytes } from "crypto";',
      "const pick = Math.floor(Math.random() * 3);",
      "crypto.getRandomValues(bytes);",
    ],
    passes: [
      'const name = "Harbor Lane Bakery";',
      'const email = "stefan.new@test.local";',
      'import { createHmac } from "node:crypto";',
    ],
  },
  {
    name: "an animation run from a script",
    list: SCRIPTED_MOTION,
    fails: [
      "element.animate([{ opacity: 0 }, { opacity: 1 }], 200);",
      "ref.current?.animate({ transform: ['none', 'scale(1.1)'] }, { duration: 300 });",
    ],
    passes: ['<div className="animate-in fade-in" />;', "element.classList.add('open');"],
  },
  {
    name: "a read of the page that doesn't wait",
    list: EARLY_READS,
    fails: [
      "const links = await page.getByRole('link').allTextContents();",
      "expect(await rows.count()).toBe(3);",
      "if (await banner.isVisible()) await close();",
      "const href = await link.getAttribute('href');",
    ],
    passes: [
      "await expect(rows).toHaveCount(3);",
      "await expect.poll(() => rows.count()).toBe(3);",
      "await Promise.all([a(), b()]);",
    ],
  },
  {
    name: "the clock in a test",
    list: CLOCK_IN_TESTS,
    fails: [
      "const at = new Date();",
      "Date.now();",
      "performance.now();",
      "Temporal.Now.instant();",
    ],
    passes: ['const at = new Date("2026-01-01T12:00:00Z");'],
  },
  {
    name: "a dropped failure",
    list: SWALLOWED_ERRORS,
    fails: [
      "try { await save(lead); } catch {}",
      "try { await save(lead); } catch (error) { console.error(error); }",
      "save(lead).catch(() => {});",
      "save(lead).catch((error) => console.log(error));",
      "save(lead).catch((error) => { console.warn(error); });",
      "save(lead).catch(console.error);",
    ],
    passes: [
      "try { await save(lead); } catch (error) { showError(error); }",
      "save(lead).catch(showError);",
    ],
  },
  {
    name: "a server function's input unparsed",
    list: UNCHECKED_INPUT,
    fails: [
      "createServerFn().handler(({ data }) => save(data));",
      "createServerFn({ method: 'POST' }).handler(async ({ data }) => save(data));",
      "createServerFn().handler(saveLead);",
    ],
    passes: [
      "createServerFn().validator(Lead).handler(({ data }) => save(data));",
      "createServerFn({ method: 'POST' }).inputValidator(Lead).handler(async ({ data }) => save(data));",
      "createServerFn().handler(() => listLeads());",
    ],
  },
  {
    name: "a save that doesn't check the version it read",
    list: UNVERSIONED_UPDATES,
    fails: [
      "await db.from('leads').update(fields).eq('id', id);",
      "await db.from('leads').update({ name, version: read + 1 }).eq('id', id);",
      "await db.from('leads').update({ name }).eq('id', id).eq('version', read);",
    ],
    passes: [
      "await db.from('leads').update({ name, version: read + 1 }).eq('id', id).eq('version', read);",
      "await db.rpc('mark_sent', { id });",
    ],
  },
  {
    name: "a list that can stop short",
    list: PARTIAL_READS,
    fails: [
      "const rows = must(await db.from('leads').select('*').limit(200));",
      "const rows = must(await db.from('leads').select('*').range(0, 99));",
      "const { data } = await db.from('leads').select('*');",
      "const { data } = await db.from('leads').select('*').eq('a', 1).order('id');",
      "const { data } = await db.rpc('leads_of', { id });",
    ],
    passes: [
      "const rows = await everyRow(() => db.from('leads').select('*', { count: 'exact' }).order('id'));",
      "const lead = must(await db.from('leads').select('*').eq('id', id).single());",
      "const lead = maybe(await db.from('leads').select('*').eq('id', id).maybeSingle());",
      "ok(await db.from('leads').delete().eq('id', id));",
    ],
  },
  {
    name: "a refresh a read on its way can answer",
    list: STALE_REFRESHES,
    fails: [
      "await queryClient.invalidateQueries({ queryKey: ['leads'] });",
      "void qc.refetchQueries({ queryKey: ['leads'] });",
    ],
    passes: ["await refreshed(queryClient, [['leads']]);"],
  },
  {
    name: "a control that works before the page does",
    list: RAW_CONTROLS,
    fails: ["<button onClick={save}>Save</button>;", "<form onSubmit={save}>{fields}</form>;"],
    passes: [
      "<Button onClick={save}>Save</Button>;",
      "<ActionForm onSubmit={save}>{fields}</ActionForm>;",
      '<button type="submit">Save</button>;',
    ],
  },
];

describe("banned shapes", () => {
  for (const { name, list, fails, passes } of cases) {
    describe(name, () => {
      it.each(fails)("fails %s", async (code) => {
        const found = await failures(list, code);
        expect(found.length).toBeGreaterThan(0);
        // The message names the fix, not only the mistake.
        for (const message of found) expect(message.length).toBeGreaterThan(60);
      });
      it.each(passes)("passes %s", async (code) => {
        expect(await failures(list, code)).toEqual([]);
      });
    });
  }

  it(`follows a query's chain of ${CHAIN} calls, .from() included, back to its start`, async () => {
    // .from(), .select() and the rest make CHAIN calls in all.
    const calls = Array.from({ length: CHAIN - 2 }, (_, at) => `.eq('c${at}', ${at})`).join("");
    expect(
      await failures(PARTIAL_READS, `await db.from('leads').select('*')${calls};`),
    ).not.toEqual([]);
  });
});
