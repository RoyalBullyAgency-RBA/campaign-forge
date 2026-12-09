// What a client is, apart from how it's stored or shown.

export type Unsure = { note: string | null; source: string | null };

export type Fact = { id: string; value: string; label: string | null; unsure: Unsure | null };
export type LogoFact = Fact & { storagePath: string };

export const BUSINESS_FIELDS = [
  "name_in_content",
  "phone",
  "email",
  "website",
  "service",
  "city",
  "offer",
] as const;
export const BRAND_FIELDS = ["logo", "color", "tagline"] as const;

export type BusinessField = (typeof BUSINESS_FIELDS)[number];
export type BrandField = (typeof BRAND_FIELDS)[number];
export type FactField = BusinessField | BrandField;
export type Card = "business" | "brand";

export type Business = Record<BusinessField, Fact[]>;
export type Brand = { logo: LogoFact[]; color: Fact[]; tagline: Fact[] };

export type Photo = { id: string; storagePath: string; fileName: string };

/** What an editor opened: the thing's id, and the version of it the editor read. */
export type Opened = { id: string; version: number };

export type Person = {
  id: string;
  version: number;
  name: string;
  title: string | null;
  voiceId: string | null;
  soundsLike: string | null;
  ipa: string | null;
  photos: Photo[];
};

export type RefObject = { id: string; version: number; name: string; photos: Photo[] };

export type Requirement = "name_in_content" | "phone";

export type ClientSummary = {
  id: string;
  name: string;
  createdAt: Date;
  updatedAt: Date;
  updatedBy: string;
  missing: Requirement[];
  unsureCount: number;
};

export type Client = ClientSummary & {
  /** The version of the client's own name, and of each of its cards. */
  version: number;
  cardVersions: Record<Card, number>;
  business: Business;
  brand: Brand;
  people: Person[];
  objects: RefObject[];
};

export function emptyBusiness(): Business {
  return {
    name_in_content: [],
    phone: [],
    email: [],
    website: [],
    service: [],
    city: [],
    offer: [],
  };
}

export function emptyBrand(): Brand {
  return { logo: [], color: [], tagline: [] };
}

export const isBusinessField = (f: FactField): f is BusinessField =>
  BUSINESS_FIELDS.some((b) => b === f);

/** A client is ready for content once it has the name in content and at least one phone. */
export function missingForReady(facts: { field: FactField }[]): Requirement[] {
  const missing: Requirement[] = [];
  if (!facts.some((f) => f.field === "name_in_content")) missing.push("name_in_content");
  if (!facts.some((f) => f.field === "phone")) missing.push("phone");
  return missing;
}

/** "Needs the name in content and a phone number" */
export function missingSentence(missing: Requirement[]): string {
  const words = missing.map((m) => (m === "phone" ? "a phone number" : "the name in content"));
  return `Needs ${words.join(" and ")}`;
}

/** Short enough for a tag: "Needs a phone", "Needs a name", or both. */
export function needsLabel(missing: Requirement[]): string {
  if (missing.length > 1) return "Needs name and phone";
  return missing[0] === "phone" ? "Needs a phone" : "Needs a name";
}

const HEX = /^#?([0-9a-f]{6})$/i;
export const isHex = (v: string) => HEX.test(v.trim());
/** "1e3a8a" -> "#1E3A8A". Only for values isHex accepts. */
export const normHex = (v: string) => `#${v.trim().replace(/^#/, "").toUpperCase()}`;

/** The line a voice says to test a name: "Hi, I'm Dayl WIT-ay-ker, owner of Riverside Roofing." */
export function introLine(person: Pick<Person, "name" | "title" | "soundsLike">, business: string) {
  const said = person.soundsLike?.trim() || person.name;
  const title = person.title?.trim();
  return title
    ? `Hi, I'm ${said}, ${title.toLowerCase()} of ${business}.`
    : `Hi, I'm ${said} from ${business}.`;
}

export function initials(name: string): string {
  return (
    name
      .split(/\s+/)
      .filter(Boolean)
      .slice(0, 2)
      .map((w) => w.charAt(0).toUpperCase())
      .join("") || "?"
  );
}
