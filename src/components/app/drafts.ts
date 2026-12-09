// A profile card while it's being edited, and how it becomes what the database stores.
import type { FactInput } from "@/data/clients";
import {
  isHex,
  normHex,
  type Brand,
  type Business,
  type Fact,
  type FactField,
  type LogoFact,
} from "@/domain/clients";

import type { DraftPhoto } from "./photos";

/** One entry being edited. Blank strings stand for "not filled in"; a logo always has its file. */
export type DraftEntry = {
  key: string;
  value: string;
  label: string;
  unsure: { note: string; source: string } | null;
  logo: DraftPhoto | null;
};

export type Draft<K extends FactField> = Record<K, DraftEntry[]>;

export function draftEntry(fact: Fact, logo: DraftPhoto | null = null): DraftEntry {
  return {
    key: fact.id,
    value: fact.value,
    label: fact.label ?? "",
    unsure: fact.unsure ? { note: fact.unsure.note ?? "", source: fact.unsure.source ?? "" } : null,
    logo,
  };
}

export const blankEntry = (): DraftEntry => ({
  key: crypto.randomUUID(),
  value: "",
  label: "",
  unsure: null,
  logo: null,
});

export function businessDraft(business: Business): Draft<keyof Business> {
  return {
    name_in_content: business.name_in_content.map((f) => draftEntry(f)),
    phone: business.phone.map((f) => draftEntry(f)),
    email: business.email.map((f) => draftEntry(f)),
    website: business.website.map((f) => draftEntry(f)),
    service: business.service.map((f) => draftEntry(f)),
    city: business.city.map((f) => draftEntry(f)),
    offer: business.offer.map((f) => draftEntry(f)),
  };
}

export function brandDraft(brand: Brand, urls: Record<string, string>): Draft<keyof Brand> {
  const logo = (f: LogoFact): DraftPhoto => ({
    key: f.id,
    name: f.value,
    url: urls[f.storagePath],
    input: { kind: "stored", storagePath: f.storagePath, fileName: f.value },
  });
  return {
    logo: brand.logo.map((f) => draftEntry(f, logo(f))),
    color: brand.color.map((f) => draftEntry(f)),
    tagline: brand.tagline.map((f) => draftEntry(f)),
  };
}

const blankToNull = (s: string) => (s.trim() ? s.trim() : null);

function textField(field: FactField): Exclude<FactField, "logo"> {
  if (field === "logo") throw new Error("A logo is a file, not text");
  return field;
}

/**
 * What the card saves, in order, or the problems that stop it. Entries left blank are dropped;
 * a color must be six hex digits.
 */
export function toFacts<K extends FactField>(
  fields: readonly K[],
  draft: Draft<K>,
): { facts: FactInput[]; problems: string[] } {
  const facts: FactInput[] = [];
  const problems: string[] = [];
  for (const field of fields) {
    for (const e of draft[field]) {
      const unsure = e.unsure
        ? { note: blankToNull(e.unsure.note), source: blankToNull(e.unsure.source) }
        : null;
      const label = blankToNull(e.label);
      if (field === "logo") {
        if (e.logo) facts.push({ field: "logo", file: e.logo.input, label, unsure });
        continue;
      }
      const value = e.value.trim();
      if (!value) continue;
      if (field === "color") {
        if (isHex(value)) facts.push({ field: "color", value: normHex(value), label, unsure });
        else problems.push(`"${value}" isn't a color. Use six hex digits, like #1E3A8A.`);
        continue;
      }
      facts.push({ field: textField(field), value, label, unsure });
    }
  }
  return { facts, problems };
}
