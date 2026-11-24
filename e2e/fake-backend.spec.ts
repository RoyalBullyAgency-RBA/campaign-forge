import { expect, specsWithoutTheFake, test } from "./fake-backend";

const ELSEWHERE = "https://made-up.example.com/rest/v1/clients";

test.describe("the fake backend", () => {
  test("refuses and records a request to another host", async ({ page, backend }) => {
    await page.goto("/login");
    const answered = await page.evaluate(
      (url) =>
        fetch(url).then(
          () => true,
          () => false,
        ),
      ELSEWHERE,
    );

    expect(answered).toBe(false);
    expect(backend.unexpected).toEqual([`GET ${ELSEWHERE}`]);
    backend.unexpected.length = 0;
  });

  for (const [what, method, path] of [
    ["an unlisted table", "GET", "/rest/v1/teams"],
    ["a write", "PATCH", "/rest/v1/profiles"],
    ["an unlisted RPC", "POST", "/rest/v1/rpc/is_staff"],
    ["a function", "POST", "/functions/v1/leonardo"],
    ["storage", "POST", "/storage/v1/object/client-images/a.png"],
    ["an unlisted auth call", "PUT", "/auth/v1/user"],
  ] as const) {
    test(`refuses and records ${what} on the project`, async ({ page, backend, project }) => {
      await page.goto("/login");
      const answered = await page.evaluate(
        ([url, verb]) =>
          fetch(url, { method: verb }).then(
            () => true,
            () => false,
          ),
        [project + path, method] as const,
      );

      expect(answered).toBe(false);
      expect(backend.unexpected).toEqual([`${method} ${path}`]);
      backend.unexpected.length = 0;
    });
  }

  test("refuses and records a socket", async ({ page, backend, project }) => {
    await page.goto("/login");
    const address = `${project.replace("https", "wss")}/realtime/v1/websocket`;
    await page.evaluate(
      (url) =>
        new Promise((resolve) => {
          new WebSocket(url).onclose = () => resolve(null);
        }),
      address,
    );

    expect(backend.unexpected).toEqual([`WEBSOCKET ${address}`]);
    backend.unexpected.length = 0;
  });

  test("answers a write only when the test allows it", async ({ page, backend, project }) => {
    backend.allow("POST /functions/v1/allowed", (route) => route.fulfill({ json: { ok: true } }));
    await page.goto("/login");

    const answer = await page.evaluate(
      (url) => fetch(url, { method: "POST", body: "{}" }).then((r) => r.json() as unknown),
      `${project}/functions/v1/allowed`,
    );
    expect(answer).toEqual({ ok: true });
  });

  test("covers a page the app opens itself", async ({ page, backend }) => {
    await page.goto("/login");
    const opened = page.waitForEvent("popup");
    await page.evaluate(() => void window.open("/login"));
    const popup = await opened;
    await popup.waitForLoadState();
    await popup.evaluate((url) => fetch(url).catch(() => null), ELSEWHERE);

    expect(backend.unexpected).toEqual([`GET ${ELSEWHERE}`]);
    backend.unexpected.length = 0;
  });

  test("is the only way to a browser or the network", ({ browser, page, request }) => {
    const refusal = "only they have the fake backend";
    expect(() => browser.newPage()).toThrow(refusal);
    expect(() => browser.newContext()).toThrow(refusal);
    expect(() => request.get("/")).toThrow(refusal);
    expect(() => page.request.fetch("/")).toThrow(refusal);
    expect(specsWithoutTheFake()).toEqual([]);
  });

  // Passes only because the check after every test fails it.
  test("fails a test that leaves an unexpected request", async ({ page }) => {
    test.fail();
    await page.goto("/login");
    await page.evaluate((url) => fetch(url).catch(() => null), ELSEWHERE);
  });
});
