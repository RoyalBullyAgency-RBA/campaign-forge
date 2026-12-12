import { describe, expect, it } from "vitest";

import { NO_HOOK } from "./hook-layer";

import {
  coverDrafted,
  coverHistory,
  coverMissing,
  currentStep,
  dragged,
  NO_COVER,
  NO_CROP,
  isFinished,
  NO_WORDS,
  openStep,
  STEP_SEARCH,
  reelTitle,
  viewOf,
  whereItIs,
  wordsDrafted,
  wordsMissing,
  zoomed,
  type Cover,
  type PictureRef,
  type SavedSteps,
} from "./reels";

const NONE: SavedSteps = {
  words: false,
  cover: false,
  video: false,
  overlay: false,
  finish: false,
};

describe("where a reel is", () => {
  it("starts at Words, to do, with every later step not reached", () => {
    expect(currentStep(NONE)).toBe("words");
    expect(whereItIs(NONE)).toBe("Step 1 of 5: Words, to do");
    expect(viewOf(NONE, "words")).toBe("todo");
    expect(viewOf(NONE, "cover")).toBe("locked");
    expect(viewOf(NONE, "finish")).toBe("locked");
  });

  it("moves on to Cover once its words are saved", () => {
    const saved = { ...NONE, words: true };
    expect(viewOf(saved, "words")).toBe("done");
    expect(viewOf(saved, "cover")).toBe("todo");
    expect(viewOf(saved, "video")).toBe("locked");
    expect(whereItIs(saved)).toBe("Step 2 of 5: Cover, to do");
  });

  it("doesn't count a later step saved while one before it isn't", () => {
    const saved = { ...NONE, cover: true };
    expect(viewOf(saved, "cover")).toBe("locked");
    expect(whereItIs(saved)).toBe("Step 1 of 5: Words, to do");
  });

  it("is Finished once every step before Finish is saved", () => {
    const saved = { words: true, cover: true, video: true, overlay: true, finish: false };
    expect(viewOf(saved, "finish")).toBe("done");
    expect(isFinished(saved)).toBe(true);
    expect(currentStep(saved)).toBe("finish");
    expect(whereItIs(saved)).toBe("Finished");
  });
});

describe("a reel's words", () => {
  it("names a reel by its saved title, or Untitled reel", () => {
    expect(reelTitle(null)).toBe("Untitled reel");
    expect(reelTitle({ ...NO_WORDS, title: "  " })).toBe("Untitled reel");
    expect(reelTitle({ ...NO_WORDS, title: " Ice dams " })).toBe("Ice dams");
  });

  it("says which words are still needed", () => {
    expect(wordsMissing(NO_WORDS)).toBe("Needs the title, hook and post caption.");
    expect(wordsMissing({ ...NO_WORDS, title: "Ice dams" })).toBe(
      "Needs the hook and post caption.",
    );
    expect(wordsMissing({ title: "Ice dams", hook: " ", caption: "Free checks" })).toBe(
      "Needs the hook.",
    );
    expect(wordsMissing({ title: "Ice dams", hook: "Icicles", caption: "Free checks" })).toBeNull();
  });

  it("is a draft only while it differs from what was saved", () => {
    const saved = { title: "Ice dams", hook: "Icicles", caption: "Free checks" };
    expect(wordsDrafted(saved, saved)).toBe(false);
    expect(wordsDrafted({ ...saved, hook: "Icicles!" }, saved)).toBe(true);
    expect(wordsDrafted({ ...saved, hook: "Icicles!".slice(0, 7) }, saved)).toBe(false);
  });
});

describe("the step a reel's page opens on", () => {
  const atCover = { ...NONE, words: true };

  it("is where the reel is when no step is asked for", () => {
    expect(openStep(NONE, undefined)).toBe("words");
    expect(openStep(atCover, undefined)).toBe("cover");
  });

  it("is a step already done, or the one it's at, when asked for", () => {
    expect(openStep(atCover, "words")).toBe("words");
    expect(openStep(atCover, "cover")).toBe("cover");
  });

  it("is never a step not reached yet, even asked for by its address", () => {
    expect(openStep(atCover, "video")).toBe("cover");
    expect(openStep(atCover, "finish")).toBe("cover");
    expect(openStep(NONE, "cover")).toBe("words");
  });

  it("reads an address's step, and no step from anything else", () => {
    expect(STEP_SEARCH.parse({ step: "video" })).toEqual({ step: "video" });
    expect(STEP_SEARCH.parse({ step: "clips" })).toEqual({ step: undefined });
    expect(STEP_SEARCH.parse({})).toEqual({});
  });
});

