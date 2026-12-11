// A real router, with the app's keepsPlace() and TanStack's own scroll restoration as installed,
// rendered by React, on two pages: a Profile whose reads the test lets finish, and a Dashboard. The
// window's position is set as a person's scroll or the page's own sets it, and the page hears of
// it at once or, as a browser tells it, at the next frame.
import {
  createMemoryHistory,
  createRootRoute,
  createRoute,
  createRouter,
  Outlet,
  RouterProvider,
} from "@tanstack/react-router";
import { storageKey } from "@tanstack/router-core";
import { act, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import { keepsPlace } from "./scroll-place";

/** A window of the test's own: where it is scrolled, and the router on it. */
async function aWindow() {
  let y = 0;
  Object.defineProperty(globalThis, "scrollY", { configurable: true, get: () => y });
  Object.defineProperty(globalThis, "scrollX", { configurable: true, get: () => 0 });
  vi.stubGlobal("scrollTo", (to: { top: number } | number, top?: number) => {
    y = typeof to === "number" ? (top ?? 0) : to.top;
  });

  // Each read of the Profile waits for the test to let it finish, and reads something new, as a
  // save's read does.
  const reads: (() => void)[] = [];
  let read = 0;
  const root = createRootRoute({ component: Outlet });
  const profile = createRoute({
    getParentRoute: () => root,
    path: "/profile",
    // As the app's client route reads the client before its pages show, the page waits for it.
    beforeLoad: () =>
      new Promise<{ read: number }>((done) => {
        read += 1;
        const now = read;
        reads.push(() => done({ read: now }));
      }),
    component: () => <h1>Profile</h1>,
  });
  const dashboard = createRoute({
    getParentRoute: () => root,
    path: "/dashboard",
    component: () => <h1>Dashboard</h1>,
  });
  const router = createRouter({
    routeTree: root.addChildren([profile, dashboard]),
    history: createMemoryHistory({ initialEntries: ["/profile"] }),
    scrollRestoration: keepsPlace(),
  });
  const shown = render(<RouterProvider router={router} />);
  await vi.waitFor(() => expect(reads).toHaveLength(1));
  await act(() => Promise.resolve(reads.shift()?.()));
  await screen.findByRole("heading", { name: "Profile" });

  const scroll = (to: number, heard = true) => {
    y = to;
    if (heard) document.dispatchEvent(new Event("scroll"));
  };
  /** Waits for the router to have shown this page, letting its reads finish, then `during`. */
  const settle = async (heading: string, during: () => void = () => {}) => {
    if (heading === "Profile") {
      await vi.waitFor(() => expect(reads.length).toBeGreaterThan(0));
      during();
      await act(() => Promise.resolve(reads.shift()?.()));
    }
    await screen.findByRole("heading", { name: heading });
    await act(() => Promise.resolve());
  };
  return {
    scroll,
    at: () => y,
    /** The Profile read again, as a save does, while `during` happens. */
    readAgain: async (during: () => void = () => {}) => {
      const reading = act(() => router.invalidate());
      await settle("Profile", during);
      await reading;
    },
    /** Goes to the Dashboard, right after what happens just before. */
    leave: async (during: () => void = () => {}) => {
      during();
      await act(() => router.navigate({ to: "/dashboard" }));
      await settle("Dashboard");
    },
    back: async () => {
      act(() => router.history.back());
      await settle("Profile");
    },
    /** What the router keeps for the Profile in the tab's storage when it's reloaded or left. */
    keptAtReload: () => {
      window.dispatchEvent(new Event("pagehide"));
      const kept: unknown = JSON.parse(sessionStorage.getItem(storageKey) ?? "{}");
      const key = router.state.location.state.__TSR_key ?? "";
      const entry: unknown = Reflect.get(Object(kept), key);
      const y: unknown = Reflect.get(Object(Reflect.get(Object(entry), "window")), "scrollY");
      shown.unmount();
      return y;
    },
    done: () => shown.unmount(),
  };
}

describe("keepsPlace", () => {
  it("leaves the page where the person scrolled it while it was read again", async () => {
    const page = await aWindow();
    page.scroll(500);
    await page.readAgain(() => page.scroll(100));
    expect(page.at()).toBe(100);
    page.done();
  });

  it("brings the person back by Back to where they left a page they scrolled while it was read again", async () => {
    const page = await aWindow();
    page.scroll(500);
    await page.readAgain(() => page.scroll(100));
    await page.leave();
    expect(page.at()).toBe(0);
    await page.back();
    expect(page.at()).toBe(100);
    page.done();
  });

  it("brings the person back by Back to where the page had moved them just before they left", async () => {
    const page = await aWindow();
    // A focus, or the page's own scroll, which the browser reports at the next frame: after the
    // navigation that follows at once has begun.
    await page.leave(() => page.scroll(568, false));
    page.scroll(page.at());
    await page.back();
    expect(page.at()).toBe(568);
    page.done();
  });

  it("keeps for a reload where the person scrolled a page while it was read again", async () => {
    const page = await aWindow();
    page.scroll(500);
    await page.readAgain(() => page.scroll(100));
    expect(page.keptAtReload()).toBe(100);
  });

  it("keeps for a reload where the page had moved just before it, still unreported", async () => {
    const page = await aWindow();
    page.scroll(568, false);
    expect(page.keptAtReload()).toBe(568);
  });

  it("restores a page's place on Back as usual when nothing read it again", async () => {
    const page = await aWindow();
    page.scroll(300);
    await page.leave();
    expect(page.at()).toBe(0);
    await page.back();
    expect(page.at()).toBe(300);
    page.done();
  });
});
