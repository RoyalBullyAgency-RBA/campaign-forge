import { QueryClient } from "@tanstack/react-query";
import { createRouter } from "@tanstack/react-router";

import { PhotoLinks } from "./lib/photo-links";
import { keepsPlace } from "./lib/scroll-place";
import { routeTree } from "./routeTree.gen";

export const getRouter = () => {
  // One client per request: a module-level QueryClient leaks cached data between SSR requests.
  const queryClient = new QueryClient();

  const router = createRouter({
    routeTree,
    // The links to private photos the tab holds, one router's own: a server's router is made for one
    // request and holds none past it (src/lib/photo-links.ts).
    context: { queryClient, photoLinks: new PhotoLinks() },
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
