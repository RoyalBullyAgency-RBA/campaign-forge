// A real router made with the app's settings, rendered by React, on a page whose data the test
// hands it: what the page holds once router.invalidate() is done, as a save's "read again" does
// before it says what it saved.
import {
  createMemoryHistory,
  createRootRoute,
  createRoute,
  createRouter,
  Outlet,
  RouterProvider,
} from "@tanstack/react-router";
import { act, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import { routerOptions } from "./router-options";

describe("routerOptions", () => {
  it("has the page's data read again by the time router.invalidate() is done", async () => {
    // Each read of the Team page waits for the test to hand it the role it reads.
    const reads: ((role: string) => void)[] = [];
    const root = createRootRoute({ component: Outlet });
    const team = createRoute({
      getParentRoute: () => root,
      path: "/settings/team",
      loader: () => new Promise<string>((done) => reads.push(done)),
      component: () => <h1>Team</h1>,
    });
    const router = createRouter({
      routeTree: root.addChildren([team]),
      history: createMemoryHistory({ initialEntries: ["/settings/team"] }),
      ...routerOptions(),
    });
    const shown = render(<RouterProvider router={router} />);
    await vi.waitFor(() => expect(reads).toHaveLength(1));
    await act(() => Promise.resolve(reads.shift()?.("Member")));
    await screen.findByRole("heading", { name: "Team" });

    // Jordan is made an Owner, and the page is read again.
    const reading = router.invalidate();
    const heldWhenDone = reading.then(() => router.state.matches.at(-1)?.loaderData);
    await vi.waitFor(() => expect(reads).toHaveLength(1));
    await act(() => Promise.resolve(reads.shift()?.("Owner")));
    expect(await heldWhenDone).toBe("Owner");
    shown.unmount();
  });
});
