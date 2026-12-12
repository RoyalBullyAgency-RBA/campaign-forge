// The links to a Profile's private photos that this browser tab already holds. Storage signs a link
// to a photo for the teammate reading it, and a new link each time, so a page that took a fresh
// link for every photo on every read downloaded every photo again after each save. Instead the
// page tells the server which photos it holds a good link for, the server signs only the others,
// and the page keeps the links it has. The links live in the tab's router (src/router.tsx), one
// per teammate, client and file: never on the server, and never shared with another account.

import { z } from "zod";

/** How long a link to a photo keeps working once Storage signs it. */
export const PHOTO_LINK_SECONDS = 24 * 60 * 60;

/**
 * How long before a link stops working the page asks for a new one: time enough for a photo shown
 * from it to be fetched again, as when an editor opens, without it running out on the way.
 */
const SPARE_SECONDS = 60 * 60;

/** A photo as a row holds it: where its file is kept, and the name it was picked with. */
export type PhotoRow = { file: string; name: string };

/** A photo with a link to it. */
export type LinkedPhoto = PhotoRow & { url: string };

/** A photo as a read sends it: with a new link, or none where the page said it holds one. */
export type SentPhoto = PhotoRow & { url: string | null };

/** Something that has photos, as a read sends it rather than as the page shows it. */
export type Sent<T extends { photos: LinkedPhoto[] }> = Omit<T, "photos"> & {
  photos: SentPhoto[];
};

/** Something with photos, each with its link, as the page shows it. */
export type Linked<T extends { photos: SentPhoto[] }> = Omit<T, "photos"> & {
  photos: LinkedPhoto[];
};

/**
 * A read of a client's people or objects: the client, and the photos' files the page holds a good
 * link for, which the read sends no new link for.
 */
export const PHOTO_READ = z.object({ client: z.string(), held: z.array(z.string()) });

/** Whose photos, of which client: a link is kept and reused only for the same two. */
export type PhotoScope = { user: string; client: string };

type Held = { url: string; expires: number };

/** The links one tab holds. Every time it's given is the time it's asked at, as now() says it. */
export class PhotoLinks {
  readonly #held = new Map<string, Held>();

  /** The photos of this teammate and client that the tab holds a link for that still works. */
  held(scope: PhotoScope, at: Date): string[] {
    const prefix = keyOf(scope, "");
    const good = at.getTime() + SPARE_SECONDS * 1000;
    return [...this.#held]
      .filter(([key, link]) => key.startsWith(prefix) && link.expires > good)
      .map(([key]) => key.slice(prefix.length));
  }

  /**
   * When the page asks for new links again: the first moment a link this teammate's page holds for
   * the client's photos runs into the hour kept spare, or null when it holds none.
   */
  renewAt(scope: PhotoScope): Date | null {
    const prefix = keyOf(scope, "");
    const expiries = [...this.#held]
      .filter(([key]) => key.startsWith(prefix))
      .map(([, link]) => link.expires);
    if (expiries.length === 0) return null;
    return new Date(Math.min(...expiries) - SPARE_SECONDS * 1000);
  }

  /**
   * Each thing with every photo's link: the new ones a read sent, kept from `at`, before the read
   * was asked, and the ones held for the photos it sent none for.
   *
   * A read asked at `at` sends a new link for every photo it shows that `held` didn't name at `at`,
   * so a link it didn't name then is one no read can use again: its photo was removed, or the read
   * brings a new link for it. Those are dropped first, so every link held after a read is good past
   * `at`, and `renewAt` always moves on after the read it asked for.
   */
  linked<T extends { photos: SentPhoto[] }>(scope: PhotoScope, sent: T[], at: Date): Linked<T>[] {
    const good = new Set(this.held(scope, at));
    const prefix = keyOf(scope, "");
    for (const key of [...this.#held.keys()]) {
      if (key.startsWith(prefix) && !good.has(key.slice(prefix.length))) this.#held.delete(key);
    }
    return sent.map((thing) => ({
      ...thing,
      photos: thing.photos.map((photo) => ({ ...photo, url: this.#link(scope, photo, at) })),
    }));
  }

  /**
   * Keeps the links of photos a page shows, as the server put them in the page it rendered, from
   * `at`. A link already held keeps the time it was first held from, so it isn't kept past when
   * Storage stops honoring it.
   */
  keep(scope: PhotoScope, photos: LinkedPhoto[], at: Date): void {
    for (const photo of photos) this.#link(scope, photo, at);
  }

  #link(scope: PhotoScope, photo: SentPhoto, at: Date): string {
    const key = keyOf(scope, photo.file);
    const held = this.#held.get(key);
    if (photo.url === null) {
      if (!held) throw new Error(`No link is held for the photo ${photo.name}.`);
      return held.url;
    }
    if (held?.url !== photo.url) {
      this.#held.set(key, { url: photo.url, expires: at.getTime() + PHOTO_LINK_SECONDS * 1000 });
    }
    return photo.url;
  }
}

const keyOf = (scope: PhotoScope, file: string) => `${scope.user}\n${scope.client}\n${file}`;
