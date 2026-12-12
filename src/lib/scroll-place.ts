// How the router keeps a page's place: what its scroll restoration is told at each render.
import type { ParsedLocation } from "@tanstack/react-router";

/**
 * The router's scrollRestoration option, asked at each render whether to put the page back where
 * it was kept.
 *
 * A render of the history entry already shown is the page read again, as router.invalidate() does
 * after every save: the person hasn't gone anywhere, so the page stays where they have it. Going
 * to another page, Back and Forward, and the first page a reload shows each restore as usual.
 *
 * And the window is always a place the router keeps. The router saves a position, when a page is
 * left or reloaded, only for what it has heard scroll since its last render, and it forgets that
 * list at every render, just before it asks here. A browser tells the page of a scroll only at its
 * next frame, so a page moved by a focus or its own scroll and left at once was saved nowhere and
 * came back at the top, and a scroll made while the page was read again was dropped, so Back and a
 * reload brought back where the read began. Telling it here, at every render, that the window
 * scrolled puts the window on its list, so it saves wherever the window is at the moment it saves.
 */
export function keepsPlace(): (opts: { location: ParsedLocation }) => boolean {
  let shown: string | undefined;
  return ({ location }) => {
    // The server asks too, whether to send the first page a script that restores its place, and
    // has no page to tell.
    if (typeof document !== "undefined") document.dispatchEvent(new Event("scroll"));
    const key = location.state.__TSR_key;
    const again = shown !== undefined && key === shown;
    shown = key;
    return !again;
  };
}
