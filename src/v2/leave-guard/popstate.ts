// The browser calls window's popstate listeners in the order they were added, so to come before the
// router's this one is added as the app loads, before BrowserRouter mounts. Don't load it lazily.
let handler: ((event: PopStateEvent) => void) | null = null;

window.addEventListener("popstate", (event) => handler?.(event), true);

/** Sees back and forward before the router does. Returns how to stop. */
export function beforeRouterPopState(next: (event: PopStateEvent) => void) {
  handler = next;
  return () => {
    if (handler === next) handler = null;
  };
}
