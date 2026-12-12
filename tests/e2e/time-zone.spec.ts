// A teammate whose browser isn't in UTC: the page the server first writes says its days in UTC,
// as the server doesn't know the browser's zone yet, and the browser then says them in its own.
// Every other journey runs in UTC (playwright.config.ts), so this one is where the switch shows.
import { newClient } from "../clients";
import { newPerson } from "../people";
import { newTeammate } from "../team";
import { ERIC } from "../voices";
import { photos } from "./files";
import { expect, test } from "./fixtures";
import { pageHeading, section, signIn } from "./steps";

test.use({ timezoneId: "Asia/Singapore" });

test("A teammate in Singapore sees a client's day in their own zone, and the Profile stays where they scrolled it", async ({
  page,
  context,
  shot,
}) => {
  const owner = await newTeammate("Stefan", "owner");
  // 8 PM on Jan 15 in UTC is 4 AM on Jan 16 in Singapore.
  const id = await newClient(owner, "Lakeview Plumbing", { addedAt: "2026-01-15T20:00:00Z" });
  await newPerson(id, {
    name: "Dale Whitaker",
    title: "Owner",
    voice: ERIC,
    photos: photos("dale-front.png", "dale-on-roof.png", "dale-profile.png"),
  });
  // Any read the page makes once the browser has said its zone waits here until the person has
  // scrolled, which is the order a slow connection gives it: read again while they read on.
  const afterZone: string[] = [];
  let scrolled!: () => void;
  const hasScrolled = new Promise<void>((resolve) => (scrolled = resolve));
  await page.route(/\/_serverFn\//, async (route) => {
    if ((await route.request().headerValue("cookie"))?.includes("cc-time-zone=")) {
      afterZone.push(route.request().url());
      await hasScrolled;
    }
    await route.continue();
  });

  await page.goto(`/clients/${id}/profile`);
  await signIn(page, owner);
  await expect(pageHeading(page)).toHaveText(/^Lakeview Plumbing/);
  const objects = section(page, "Reference objects").getByRole("heading", {
    name: "Reference objects",
  });
  await objects.scrollIntoViewIfNeeded();
  scrolled();

  await expect(page.getByText(/^Added Jan 16, 2026/)).toBeVisible();
  // The page is where the person left it, and knowing the zone didn't read the page again.
  await expect(objects).toBeInViewport();
  expect(afterZone).toEqual([]);
  // The server is told, so the next page it writes is in the browser's zone from the start.
  expect((await context.cookies()).find((cookie) => cookie.name === "cc-time-zone")?.value).toBe(
    "Asia%2FSingapore",
  );
  await shot("profile-scrolled-in-singapore");
});
