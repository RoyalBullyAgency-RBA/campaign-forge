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
  PARTIAL_READS,
  RAW_CONTROLS,
  RERUNS,
  SHARED_STATE,
  SLEEPS,
  STALE_REFRESHES,
  SWALLOWED_ERRORS,
  TIMEOUTS,
  TIMERS_IN_FAKES,
  UNCHECKED_INPUT,
  UNVERSIONED_UPDATES,
} from "../../eslint-rules/banned.js";

async function failures(list: Banned[], code: string, file = "tests/e2e/example.spec.ts") {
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
  const [result] = await eslint.lintText(code, { filePath: file });
  return result?.messages.map((m) => m.message) ?? [];
}

type Case = { name: string; list: Banned[]; fails: string[]; passes: string[]; file?: string };

const lists: Case[] = [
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
    name: "a read of the page that doesn't wait",
    list: EARLY_READS,
    fails: [
      "const before = await links.allTextContents();",
      "const rows = await page.getByRole('row').count();",
      "if (await page.getByText('Saved').isVisible()) await page.reload();",
      "const name = await page.getByLabel('Name').inputValue();",
      "const href = await link.getAttribute('href');",
      "for (const row of await rows.all()) await row.click();",
    ],
    passes: [
      "await expect(page.getByRole('row')).toHaveCount(3);",
      "await expect.poll(() => page.getByRole('row').count()).toBeGreaterThan(2);",
      "await Promise.all([first.click(), second.click()]);",
      "const link = await page.evaluate(() => navigator.clipboard.readText());",
    ],
  },
  {
    name: "a refresh a read already on its way can answer",
    list: STALE_REFRESHES,
    file: "src/example.tsx",
    fails: [
      "void qc.invalidateQueries({ queryKey: keys.voices });",
      "await queryClient.refetchQueries({ queryKey: ['clients'] });",
    ],
    passes: ["void refreshed(qc, [keys.voices]);"],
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
  {
    name: "a save that doesn't check the version it read",
    list: UNVERSIONED_UPDATES,
    fails: [
      'ok(await db().from("clients").update({ name }).eq("id", id));',
      'ok(await db().from("clients").update({ name, version: read + 1 }).eq("id", id));',
      'ok(await db().from("clients").update({ name }).eq("id", id).eq("version", read));',
      'ok(await db().from("clients").update(fields).eq("id", id).eq("version", read));',
    ],
    passes: [
      'maybe(await db().from("clients").update({ name, version: read + 1 }).eq("id", id).eq("version", read).select("version").maybeSingle());',
      'ok(await db().rpc("set_voice", { target_person: id, new_voice: voice }));',
      "const route = Route.update({ id: '/' });",
    ],
  },
  {
    name: "a list that can stop short",
    list: PARTIAL_READS,
    fails: [
      'const rows = await everyRow(() => db().from("clients").select("id").limit(200));',
      'const rows = must(await db().from("clients").select("id").range(0, 99));',
      // A query awaited bare, however many calls it chains: its error and its row limit go unseen.
      ...Array.from(
        { length: CHAIN },
        (_, calls) => `const { data } = await db().from("clients")${'.eq("a", 1)'.repeat(calls)};`,
      ),
      'const { data } = await db().rpc("team");',
    ],
    passes: [
      'const rows = await everyRow(() => db().from("clients").select("id").order("id"));',
      'const row = maybe(await db().from("clients").select("id").eq("id", id).maybeSingle());',
      'ok(await db().rpc("rename_me", { new_name: name }));',
      "const { data } = await db().auth.getSession();",
      "await withFiles(id, files, before, async (paths) => ok(await db().rpc('save', { paths })));",
    ],
  },
  {
    name: "a control outside the one action",
    list: RAW_CONTROLS,
    file: "src/example.tsx",
    fails: [
      "export const Save = () => <button onClick={save}>Save</button>;",
      "export const Join = () => <form onSubmit={join}><input name='name' /></form>;",
    ],
    passes: [
      "export const Save = () => <ActionButton onClick={save}>Save</ActionButton>;",
      "export const Save = () => <Button onClick={save}>Save</Button>;",
      "export const Join = () => <ActionForm onSubmit={join}><input name='name' /></ActionForm>;",
      "export const Trigger = () => <PopoverTrigger asChild><button>Open</button></PopoverTrigger>;",
    ],
  },
];

describe("banned shapes", () => {
  for (const { name, list, fails, passes, file } of lists) {
    const fixes = new Set(list.map((entry) => entry.message));
    for (const code of fails) {
      it(`${name}: fails ${code.split("\n").join(" ")}`, async () => {
        const found = await failures(list, code, file);
        expect(found.length).toBeGreaterThan(0);
        for (const message of found) expect(fixes).toContain(message);
      });
    }
    for (const code of passes) {
      it(`${name}: passes ${code.split("\n").join(" ")}`, async () => {
        expect(await failures(list, code, file)).toEqual([]);
      });
    }
  }

  it("has a mistake here for every shape in every list", async () => {
    for (const { list, fails, file } of lists) {
      for (const entry of list) {
        const caught = await Promise.all(fails.map((code) => failures([entry], code, file)));
        expect(
          caught.some((found) => found.length > 0),
          entry.selector,
        ).toBe(true);
      }
    }
  });
});
