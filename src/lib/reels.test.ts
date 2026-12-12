import { describe, expect, it } from "vitest";

import {
  currentStep,
  isFinished,
  NO_WORDS,
  openStep,
  STEP_SEARCH,
  reelTitle,
  viewOf,
  whereItIs,
  wordsDrafted,
  wordsMissing,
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
