import { QueryClient } from "@tanstack/react-query";
import { createRouter } from "@tanstack/react-router";
import { routeTree } from "./routeTree.gen";

export const getRouter = () => {
  // One client per request: a module-level QueryClient leaks cached data between SSR requests.
  const queryClient = new QueryClient();

  // The history entry the page last showed. A render of the same entry again is the page read
  // again, as router.invalidate() does after every save: the person hasn't gone anywhere, so the
  // page stays where they have it. The router would otherwise put it back where it was when the
  // read began, or at the top, taking away a scroll made while the read was on its way. Going to
  // another page, Back and Forward, and the first page a reload shows each restore as usual.
  let shown: string | undefined;

  const router = createRouter({
    routeTree,
    context: { queryClient },
    scrollRestoration: ({ location }) => shown === undefined || location.state.__TSR_key !== shown,
    // Lets Query own freshness; set caching defaults on the QueryClient, not the router.
    defaultPreloadStaleTime: 0,
    // A page read again waits for its loaders, so `await router.invalidate()` ends once the page
    // shows what was saved. The router's default reads a loader again in the background and ends
    // the await before its answer: every save then said "saved" and closed its card while the
    // page still showed what was there before, for as long as the read took.
    defaultStaleReloadMode: "blocking",
  });
  // After the router's own handler, which asks scrollRestoration above first.
  router.subscribe("onRendered", (event) => {
    shown = event.toLocation.state.__TSR_key;
  });

  return router;
};
