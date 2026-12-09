import { describe, expect, it } from "vitest";

import { toFacts, type DraftEntry } from "@/components/app/drafts";
import {
  BRAND_FIELDS,
  BUSINESS_FIELDS,
  introLine,
  missingForReady,
  missingSentence,
} from "@/domain/clients";

const entry = (value: string, extra: Partial<DraftEntry> = {}): DraftEntry => ({
  key: crypto.randomUUID(),
  value,
  label: "",
  unsure: null,
  logo: null,
  ...extra,
});

const business = (patch: Partial<Record<(typeof BUSINESS_FIELDS)[number], DraftEntry[]>>) => ({
  name_in_content: [],
  phone: [],
  email: [],
  website: [],
  service: [],
  city: [],
  offer: [],
  ...patch,
});

describe("readiness", () => {
  it("needs the name in content and a phone, nothing else", () => {
    expect(missingForReady([])).toEqual(["name_in_content", "phone"]);
    expect(missingForReady([{ field: "name_in_content" }, { field: "email" }])).toEqual(["phone"]);
    expect(missingForReady([{ field: "name_in_content" }, { field: "phone" }])).toEqual([]);
    expect(missingSentence(["name_in_content", "phone"])).toBe(
      "Needs the name in content and a phone number",
    );
  });
});

describe("saving a card", () => {
  it("drops blank entries, trims, and keeps labels and not-sure notes", () => {
    const { facts, problems } = toFacts(
      BUSINESS_FIELDS,
      business({
        name_in_content: [entry("  Riverside Roofing ")],
        phone: [
          entry("(555) 010-2231", { label: "Google " }),
          entry("   "),
          entry("(555) 010-4410", { unsure: { note: "May be retired", source: "" } }),
        ],
      }),
    );
    expect(problems).toEqual([]);
    expect(facts).toEqual([
      { field: "name_in_content", value: "Riverside Roofing", label: null, unsure: null },
      { field: "phone", value: "(555) 010-2231", label: "Google", unsure: null },
      {
        field: "phone",
        value: "(555) 010-4410",
        label: null,
        unsure: { note: "May be retired", source: null },
      },
    ]);
  });

  it("normalizes colors and refuses anything that isn't six hex digits", () => {
    const { facts, problems } = toFacts(BRAND_FIELDS, {
      logo: [],
      color: [entry("1e3a8a"), entry("blue")],
      tagline: [],
    });
    expect(facts).toEqual([{ field: "color", value: "#1E3A8A", label: null, unsure: null }]);
    expect(problems).toEqual([`"blue" isn't a color. Use six hex digits, like #1E3A8A.`]);
  });

  it("saves a logo with its file, and a logo entry without one is dropped", () => {
    const file = new File(["x"], "logo.png", { type: "image/png" });
    const { facts } = toFacts(BRAND_FIELDS, {
      logo: [
        entry("", {
          label: "Dark",
          logo: { key: "k", name: "logo.png", url: undefined, input: { kind: "new", file } },
        }),
        entry(""),
      ],
      color: [],
      tagline: [],
    });
    expect(facts).toEqual([
      { field: "logo", file: { kind: "new", file }, label: "Dark", unsure: null },
    ]);
  });
});

describe("the line a voice says", () => {
  it("uses the sounds-like spelling and the title when there is one", () => {
    expect(
      introLine({ name: "Dale", title: "Owner", soundsLike: "Dayl" }, "Riverside Roofing"),
    ).toBe("Hi, I'm Dayl, owner of Riverside Roofing.");
    expect(introLine({ name: "Dale", title: null, soundsLike: null }, "Riverside Roofing")).toBe(
      "Hi, I'm Dale from Riverside Roofing.",
    );
  });
});
