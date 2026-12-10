// How a voice in the ElevenLabs account is shown and found: its kind from ElevenLabs' category,
// its line about how it sounds, and the list cut by words searched for and by kind.
import { describe, expect, it } from "vitest";

import { aboutOf, kindOf, previewTitle, voicesFound, type Voice } from "./voices";

const voice = (name: string, kind: Voice["kind"], about = ""): Voice => ({
  id: name.replaceAll(" ", ""),
  name,
  kind,
  about,
  preview: null,
  needsVerification: false,
});

const ACCOUNT = [
  voice("Eric - Smooth, Trustworthy", "default", "American, male, middle aged"),
  voice("Gruff contractor", "designed", "Male, middle aged. Designed from a text description"),
  voice("Southern storyteller", "library", "Southern US, male, old. Added from the Voice Library"),
  voice("Dale Whitaker (Riverside Roofing)", "cloned"),
];

describe("a voice in the ElevenLabs account", () => {
  it("is of the kind its category says, and any other category is from the library", () => {
    expect(["cloned", "premade", "generated", "professional", "famous"].map(kindOf)).toEqual([
      "cloned",
      "default",
      "designed",
      "library",
      "library",
    ]);
  });

  it("is described by its accent, gender and age, and its description", () => {
    expect(
      aboutOf(
        { accent: "Southern US", gender: "male", age: "old" },
        "Added from the Voice Library",
      ),
    ).toBe("Southern US, male, old. Added from the Voice Library");
    expect(aboutOf({ accent: "american", gender: "male", age: "middle_aged" }, null)).toBe(
      "American, male, middle aged",
    );
    expect(aboutOf({}, "Warm and steady")).toBe("Warm and steady");
    expect(aboutOf({ use_case: "narration" }, "  ")).toBe("");
  });

  it("is found by every word searched for, in any case, within the kind picked", () => {
    const names = (found: Voice[]) => found.map((each) => each.name);
    expect(names(voicesFound(ACCOUNT, "southern", "library"))).toEqual(["Southern storyteller"]);
    expect(names(voicesFound(ACCOUNT, "southern", "designed"))).toEqual([]);
    expect(names(voicesFound(ACCOUNT, "MALE middle", "all"))).toEqual([
      "Eric - Smooth, Trustworthy",
      "Gruff contractor",
    ]);
    expect(names(voicesFound(ACCOUNT, "  ", "designed"))).toEqual(["Gruff contractor"]);
    expect(voicesFound(ACCOUNT, "", "all")).toEqual(ACCOUNT);
  });

  it("says Preview is free only when ElevenLabs is known to have a preview of it", () => {
    expect(previewTitle("https://example.test/preview.mp3")).toBe(
      "ElevenLabs' own preview of this voice. Free.",
    );
    // A clone just made: ElevenLabs has none, so a line is read in it.
    expect(previewTitle(null)).toMatch(/reads a line in it\. Uses a few credits\.$/);
    // A person's saved voice, known by its id only: it may have one or not.
    expect(previewTitle(undefined)).not.toMatch(/Free\./);
    expect(previewTitle(undefined)).toMatch(/uses a few credits\.$/);
  });
});
