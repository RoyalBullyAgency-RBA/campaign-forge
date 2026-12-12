// A page's read again after a change, held until the journey lets it go: what the page says and
// shows while it waits, and once it has the answer.
import type { Page } from "@playwright/test";

/** One read being held. */
export type Hold = {
  /** Settles once the read has been answered by the server and is being held. */
  held: Promise<void>;
  /** Lets the held read through to the page. */
  release: () => void;
};

type Waiting = { marker: string; arrived: () => void; released: Promise<void> };

/**
 * Holds one of the page's reads (a GET to a server function) until released, picked by what the
 * server answered, as a read of a page's own data holds text that who's-signed-in doesn't. Other
 * reads go through as they are. The answer is fetched before it's held, so once `held` settles the
 * server has answered and only the page is kept waiting, as on a slow connection.
 */
export async function heldReads(page: Page): Promise<(marker: string) => Hold> {
  let waiting: Waiting | undefined;
  await page.route(/\/_serverFn\//, async (route) => {
    if (waiting === undefined || route.request().method() !== "GET") {
      await route.continue();
      return;
    }
    const response = await route.fetch();
    const body = await response.text();
    const mine = waiting;
    if (mine?.marker !== undefined && body.includes(mine.marker)) {
      waiting = undefined;
      mine.arrived();
      await mine.released;
    }
    await route.fulfill({ response, body });
  });
  return (marker) => {
    let arrived!: () => void;
    const held = new Promise<void>((done) => (arrived = done));
    let release!: () => void;
    const released = new Promise<void>((done) => (release = done));
    waiting = { marker, arrived, released };
    return { held, release };
  };
}
