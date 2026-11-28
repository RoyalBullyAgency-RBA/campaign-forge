// The signed-in run's edge-function guard (e2e/signed-in.ts), shown on a plain page so it needs no live account.
import { FAKE_URL } from "./fake/host";
import { expect, test } from "./signed-in";

const callFunction = (url: string) =>
  fetch(url, { method: "POST" })
    .then((response) => response.json() as Promise<unknown>)
    .catch(() => "blocked");

const functionUrl = (name: string) => `${FAKE_URL}/functions/v1/${name}`;

test("a faked edge function answers with its fake", async ({ page, fakeFunction }) => {
  await fakeFunction("ai-form-guide", { reply: "faked" });
  expect(await page.evaluate(callFunction, functionUrl("ai-form-guide"))).toEqual({ reply: "faked" });
});

test("an edge function without a fake is blocked and fails the test, though the test never asks for the fixture", async ({
  page,
}) => {
  test.fail();
  expect(await page.evaluate(callFunction, functionUrl("ai-chat"))).toBe("blocked");
});
