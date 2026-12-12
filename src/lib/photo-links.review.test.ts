import { describe, expect, it } from "vitest";

import { PhotoLinks, type SentPhoto } from "./photo-links";

const STEFAN = { user: "stefan", client: "riverside" };
const MORNING = new Date("2026-03-02T09:00:00Z");
const hoursLater = (hours: number) => new Date(MORNING.getTime() + hours * 60 * 60 * 1000);

const rivet = (...photos: SentPhoto[]) => ({ id: "rivet", name: "Rivet the beaver", photos });
const photo = (file: string, url: string | null): SentPhoto => ({ file, name: `${file}.png`, url });

describe("renewing a Profile's photo links after a photo is removed", () => {
  it("moves the next renewal on once the page has read every photo it shows again", () => {
    const links = new PhotoLinks();
    links.linked(STEFAN, [rivet(photo("front", "front-1"), photo("waving", "waving-1"))], MORNING);
    // The owner removes the front photo; the page shows only the waving one from now on.
    const renewal = links.renewAt(STEFAN) ?? MORNING;
    expect(renewal).toEqual(hoursLater(23));

    // The Profile reads itself again at the renewal, as useRenewedLinks asks: the read holds back
    // the expiring links and the server signs every photo the Profile still shows.
    expect(links.held(STEFAN, renewal)).toEqual([]);
    links.linked(STEFAN, [rivet(photo("waving", "waving-2"))], renewal);

    // Every photo the page shows now has a fresh link, so the next renewal is a day off, not now:
    // otherwise the page reads itself again at once, and again after that, without end.
    const next = links.renewAt(STEFAN);
    expect(next === null || next.getTime() > renewal.getTime()).toBe(true);
  });
});
