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
  /** The router's next render, once it has done what it does to the scroll for it. */
  const rendered = () =>
    new Promise<void>((done) => {
      const off = router.subscribe("onRendered", () => {
        off();
        done();
      });
    });
  /** Lets the Profile's read that's waiting finish, after `during`. */
  const finishRead = async (during: () => void = () => {}) => {
    await vi.waitFor(() => expect(reads.length).toBeGreaterThan(0));
    during();
    await act(() => Promise.resolve(reads.shift()?.()));
  };
  const first = rendered();
  const shown = render(<RouterProvider router={router} />);
  await finishRead();
  await first;

  const scroll = (to: number, heard = true) => {
    y = to;
    if (heard) document.dispatchEvent(new Event("scroll"));
  };
  return {
    scroll,
    at: () => y,
    /** The Profile read again, as a save does, while `during` happens. */
    readAgain: async (during: () => void = () => {}) => {
      const shownAgain = rendered();
      const reading = act(() => router.invalidate());
      await finishRead(during);
      await reading;
      await shownAgain;
    },
    /** Goes to the Dashboard, right after `during`. */
    leave: async (during: () => void = () => {}) => {
      const there = rendered();
      during();
      await act(() => router.navigate({ to: "/dashboard" }));
      await there;
      await screen.findByRole("heading", { name: "Dashboard" });
    },
    back: async () => {
      const there = rendered();
      act(() => router.history.back());
      await finishRead();
      await there;
      await screen.findByRole("heading", { name: "Profile" });
    },
    forward: async () => {
      const there = rendered();
      act(() => router.history.forward());
      await there;
      await screen.findByRole("heading", { name: "Dashboard" });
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

  it("restores a page's place on Forward as usual", async () => {
    const page = await aWindow();
    await page.leave();
    page.scroll(240);
    await page.back();
    expect(page.at()).toBe(0);
    await page.forward();
    expect(page.at()).toBe(240);
    page.done();
  });

  it("opens a page never shown before at the top, wherever the last one was left", async () => {
    const page = await aWindow();
    page.scroll(500);
    await page.readAgain(() => page.scroll(100));
    await page.leave();
    expect(page.at()).toBe(0);
    page.done();
  });

  it("tells the server, which asks whether to send the first page's restoring script, to send it", () => {
    const router = createRouter({
      routeTree: createRootRoute(),
      history: createMemoryHistory({ initialEntries: ["/profile"] }),
    });
    // The server has no page.
    vi.stubGlobal("document", undefined);
    const asked = () => {
      try {
        return keepsPlace()({ location: router.latestLocation });
      } finally {
        vi.unstubAllGlobals();
      }
    };
    expect(asked).not.toThrow();
    vi.stubGlobal("document", undefined);
    expect(asked()).toBe(true);
  });
});
