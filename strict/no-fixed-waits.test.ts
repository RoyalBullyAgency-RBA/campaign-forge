// Lints samples with the entries the repo's config uses.
import { ESLint } from "eslint";
import tseslint from "typescript-eslint";
import { expect, test } from "vitest";
import { noFixedWaits } from "./no-fixed-waits.ts";

const eslint = new ESLint({
  cwd: import.meta.dirname,
  overrideConfigFile: true,
  overrideConfig: [
    {
      files: ["**/*.ts"],
      languageOptions: { parser: tseslint.parser },
      rules: { "no-restricted-syntax": ["error", ...noFixedWaits] },
    },
  ],
});

/** The lines the entries report in `code`. */
async function reported(code: string): Promise<number[]> {
  const [result] = await eslint.lintText(code, { filePath: "sample.spec.ts" });
  return (result?.messages ?? []).map(({ line }) => line);
}

test.each([
  ["await page.waitForTimeout(50);"],
  ['await page["waitForTimeout"](50);'],
  ["const wait = page.waitForTimeout.bind(page);"],
])("a fixed wait fires: %s", async (code) => {
  expect(await reported(code)).toEqual([1]);
});

test.each([
  ['await page.waitForEvent("pageerror");'],
  ["await new Promise((done) => setTimeout(done, 50));"],
  ['await expect(page.getByText("Saved")).toBeVisible();'],
])("waiting for something passes: %s", async (code) => {
  expect(await reported(code)).toEqual([]);
});
