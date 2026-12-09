// How each profile field is labelled and edited.
import type { BrandField, BusinessField, FactField } from "@/domain/clients";

export type FieldDef<K extends FactField> = {
  key: K;
  label: string;
  description: string;
  required?: boolean;
  /** At most one value. */
  single?: boolean;
  kind: "text" | "color" | "file";
  placeholder?: string;
  /** Set for the fields whose entries can carry a label: phones, logos, colors. */
  labelPlaceholder?: string;
  addLabel: string;
  /** Shown as a row of short boxes rather than one per line. */
  chips?: boolean;
};

export const BUSINESS_DEFS: FieldDef<BusinessField>[] = [
  {
    key: "name_in_content",
    label: "Name in content",
    description: "Spelled exactly as content should write it.",
    required: true,
    single: true,
    kind: "text",
    placeholder: "Riverside Roofing",
    addLabel: "Add name",
  },
  {
    key: "phone",
    label: "Phones",
    description: "At least one. Label where each is listed.",
    required: true,
    kind: "text",
    placeholder: "(555) 010-0000",
    labelPlaceholder: "Google, truck wrap…",
    addLabel: "Add phone",
  },
  {
    key: "email",
    label: "Email",
    description: "A public address for the business.",
    kind: "text",
    placeholder: "hello@business.example",
    addLabel: "Add email",
  },
  {
    key: "website",
    label: "Website",
    description: "The business's own site.",
    kind: "text",
    placeholder: "business.example",
    addLabel: "Add website",
  },
  {
    key: "service",
    label: "Services",
    description: "What the business does, one per line.",
    kind: "text",
    placeholder: "Roof repair",
    addLabel: "Add service",
    chips: true,
  },
  {
    key: "city",
    label: "Cities served",
    description: "Towns and areas they work in.",
    kind: "text",
    placeholder: "Springfield",
    addLabel: "Add city",
    chips: true,
  },
  {
    key: "offer",
    label: "Offers",
    description: "Current deals, like a free inspection.",
    kind: "text",
    placeholder: "Free roof inspection",
    addLabel: "Add offer",
    chips: true,
  },
];

export const BRAND_DEFS: FieldDef<BrandField>[] = [
  {
    key: "logo",
    label: "Logos",
    description: "Label each so the team can tell them apart.",
    kind: "file",
    labelPlaceholder: "Dark, light, square…",
    addLabel: "Add logo",
  },
  {
    key: "color",
    label: "Colors",
    description: "Content uses them only when you choose to.",
    kind: "color",
    placeholder: "#1E3A8A",
    labelPlaceholder: "Main, accent…",
    addLabel: "Add color",
  },
  {
    key: "tagline",
    label: "Tagline",
    description: "The line the business uses about itself.",
    single: true,
    kind: "text",
    placeholder: "Roofs done right, the first time.",
    addLabel: "Add tagline",
  },
];

export type SectionKey = "business" | "brand" | "people" | "objects";

export const SECTIONS: { key: SectionKey; title: string }[] = [
  { key: "business", title: "Business" },
  { key: "brand", title: "Brand" },
  { key: "people", title: "People" },
  { key: "objects", title: "Reference objects" },
];

export const isSection = (v: string): v is SectionKey => SECTIONS.some((s) => s.key === v);
