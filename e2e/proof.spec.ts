import { expect, test } from "./test";

// What `bun run proof` publishes, as e2e/isolation/proof.test.ts runs it: a screenshot saved in the output folder.
test("the sign-in page, as a screenshot for a PR", async ({ page }) => {
  await page.goto("/login");
  await expect(page.getByRole("heading", { name: "Welcome back" })).toBeVisible();
  await page.screenshot({ path: test.info().outputPath("sign-in.png") });
});
