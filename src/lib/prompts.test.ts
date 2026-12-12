import { describe, expect, it } from "vitest";

import {
  mentionable,
  mentionQuery,
  mentionsIn,
  modelOf,
  PROMPT,
  promptText,
  referencesOf,
  type Holder,
  type PromptPart,
} from "./prompts";

const DALE: Holder = {
  kind: "person",
  id: "00000000-0000-4000-8000-000000000301",
  name: "Dale Whitaker",
  photos: ["c/dale-1", "c/dale-2", "c/dale-3", "c/dale-4"],
};
const MARISOL: Holder = {
  kind: "person",
  id: "00000000-0000-4000-8000-000000000302",
  name: "Marisol Vega",
  photos: ["c/marisol-1", "c/marisol-2", "c/marisol-3"],
};
const CRICKET: Holder = {
  kind: "object",
  id: "00000000-0000-4000-8000-000000000303",
  name: "Roof cricket",
  photos: ["c/cricket-1"],
};

const dale = { mention: { kind: "person", id: DALE.id, name: "Dale Whitaker" } } as const;

describe("a picture's prompt", () => {
  it("reads each mention as the name it was picked with", () => {
    const parts: PromptPart[] = [dale, { text: " stands on a ladder,  smiling." }];
    expect(promptText(parts)).toBe("Dale Whitaker stands on a ladder, smiling.");
  });

  it("keeps a half-typed @name as plain text that mentions no one", () => {
    const parts: PromptPart[] = [{ text: "@Dale stands on a ladder." }];
    expect(mentionsIn(parts)).toEqual([]);
    expect(promptText(parts)).toBe("@Dale stands on a ladder.");
  });

  it("lists each one mentioned once, in the order first mentioned", () => {
    const marisol = { mention: { kind: "person", id: MARISOL.id, name: "Marisol Vega" } } as const;
    expect(mentionsIn([marisol, { text: " and " }, dale, { text: " with " }, marisol])).toEqual([
      marisol.mention,
      dale.mention,
    ]);
  });

  it("isn't sent blank", () => {
    expect(PROMPT.safeParse([{ text: "   " }]).success).toBe(false);
    expect(PROMPT.safeParse([dale]).success).toBe(true);
  });
});

describe("a mention being typed", () => {
  it("is what follows an @ at the start or after a space", () => {
    expect(mentionQuery("@Da")).toBe("Da");
    expect(mentionQuery("A photo of @")).toBe("");
    expect(mentionQuery("A photo of @Dale Wh")).toBe("Dale Wh");
  });

  it("isn't an @ inside a word, or a sentence going on after it", () => {
    expect(mentionQuery("mail dale@roof")).toBeNull();
    expect(mentionQuery("@Dale stands on a ladder")).toBeNull();
    expect(mentionQuery("Nothing here")).toBeNull();
  });

  it("lists the people and objects whose name or a word of it starts with what's typed", () => {
    const holders = [DALE, MARISOL, CRICKET];
    expect(mentionable(holders, "Da").map((one) => one.name)).toEqual(["Dale Whitaker"]);
    expect(mentionable(holders, "cri").map((one) => one.name)).toEqual(["Roof cricket"]);
    expect(mentionable(holders, "")).toEqual(holders);
  });
});

describe("the reference photos", () => {
  it("are a mentioned person's photos, grouped under their name", () => {
    const references = referencesOf([DALE, MARISOL], [dale.mention], [], [], 6);
    expect(references.shown).toEqual([{ owner: "Dale Whitaker", photos: DALE.photos }]);
    expect(references.sent).toEqual(DALE.photos);
  });

  it("are no more than the model takes, and leave out those switched off", () => {
    const marisol = { kind: "person", id: MARISOL.id, name: "Marisol Vega" } as const;
    const references = referencesOf(
      [DALE, MARISOL],
      [dale.mention, marisol],
      [{ owner: "Roof cricket", file: "c/cricket-1" }],
      ["c/dale-2"],
      modelOf("nano-banana-pro").photos,
    );
    expect(references.sent).toEqual([
      "c/dale-1",
      "c/dale-3",
      "c/dale-4",
      "c/marisol-1",
      "c/marisol-2",
      "c/marisol-3",
    ]);
    expect(references.shown.map((group) => group.owner)).toEqual([
      "Dale Whitaker",
      "Marisol Vega",
      "Roof cricket",
    ]);
    const more = referencesOf(
      [DALE, MARISOL],
      [dale.mention, marisol],
      [{ owner: "Roof cricket", file: "c/cricket-1" }],
      ["c/dale-2"],
      modelOf("gpt-image-2.6").photos,
    );
    expect(more.sent).toHaveLength(7);
  });
});
