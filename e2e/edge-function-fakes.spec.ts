// The signed-in run's edge-function guard (e2e/signed-in.ts), shown on a plain page so it needs no live account.
import { FAKE_URL } from "./fake/host";
import { expect, test } from "./signed-in";

const callFunction = (url: string) =>
  fetch(url, { method: "POST" })
    .then((response) => response.json() as Promise<unknown>)
    .catch(() => "blocked");

const functionUrl = (name: string) => `${FAKE_URL}/functions/v1/${name}`;

// The shape ai-form-guide returns on success (supabase/functions/ai-form-guide/index.ts).
const formGuideReply = {
  message: "Your campaign needs a name first.",
  suggestions: [{ field: "name", label: "Campaign name", value: "Spring launch" }],
  welcomeMessage: "Hi! I'll help you fill in this form.",
};

test("a faked edge function answers with its fake", async ({ page, fakeFunction }) => {
  await fakeFunction("ai-form-guide", formGuideReply);
  expect(await page.evaluate(callFunction, functionUrl("ai-form-guide"))).toEqual(formGuideReply);
});

test("an edge function without a fake is blocked and fails the test, though the test never asks for the fixture", async ({
  page,
}) => {
  test.fail();
  expect(await page.evaluate(callFunction, functionUrl("ai-chat"))).toBe("blocked");
});
