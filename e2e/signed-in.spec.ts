import { expect, test } from "./signed-in";

const callFunction = (name: string) =>
  fetch(`${location.origin}/functions/v1/${name}`, { method: "POST" })
    .then((response) => response.json() as Promise<unknown>)
    .catch(() => "blocked");

test("the test account reaches its dashboard", async ({ signedInPage }) => {
  await expect(signedInPage.getByRole("heading", { name: /^Welcome back,/ })).toBeVisible();
});

test("a faked edge function answers with its fake", async ({ signedInPage, fakeFunction }) => {
  await fakeFunction("ai-form-guide", { reply: "faked" });
  expect(await signedInPage.evaluate(callFunction, "ai-form-guide")).toEqual({ reply: "faked" });
});

test("an edge function without a fake is blocked and fails the test", async ({ signedInPage }) => {
  test.fail();
  expect(await signedInPage.evaluate(callFunction, "ai-chat")).toBe("blocked");
});
