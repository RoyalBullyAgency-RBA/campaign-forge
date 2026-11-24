import type { Client, ClientImage, ClientInput, FacadePhone, FieldKey } from "./types";

export const FACADE_EXPLANATION =
  "A Royal Bully phone or email that forwards to the client and can be tracked.";
export const OWN_EXPLANATION =
  "The client's own phone or email. It is never displayed in content.";
export const NEVER_DISPLAYED = "Never displayed";

export type FieldShape =
  | "text"
  | "longText"
  | "phone"
  | "email"
  | "link"
  | "facadePhones"
  | "textList"
  | "colorList"
  | "images"
  /** Images whose `name` the person writes. */
  | "namedImages";

export type Field = {
  key: FieldKey;
  label: string;
  shape: FieldShape;
  /** A sentence to show with the field. */
  help?: string;
  /** Own phone and Own email: mark them with NEVER_DISPLAYED wherever they appear. */
  neverDisplayed?: true;
};

export type TabKey = "facts" | "owner" | "brand" | "reference" | "style";
export type Tab = { key: TabKey; label: string; fields: Field[] };

const FACADE = { help: FACADE_EXPLANATION };
const OWN = { help: OWN_EXPLANATION, neverDisplayed: true } as const;

/** The tabs and fields, in order: labels and shape for every screen. */
export const TABS: Tab[] = [
  {
    key: "facts",
    label: "Facts",
    fields: [
      { key: "legalName", label: "Legal company name", shape: "text" },
      { key: "stageName", label: "Stage company name", shape: "text" },
      { key: "facadePhones", label: "Facade phones", shape: "facadePhones", ...FACADE },
      { key: "facadeEmail", label: "Facade email", shape: "email", ...FACADE },
      { key: "website", label: "Website", shape: "link" },
      { key: "ownPhone", label: "Own phone", shape: "phone", ...OWN },
      { key: "ownEmail", label: "Own email", shape: "email", ...OWN },
      { key: "services", label: "Services", shape: "textList" },
      { key: "cities", label: "Cities served", shape: "textList" },
      { key: "offers", label: "Offers", shape: "textList" },
    ],
  },
  {
    key: "owner",
    label: "Owner",
    fields: [
      { key: "ownerName", label: "Name", shape: "text" },
      { key: "ownerSay", label: "How to say it", shape: "text" },
      { key: "ownerPhotos", label: "Reference photos", shape: "images" },
      { key: "voice", label: "Voice", shape: "text", help: "The name of the ElevenLabs voice." },
    ],
  },
  {
    key: "brand",
    label: "Brand",
    fields: [
      { key: "logos", label: "Logos", shape: "images" },
      { key: "tagline", label: "Tagline", shape: "text" },
      { key: "colors", label: "Colors", shape: "colorList" },
    ],
  },
  {
    key: "reference",
    label: "Reference images",
    fields: [
      {
        key: "referenceImages",
        label: "Reference images",
        shape: "namedImages",
        help: "Photos of things AI gets wrong, each with a name, such as a roof cricket.",
      },
    ],
  },
  {
    key: "style",
    label: "Style",
    fields: [{ key: "reelInstructions", label: "Reel instructions", shape: "longText" }],
  },
];

/** What a field is called on screen. */
export function fieldLabel(key: FieldKey): string {
  return TABS.flatMap((tab) => tab.fields).find((field) => field.key === key)?.label ?? key;
}

/** The tab for an address such as ?tab=owner; anything else is Facts. */
export function tabFrom(key: string | null | undefined): Tab {
  return TABS.find((tab) => tab.key === key) ?? TABS[0];
}

/** What a client is called on screen: the stage name, or the legal name when there's none. */
export function displayName(client: Pick<Client, "stageName" | "legalName">): string {
  return client.stageName.trim() || client.legalName.trim();
}

export function emptyClient(): ClientInput {
  return {
    legalName: "",
    stageName: "",
    facadePhones: [],
    facadeEmail: "",
    website: "",
    ownPhone: "",
    ownEmail: "",
    services: [],
    cities: [],
    offers: [],
    ownerName: "",
    ownerSay: "",
    ownerPhotos: [],
    voice: "",
    logos: [],
    tagline: "",
    colors: [],
    referenceImages: [],
    reelInstructions: "",
  };
}

/** A client's fields as a draft to edit, without its id and dates. */
export function toInput(client: Client): ClientInput {
  const { id: _id, createdAt: _createdAt, updatedAt: _updatedAt, ...input } = client;
  return input;
}

export function newFacadePhone(): FacadePhone {
  return { id: crypto.randomUUID(), platform: "", phone: "" };
}

/**
 * Whether a field has what it needs. Facade phones need a number and a platform in every row, and
 * reference images each need a name; until then the field counts as missing.
 */
export function isFilled(client: ClientInput, field: Field): boolean {
  const value = client[field.key];
  if (typeof value === "string") return value.trim() !== "";
  if (value.length === 0) return false;
  switch (field.shape) {
    case "facadePhones":
      return (value as FacadePhone[]).every((row) => row.phone.trim() && row.platform.trim());
    case "namedImages":
      return (value as ClientImage[]).every((image) => image.name.trim());
    case "images":
      return true;
    default:
      return (value as string[]).some((item) => item.trim());
  }
}

export type TabCompleteness = { tab: Tab; filled: Field[]; missing: Field[] };

/** What is filled and what is missing, tab by tab. */
export function completeness(client: ClientInput): TabCompleteness[] {
  return TABS.map((tab) => ({
    tab,
    filled: tab.fields.filter((field) => isFilled(client, field)),
    missing: tab.fields.filter((field) => !isFilled(client, field)),
  }));
}