describe("a cover's picture in its frame", () => {
  const DALE: PictureRef = { from: "profile", file: "client/dale" };
  const PORCH: PictureRef = { from: "upload", file: "reel/porch" };

  it("zooms from filling the frame to three times, to two places", () => {
    expect(zoomed(1.15 + 0.15)).toBe(1.3);
    expect(zoomed(0.4)).toBe(1);
    expect(zoomed(7)).toBe(3);
  });

  it("moves the other way to a drag, less the more it's zoomed in, and stays on the picture", () => {
    expect(dragged(NO_CROP, 0.25, 0)).toEqual({ x: 15, y: 50, zoom: 1 });
    expect(dragged({ x: 50, y: 50, zoom: 2 }, 0.25, -0.25)).toEqual({ x: 33, y: 68, zoom: 2 });
    expect(dragged(NO_CROP, 5, -5)).toEqual({ x: 0, y: 100, zoom: 1 });
  });

  it("is a draft once its picture or how it sits differs from what was saved", () => {
    const saved: Cover = { picture: DALE, crop: { x: 20, y: 50, zoom: 1.3 }, hook: NO_HOOK };
    expect(
      coverDrafted({ picture: { ...DALE }, crop: { ...saved.crop }, hook: { ...NO_HOOK } }, saved),
    ).toBe(false);
    expect(coverDrafted({ ...saved, picture: PORCH }, saved)).toBe(true);
    expect(coverDrafted({ ...saved, crop: { ...saved.crop, zoom: 1.35 } }, saved)).toBe(true);
    expect(coverDrafted(NO_COVER, NO_COVER)).toBe(false);
  });

  it("is a draft once its hook is moved, resized, restyled, given other lettering or switched off", () => {
    const hook = { ...NO_HOOK, generated: "reel/look-1" };
    const saved: Cover = { picture: DALE, crop: NO_CROP, hook };
    for (const changed of [
      { ...hook, x: 51 },
      { ...hook, y: 40 },
      { ...hook, size: 86 },
      { ...hook, look: "Big bold white letters" },
      { ...hook, generated: "reel/look-2" },
      { ...hook, source: "upload" as const },
      { ...hook, uploaded: "reel/free-roof-check" },
      { ...hook, on: false },
    ]) {
      expect(coverDrafted({ ...saved, hook: changed }, saved), JSON.stringify(changed)).toBe(true);
    }
    // Moved and moved back is the same hook.
    expect(coverDrafted({ ...saved, hook: { ...hook, x: 50 } }, saved)).toBe(false);
  });

  it("needs a picture before it can be saved, whether or not its hook has lettering", () => {
    expect(coverMissing(NO_COVER)).toBe("Needs a picture.");
    expect(coverMissing({ picture: PORCH, crop: NO_CROP, hook: NO_HOOK })).toBeNull();
  });
});

describe("a cover's History", () => {
  const v1 = { file: "reel/v1", madeAt: "2026-12-13T12:00:00Z" };
  const v2 = { file: "reel/v2", madeAt: "2026-12-13T12:10:00Z" };
  const dale: PictureRef = { from: "profile", file: "client/dale" };
  const zoomedIn = { x: 40, y: 50, zoom: 1.4 };

  it("holds every picture generated and every one saved, once each, the latest first", () => {
    expect(
      coverHistory(
        [v1, v2],
        [
          { picture: dale, crop: zoomedIn, savedAt: "2026-12-13T12:20:00Z" },
          {
            picture: { from: "generated", file: "reel/v1" },
            crop: NO_CROP,
            savedAt: "2026-12-13T12:05:00Z",
          },
        ],
      ),
    ).toEqual([
      { picture: dale, crop: zoomedIn, tag: "Saved" },
      { picture: { from: "generated", file: "reel/v2" }, crop: NO_CROP, tag: "Generated" },
      {
        picture: { from: "generated", file: "reel/v1" },
        crop: NO_CROP,
        tag: "Generated · saved",
      },
    ]);
  });

  it("is empty until a picture is generated or the cover is saved", () => {
    expect(coverHistory([], [])).toEqual([]);
  });
});
