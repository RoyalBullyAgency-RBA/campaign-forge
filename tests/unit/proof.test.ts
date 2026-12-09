// The proof rules: every journey passes with a screenshot, and every screen is in one.
import { describe, expect, it } from "vitest";

import { onScreen, problems, screensOf, type Proof } from "../proof/proof.ts";

const component = "export const Route = createFileRoute('/x')({ component: Page });";
const routes = (...files: string[]) => files.map((file) => ({ file, text: component }));

const journey = (status: string, ...screens: string[]): Proof["journeys"][number] => ({
  title: `A journey over ${screens.join(", ") || "nothing"}`,
  file: "tests/e2e/a.spec.ts",
  status,
  shots: screens.map((screen, at) => ({ name: `step ${at}`, file: `runs/${at}.png`, screen })),
});

describe("screensOf", () => {
  it("finds a page for each route file that renders one", () => {
    const found = screensOf(
      routes(
        "__root.tsx",
        "index.tsx",
        "sign-in.tsx",
        "_app.tsx",
        "_app/dashboard.tsx",
        "clients.$clientId.index.tsx",
        "settings/index.tsx",
        "settings/team.tsx",
        "(marketing)/pricing.tsx",
        "posts_.$postId.edit.tsx",
        "-components/card.tsx",
      ),
    ).map((screen) => screen.path);
    expect(found).toEqual([
      "/",
      "/sign-in",
      "/dashboard",
      "/clients/$clientId",
      "/settings",
      "/settings/team",
      "/pricing",
      "/posts/$postId/edit",
    ]);
  });

  it("skips a route file with no component, which only redirects or loads", () => {
    expect(
      screensOf([{ file: "old.tsx", text: "beforeLoad: () => redirect({ to: '/' })" }]),
    ).toEqual([]);
  });

  it("counts a folder's route.tsx as a page only when nothing is beside it", () => {
    expect(screensOf(routes("about/route.tsx")).map((screen) => screen.path)).toEqual(["/about"]);
    expect(
      screensOf(routes("team/route.tsx", "team/index.tsx")).map((screen) => screen.path),
    ).toEqual(["/team"]);
  });
});

describe("onScreen", () => {
  it("matches a page's path to its screen", () => {
    expect(onScreen("/", "/")).toBe(true);
    expect(onScreen("/clients/$clientId", "/clients/42")).toBe(true);
    expect(onScreen("/clients/$clientId", "/clients")).toBe(false);
    expect(onScreen("/clients/$clientId", "/clients/42/profile")).toBe(false);
    expect(onScreen("/files/$", "/files/a/b")).toBe(true);
    expect(onScreen("/posts/{-$tag}", "/posts")).toBe(true);
    expect(onScreen("/posts/{-$tag}", "/posts/news")).toBe(true);
  });
});

describe("problems", () => {
  const screens = [{ path: "/", file: "src/routes/index.tsx" }];

  it("is content with a passed journey that shows every screen", () => {
    expect(problems({ journeys: [journey("passed", "/")] }, screens)).toEqual([]);
  });

  it("fails a journey that passed without a screenshot", () => {
    expect(problems({ journeys: [journey("passed", "/"), journey("passed")] }, screens)).toEqual([
      expect.stringContaining("A journey passed without a screenshot"),
    ]);
  });

  it("fails a journey that was skipped", () => {
    expect(problems({ journeys: [journey("passed", "/"), journey("skipped")] }, screens)).toEqual([
      expect.stringContaining("ended as skipped"),
    ]);
  });

  it("fails a screen no passed journey shows", () => {
    expect(problems({ journeys: [journey("failed", "/")] }, screens)).toEqual([
      expect.stringContaining("ended as failed"),
      expect.stringContaining("No journey shows the screen /"),
    ]);
  });

  it("fails a run with no journeys", () => {
    expect(problems({ journeys: [] }, [])).toEqual(["No journey ran, so nothing is shown."]);
  });
});
