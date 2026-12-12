import { describe, expect, it } from "vitest";

import {
  HOOK,
  hookMoved,
  hookPlaced,
  hookResized,
  hookSized,
  letteringBox,
  letteringOf,
  letteringOutOfDate,
  letteringPrompt,
  NO_HOOK,
  WHOLE,
} from "./hook-layer";

/** An image as RGBA pixels, see-through but for the solid pixels named, as [x, y]. */
function image(width: number, height: number, solid: [number, number][], alpha = 255) {
  const pixels = new Uint8ClampedArray(width * height * 4);
  for (const [x, y] of solid) pixels.set([250, 204, 21, alpha], (y * width + x) * 4);
  return pixels;
}

describe("the hook's lettering", () => {
  it("is trimmed to everything that isn't see-through", () => {
    const pixels = image(10, 20, [
      [2, 5],
      [7, 5],
      [4, 9],
    ]);
    expect(letteringBox(pixels, 10, 20)).toEqual({ x: 0.2, y: 0.25, width: 0.6, height: 0.25 });
  });

  it("keeps the whole image when nothing in it shows, or all of it does", () => {
    expect(letteringBox(image(4, 4, []), 4, 4)).toEqual(WHOLE);
    expect(letteringBox(image(4, 4, [[1, 1]], 3), 4, 4)).toEqual(WHOLE);
    const solid = image(
      2,
      2,
      [
        [0, 0],
        [1, 0],
        [0, 1],
        [1, 1],
      ],
      255,
    );
    expect(letteringBox(solid, 2, 2)).toEqual(WHOLE);
  });

  it("is the generated one or the uploaded one, as its source says", () => {
    const hook = { ...NO_HOOK, generated: "reel/look-1", uploaded: "reel/free-roof-check" };
    expect(letteringOf(hook)).toBe("reel/look-1");
    expect(letteringOf({ ...hook, source: "upload" })).toBe("reel/free-roof-check");
    expect(letteringOf(NO_HOOK)).toBeNull();
  });

  it("is out of date only once the hook's words differ from the ones painted in it", () => {
    expect(letteringOutOfDate("What a roof cricket does?", "What a roof cricket does? ")).toBe(
      false,
    );
    expect(letteringOutOfDate("What a roof cricket does?", "Does your roof have a cricket?")).toBe(
      true,
    );
  });

  it("is asked for with the words exactly, and the look described or a bold one", () => {
    expect(letteringPrompt(" Free roof check ", " Big bold white letters ")).toBe(
      'A title graphic for the first seconds of a vertical social video. The words, exactly, spelled exactly: "Free roof check". Style: Big bold white letters. Only the lettering and its own shapes, on a fully transparent background: no photo, no people, no scene. The attached picture is only so the colors fit it; don\'t draw it. Keep the lettering inside the middle 80% of the width.',
    );
    expect(letteringPrompt("Free roof check", "  ")).toContain(
      '"Free roof check". Bold, easy to read on a phone. Only',
    );
  });
});

describe("where the hook sits", () => {
  it("starts across the middle, a quarter of the way down, 70% wide", () => {
    expect([NO_HOOK.x, NO_HOOK.y, NO_HOOK.size]).toEqual([50, 26, 70]);
    expect(hookPlaced(NO_HOOK)).toBe(false);
  });

  it("moves with a drag, and never leaves the frame", () => {
    expect(hookMoved(NO_HOOK, 0, 0.25)).toMatchObject({ x: 50, y: 51 });
    expect(hookMoved(NO_HOOK, -2, 2)).toMatchObject({ x: 5, y: 97 });
    expect(hookPlaced(hookMoved(NO_HOOK, 0, 0.25))).toBe(true);
  });

  it("grows from its middle when its corner is dragged, inside its range", () => {
    expect(hookResized(NO_HOOK, 0.08).size).toBe(86);
    expect(hookResized(NO_HOOK, 1).size).toBe(100);
    expect(hookResized(NO_HOOK, -1).size).toBe(25);
    expect(hookSized(NO_HOOK, 64.6).size).toBe(65);
  });

  it("is sent only inside the frame and its sizes", () => {
    expect(HOOK.safeParse(NO_HOOK).success).toBe(true);
    expect(HOOK.safeParse({ ...NO_HOOK, size: 20 }).success).toBe(false);
    expect(HOOK.safeParse({ ...NO_HOOK, x: 101 }).success).toBe(false);
    expect(HOOK.safeParse({ ...NO_HOOK, source: "draw" }).success).toBe(false);
  });
});
