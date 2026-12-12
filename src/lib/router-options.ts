// The router's settings, apart from its routes and context: src/router.tsx makes the app's router
// from them, and their test makes one of its own.
import { keepsPlace } from "./scroll-place";

/** A new router's settings. Each router gets its own, as keepsPlace() remembers what it showed. */
export function routerOptions() {
  return {
    scrollRestoration: keepsPlace(),
    // Lets Query own freshness; set caching defaults on the QueryClient, not the router.
    defaultPreloadStaleTime: 0,
    // A page read again, as router.invalidate() does after every change, is waited for: the router
    // would otherwise read in the background a page that has data, and be done before the read is,
    // so what a save says next, "Jordan is now an Owner", showed beside the old role.
    defaultStaleReloadMode: "blocking" as const,
  };
}
