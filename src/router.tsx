import { QueryClient } from "@tanstack/react-query";
import { createRouter } from "@tanstack/react-router";

import { keepsPlace } from "./lib/scroll-place";
import { routeTree } from "./routeTree.gen";

export const getRouter = () => {
  // One client per request: a module-level QueryClient leaks cached data between SSR requests.
  const queryClient = new QueryClient();

  const router = createRouter({
    routeTree,
    context: { queryClient },
    // Each router keeps its own record of the entry it last showed (src/lib/scroll-place.ts).
    scrollRestoration: keepsPlace(),
    // Lets Query own freshness; set caching defaults on the QueryClient, not the router.
    defaultPreloadStaleTime: 0,
    // A page read again waits for its loaders, so `await router.invalidate()` ends once the page
    // shows what was saved. The router's default reads a loader again in the background and ends
    // the await before its answer: a save then said so, copied its link or closed its editor while
    // the page still showed what was there before, for as long as the read took.
    defaultStaleReloadMode: "blocking",
  });

  return router;
};
