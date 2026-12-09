// Each list of banned shapes fails the mistake it's for, with a message that names the fix, and
// passes the fix itself.
import { ESLint } from "eslint";
import tseslint from "typescript-eslint";
import { describe, expect, it } from "vitest";

import {
  type Banned,
  CLOCK_IN_TESTS,
  RERUNS,
  SHARED_STATE,
  SLEEPS,
  SWALLOWED_ERRORS,
  TIMEOUTS,
  TIMERS_IN_FAKES,
  UNCHECKED_INPUT,
} from "../../eslint-rules/banned.js";

async function failures(list: Banned[], code: string) {
  const eslint = new ESLint({
    overrideConfigFile: true,
    overrideConfig: [
      {
        files: ["**/*.{ts,tsx}"],
        languageOptions: { parser: tseslint.parser },
        rules: { "no-restricted-syntax": ["error", ...list] },
      },
    ],
  });
  const [result] = await eslint.lintText(code, { filePath: "tests/e2e/example.spec.ts" });
  return result?.messages.map((m) => m.message) ?? [];
}

const lists: { name: string; list: Banned[]; fails: string[]; passes: string[] }[] = [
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
    fails: [
      "setInterval(() => (slotsUsed += 1), 1000);",
      "globalThis.setTimeout(expire, 60_000);",
      'import { setInterval } from "node:timers";',
    ],
    passes: ['if (path === "/__use-a-slot") slotsUsed += 1;'],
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
      "await expect(async () => {}).toPass();",
      "export default defineConfig({ retries: 2 });",
      "export default defineConfig({ test: { retry: 3 } });",
      'export default defineConfig({ "retries": 2 });',
    ],
    passes: ["await expect.poll(() => count()).toBe(2);"],
  },
  {
    name: "state kept between tests",
    list: SHARED_STATE,
    fails: [
      "beforeAll(async () => {});",
      "test.afterAll(async () => {});",
      "let client = '';",
      "export let client = '';",
      "describe('clients', () => {\n  let client = '';\n});",
      "test.describe.serial('clients', () => {});",
    ],
    passes: ["test('saves', async () => {\n  let client = '';\n  client = 'a';\n});"],
  },
  {
    name: "a clock read in a test",
    list: CLOCK_IN_TESTS,
    fails: [
      "const t = Date.now();",
      "const t = new Date();",
      "const t = performance.now();",
      "const t = globalThis.Date.now();",
      "const t = new globalThis.Date();",
      "const t = Date();",
      "const t = Temporal.Now.instant();",
    ],
    passes: ['const t = new Date("2026-01-01T12:00:00Z");'],
  },
  {
    name: "a swallowed error",
    list: SWALLOWED_ERRORS,
    fails: [
      "try {\n  await save(lead);\n} catch {}",
      "try {\n  await save(lead);\n} catch (error) {\n  console.error(error);\n}",
      "await save(lead).catch(() => {});",
      "await save(lead).catch(console.error);",
      "await save(lead).catch((error) => console.error(error));",
      "await save(lead).catch((error) => {\n  console.log(error);\n});",
    ],
    passes: [
      "try {\n  await save(lead);\n} catch (error) {\n  await undo();\n  throw error;\n}",
      "await save(lead).catch((error: unknown) => toast.error(describe(error)));",
    ],
  },
  {
    name: "unchecked input",
    list: UNCHECKED_INPUT,
    fails: [
      "export const save = createServerFn({ method: 'POST' }).handler(({ data }) => store(data));",
      "export const save = createServerFn().middleware([member]).handler(async ({ data }) => store(data));",
      "export const save = createServerFn().handler(store);",
    ],
    passes: [
      "export const save = createServerFn().validator(input).handler(({ data }) => store(data));",
      "export const save = createServerFn().validator(input).middleware([member]).handler(({ data }) => store(data));",
      "export const list = createServerFn({ method: 'GET' }).handler(async () => all());",
    ],
  },
];

describe("banned shapes", () => {
  for (const { name, list, fails, passes } of lists) {
    const fixes = new Set(list.map((entry) => entry.message));
    for (const code of fails) {
      it(`${name}: fails ${code.split("\n").join(" ")}`, async () => {
        const found = await failures(list, code);
        expect(found.length).toBeGreaterThan(0);
        for (const message of found) expect(fixes).toContain(message);
      });
    }
    for (const code of passes) {
      it(`${name}: passes ${code.split("\n").join(" ")}`, async () => {
        expect(await failures(list, code)).toEqual([]);
      });
    }
  }

  it("has a mistake here for every shape in every list", async () => {
    for (const { list, fails } of lists) {
      for (const entry of list) {
        const caught = await Promise.all(fails.map((code) => failures([entry], code)));
        expect(
          caught.some((found) => found.length > 0),
          entry.selector,
        ).toBe(true);
      }
    }
  });
});
