// The router's settings, apart from its routes and context: src/router.tsx makes the app's router
// from them, and their test makes one of its own.
import { keepsPlace } from "./scroll-place";

/** A new router's settings. Each router gets its own, as keepsPlace() remembers what it showed. */
export function routerOptions() {
  return {
    scrollRestoration: keepsPlace(),
    // Lets Query own freshness; set caching defaults on the QueryClient, not the router.
    defaultPreloadStaleTime: 0,
  };
}
