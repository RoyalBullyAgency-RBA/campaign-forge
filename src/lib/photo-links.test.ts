import { describe, expect, it } from "vitest";

import { PHOTO_LINK_SECONDS, PhotoLinks, type SentPhoto } from "./photo-links";

const STEFAN = { user: "stefan", client: "riverside" };
const MORNING = new Date("2026-03-02T09:00:00Z");
const hoursLater = (hours: number) => new Date(MORNING.getTime() + hours * 60 * 60 * 1000);

/** Rivet the beaver as a read sends him: with these photos. */
const rivet = (...photos: SentPhoto[]) => ({ id: "rivet", name: "Rivet the beaver", photos });
const photo = (file: string, url: string | null): SentPhoto => ({ file, name: `${file}.png`, url });

describe("the photo links a tab holds", () => {
  it("lasts as long as Storage's link does", () => {
    expect(PHOTO_LINK_SECONDS).toBe(24 * 60 * 60);
  });

  it("holds the links a read sent, and fills in the ones it sent none for", () => {
    const links = new PhotoLinks();
    expect(links.held(STEFAN, MORNING)).toEqual([]);
    links.linked(STEFAN, [rivet(photo("front", "front-1"), photo("waving", "waving-1"))], MORNING);
    expect(links.held(STEFAN, hoursLater(1))).toEqual(["front", "waving"]);

    const again = links.linked(
      STEFAN,
      [rivet(photo("waving", null), photo("front", null), photo("hard-hat", "hard-hat-1"))],
      hoursLater(1),
    );
    expect(again).toEqual([
      rivet(
        photo("waving", "waving-1"),
        photo("front", "front-1"),
        photo("hard-hat", "hard-hat-1"),
      ),
    ]);
  });

  it("asks for a new link an hour before one stops working, and holds the new one", () => {
    const links = new PhotoLinks();
    links.linked(STEFAN, [rivet(photo("front", "front-1"))], MORNING);
    expect(links.held(STEFAN, hoursLater(22.9))).toEqual(["front"]);
    expect(links.held(STEFAN, hoursLater(23))).toEqual([]);

    const renewed = links.linked(STEFAN, [rivet(photo("front", "front-2"))], hoursLater(23));
    expect(renewed).toEqual([rivet(photo("front", "front-2"))]);
    expect(links.held(STEFAN, hoursLater(45))).toEqual(["front"]);
  });

  it("says when the page asks for new links again: an hour before the first one stops working", () => {
    const links = new PhotoLinks();
    expect(links.renewAt(STEFAN)).toBeNull();
    links.linked(STEFAN, [rivet(photo("front", "front-1"))], MORNING);
    links.linked(STEFAN, [rivet(photo("front", null), photo("waving", "waving-1"))], hoursLater(5));
    expect(links.renewAt(STEFAN)).toEqual(hoursLater(23));
    expect(links.held(STEFAN, links.renewAt(STEFAN) ?? MORNING)).toEqual(["waving"]);

    links.linked(STEFAN, [rivet(photo("front", "front-2"), photo("waving", null))], hoursLater(23));
    expect(links.renewAt(STEFAN)).toEqual(hoursLater(28));
    expect(links.renewAt({ user: "jordan", client: "riverside" })).toBeNull();
  });

  it("keeps the time a link was first held from when the page shows it again", () => {
    const links = new PhotoLinks();
    links.keep(STEFAN, [{ file: "front", name: "front.png", url: "front-1" }], MORNING);
    links.keep(STEFAN, [{ file: "front", name: "front.png", url: "front-1" }], hoursLater(20));
    expect(links.held(STEFAN, hoursLater(23))).toEqual([]);
  });

  it("reuses a link only for the teammate and the client it was signed for", () => {
    const links = new PhotoLinks();
    links.linked(STEFAN, [rivet(photo("front", "front-1"))], MORNING);
    expect(links.held({ user: "jordan", client: "riverside" }, MORNING)).toEqual([]);
    expect(links.held({ user: "stefan", client: "lakeview" }, MORNING)).toEqual([]);
    expect(() =>
      links.linked({ user: "jordan", client: "riverside" }, [rivet(photo("front", null))], MORNING),
    ).toThrow("No link is held for the photo front.png.");
  });
  it("drops a link to a photo a read no longer shows once the link runs into the spare hour", () => {
    const links = new PhotoLinks();
    const hardHat = { id: "hard-hat", name: "Hard hat", photos: [photo("hat", "hat-1")] };
    links.linked(STEFAN, [rivet(photo("front", "front-1"))], MORNING);
    links.linked(STEFAN, [hardHat], hoursLater(5));

    // The people's read at the renewal doesn't touch the object's link, which is still good.
    links.linked(STEFAN, [rivet()], hoursLater(23));
    expect(links.held(STEFAN, hoursLater(23))).toEqual(["hat"]);
    const objects = links.linked(
      STEFAN,
      [{ ...hardHat, photos: [photo("hat", null)] }],
      hoursLater(23),
    );
    expect(objects).toEqual([hardHat]);
    expect(links.renewAt(STEFAN)).toEqual(hoursLater(28));
  });
});
