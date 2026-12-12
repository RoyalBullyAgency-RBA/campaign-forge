// A page read again after a change, as every save does with `await router.invalidate()`, shows
// what that read answered once the await ends: the app's router waits for each page's loader.
import {
  createMemoryHistory,
  createRootRoute,
  createRoute,
  createRouter,
} from "@tanstack/react-router";
import { describe, expect, it } from "vitest";

import { getRouter } from "./router";

/** A read whose answer the test gives when it chooses, and that says when it's asked. */
function pending() {
  let answer: (name: string) => void = () => undefined;
  let ask: () => void = () => undefined;
  const asked = new Promise<void>((done) => {
    ask = done;
  });
  const answered = new Promise<string>((done) => {
    answer = done;
  });
  return { asked, answer: (name: string) => answer(name), read: () => (ask(), answered) };
}

/**
 * Settles once the event loop has run everything that was waiting before it: every promise the
 * router chained without the test's answer has run by then. A message, not a timer.
 */
const everythingElse = () =>
  new Promise<void>((done) => {
    const channel = new MessageChannel();
    channel.port1.onmessage = () => {
      channel.port1.close();
      done();
    };
    channel.port2.postMessage(null);
  });

describe("the app's router", () => {
  it("ends a read again only once the page's loader has its answer", async () => {
    const reads = [pending(), pending()];
    let asked = 0;
    const root = createRootRoute();
    const profile = createRoute({
      getParentRoute: () => root,
      path: "/",
      loader: () => reads[asked++]?.read() ?? "",
    });
    // The app's own settings for when a page's loaders are read, over a page of the test's.
    const { defaultStaleReloadMode, defaultStaleTime, defaultPreloadStaleTime } =
      getRouter().options;
    const router = createRouter({
      ...(defaultStaleReloadMode !== undefined && { defaultStaleReloadMode }),
      ...(defaultStaleTime !== undefined && { defaultStaleTime }),
      ...(defaultPreloadStaleTime !== undefined && { defaultPreloadStaleTime }),
      routeTree: root.addChildren([profile]),
      history: createMemoryHistory({ initialEntries: ["/"] }),
    });
    const first = router.load();
    reads[0]?.answer("Roof cricket");
    await first;
    expect(router.state.matches.at(-1)?.loaderData).toBe("Roof cricket");

    // Saved: the page reads itself again. Until the read is answered, the router isn't done.
    let done = false;
    const again = router.invalidate().then(() => {
      done = true;
    });
    await reads[1]?.asked;
    await everythingElse();
    expect(done).toBe(false);
    expect(router.state.matches.at(-1)?.loaderData).toBe("Roof cricket");

    reads[1]?.answer("Chimney cricket");
    await again;
    expect(router.state.matches.at(-1)?.loaderData).toBe("Chimney cricket");
  });
});
