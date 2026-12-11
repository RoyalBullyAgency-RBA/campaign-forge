// How the router keeps a page's place: what its scroll restoration is told at each render.
import type { ParsedLocation } from "@tanstack/router-core";

/**
 * The router's scrollRestoration option, asked at each render whether to put the page back where
 * it was kept. A render of the history entry already shown is the page read again, as
 * router.invalidate() does after every save: the person hasn't gone anywhere, so the page stays
 * where they have it. Going to another page, Back and Forward, and the first page a reload shows
 * each restore as usual.
 */
export function keepsPlace(): (opts: { location: ParsedLocation }) => boolean {
  let shown: string | undefined;
  return ({ location }) => {
    const key = location.state.__TSR_key;
    const again = shown !== undefined && key === shown;
    shown = key;
    return !again;
  };
}
