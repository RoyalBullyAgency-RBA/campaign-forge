// PROTOTYPE, throwaway. Campaign Forge v2 mock: every client, person and key here is made up.
// Nothing is saved or sent anywhere; reloading the page resets it.

export type Unsure = { note: string; source: string };

export type Entry = {
  id: string;
  value: string;
  label?: string;
  unsure?: Unsure;
  // Files picked in the browser get a local preview URL; it never leaves this tab.
  previewUrl?: string;
};

export type FieldKind = "text" | "color" | "file" | "audio";

export type FieldDef = {
  key: string;
  label: string;
  single?: boolean;
  kind?: FieldKind;
  placeholder?: string;
  labelHint?: string;
};

export type CategoryDef = {
  key: CategoryKey;
  title: string;
  blurb: string;
  fields: FieldDef[];
};

export type CategoryKey = "legal" | "public" | "private" | "brand" | "photos";

export const CATEGORIES: CategoryDef[] = [
  {
    key: "legal",
    title: "Legal",
    blurb: "Who the business is on paper.",
    fields: [
      { key: "legalName", label: "Legal name", single: true, placeholder: "Riverside Roofing LLC" },
      { key: "owner", label: "Owner", placeholder: "Full name" },
      { key: "addresses", label: "Addresses", placeholder: "Street, city, state", labelHint: "Mailing, office…" },
    ],
  },
  {
    key: "public",
    title: "Public",
    blurb: "How the business is marketed. Safe to show in content.",
    fields: [
      { key: "stageName", label: "Stage name", single: true, placeholder: "Name used in marketing" },
      { key: "phones", label: "Phones", placeholder: "(555) 010-0000", labelHint: "Where it's shown: Google, Facebook…" },
      { key: "emails", label: "Emails", placeholder: "hello@example.com" },
      { key: "websites", label: "Websites", placeholder: "example.com" },
      { key: "services", label: "Services", placeholder: "Roof repair" },
      { key: "locations", label: "Locations", placeholder: "City or service area" },
      { key: "offers", label: "Offers", placeholder: "Free inspection" },
    ],
  },
  {
    key: "private",
    title: "Private contact",
    blurb: "The owner's own details. Never shown in content.",
    fields: [
      { key: "phones", label: "Own phones", placeholder: "(555) 010-0000" },
      { key: "emails", label: "Own emails", placeholder: "owner@example.com" },
    ],
  },
  {
    key: "brand",
    title: "Brand",
    blurb: "Logos, colors and taglines.",
    fields: [
      { key: "logos", label: "Logos", kind: "file", placeholder: "logo.png", labelHint: "Light, dark, square…" },
      { key: "colors", label: "Colors", kind: "color", placeholder: "#1E40AF", labelHint: "Primary, accent…" },
      { key: "taglines", label: "Taglines", placeholder: "Short line used in content" },
    ],
  },
  {
    key: "photos",
    title: "Photos by type",
    blurb: "Real photos of the business, sorted by what they show.",
    fields: [
      { key: "owner", label: "Owner", kind: "file", placeholder: "owner.jpg" },
      { key: "team", label: "Team", kind: "file", placeholder: "crew.jpg" },
      { key: "jobs", label: "Jobs", kind: "file", placeholder: "job-site.jpg" },
      { key: "objects", label: "Objects", kind: "file", placeholder: "truck.jpg", labelHint: "Truck, roof cricket…" },
    ],
  },
];

export type Person = {
  id: string;
  name: string;
  role: string;
  sayIt: string;
  ipa: string;
  photos: Entry[];
  recordings: Entry[];
  unsure?: Unsure;
};

export type Client = {
  id: string;
  name: string;
  createdAt: string;
  facts: Record<CategoryKey, Record<string, Entry[]>>;
  people: Person[];
  // Client settings: ElevenLabs voice ID per person id.
  voiceIds: Record<string, string>;
};

export type Role = "Owner" | "Admin" | "Member";

export type Member = { id: string; name: string; email: string; role: Role; you?: boolean };
export type Invite = { id: string; role: Role; link: string; createdAt: string };
export type ApiKeyName = "Leonardo" | "ElevenLabs" | "Claude";
export type ApiKeyState = { set: boolean; updatedAt?: string };

let counter = 0;
export const newId = (prefix = "id") => `${prefix}-${Date.now().toString(36)}-${(counter++).toString(36)}`;

const e = (value: string, extra: Partial<Entry> = {}): Entry => ({ id: newId("e"), value, ...extra });

export function emptyFacts(): Client["facts"] {
  const facts = {} as Client["facts"];
  for (const c of CATEGORIES) {
    facts[c.key] = {};
    for (const f of c.fields) facts[c.key][f.key] = [];
  }
  return facts;
}

function client(id: string, name: string, createdAt: string, fill: (f: Client["facts"]) => void, people: Person[] = [], voiceIds: Record<string, string> = {}): Client {
  const facts = emptyFacts();
  fill(facts);
  return { id, name, createdAt, facts, people, voiceIds };
}

const dale: Person = {
  id: "p-dale",
  name: "Dale Whitaker",
  role: "Owner",
  sayIt: "DAYL WIT-ay-ker",
  ipa: "/deɪl ˈwɪt.eɪ.kɚ/",
  photos: [e("dale-headshot.jpg"), e("dale-on-roof.jpg")],
  recordings: [e("dale-voice-sample-90s.mp3", { label: "For cloning later" })],
};
const marisol: Person = {
  id: "p-marisol",
  name: "Marisol Vega",
  role: "Office manager",
  sayIt: "mah-ree-SOLE VAY-gah",
  ipa: "",
  photos: [],
  recordings: [],
  unsure: { note: "Might have left the company in October", source: "Facebook post, Oct 2" },
};
const ken: Person = {
  id: "p-ken",
  name: "Ken Oduya",
  role: "Owner",
  sayIt: "ken oh-DOO-yah",
  ipa: "",
  photos: [e("ken-truck.jpg")],
  recordings: [],
};

export const SEED_CLIENTS: Client[] = [
  client(
    "riverside-roofing",
    "Riverside Roofing",
    "2026-11-20",
    (f) => {
      f.legal.legalName = [
        e("Riverside Roofing & Gutters LLC", {
          unsure: { note: "State registry says LLC, invoices say Inc.", source: "State business search" },
        }),
      ];
      f.legal.owner = [e("Dale Whitaker")];
      f.legal.addresses = [e("100 Example Ave, Springfield", { label: "Office" })];
      f.public.stageName = [e("Riverside Roofing")];
      f.public.phones = [
        e("(555) 010-2231", { label: "Google" }),
        e("(555) 010-4410", { label: "Facebook", unsure: { note: "Old number on two posts", source: "Facebook page" } }),
      ];
      f.public.emails = [e("hello@riverside-roofing.example")];
      f.public.websites = [e("riverside-roofing.example")];
      f.public.services = [e("Roof repair"), e("Full replacement"), e("Gutters"), e("Storm damage inspections")];
      f.public.locations = [
        e("Springfield"),
        e("Shelbyville", { unsure: { note: "Website lists it, Google profile doesn't", source: "Website footer" } }),
      ];
      f.public.offers = [e("Free roof inspection")];
      f.private.phones = [e("(555) 010-9987", { label: "Dale's cell" })];
      f.brand.logos = [e("riverside-logo-dark.png", { label: "Dark" }), e("riverside-logo-light.png", { label: "Light" })];
      f.brand.colors = [e("#1E3A8A", { label: "Primary" }), e("#F59E0B", { label: "Accent" })];
      f.brand.taglines = [e("Roofs done right, the first time.")];
      f.photos.owner = [e("dale-headshot.jpg")];
      f.photos.jobs = [e("job-maple-st.jpg"), e("job-oak-ridge.jpg"), e("job-storm-cleanup.jpg")];
      f.photos.objects = [e("truck-side.jpg", { label: "Truck" }), e("roof-cricket.jpg", { label: "Roof cricket" })];
    },
    [dale, marisol],
    { "p-dale": "pNInz6obpgDQGcFmaJgB" },
  ),
  client(
    "summit-pest-control",
    "Summit Pest Control",
    "2026-11-22",
    (f) => {
      f.legal.owner = [e("Ken Oduya")];
      f.public.stageName = [e("Summit Pest")];
      f.public.phones = [e("(555) 010-7720", { label: "Website" })];
      f.public.services = [e("Termites"), e("Rodents")];
      f.public.locations = [e("North County")];
      f.brand.logos = [e("summit-logo.png")];
      f.photos.owner = [e("ken-truck.jpg")];
    },
    [ken],
  ),
  client("lakeview-plumbing", "Lakeview Plumbing", "2026-11-26", () => {}),
];

export const SEED_MEMBERS: Member[] = [
  { id: "m-you", name: "Stefan", email: "stefan@agency.example", role: "Owner", you: true },
  { id: "m-test", name: "Test Account", email: "test@agency.example", role: "Admin" },
  { id: "m-jordan", name: "Jordan Reyes", email: "jordan@agency.example", role: "Member" },
];

export const SEED_KEYS: Record<ApiKeyName, ApiKeyState> = {
  Leonardo: { set: true, updatedAt: "2026-11-21" },
  ElevenLabs: { set: true, updatedAt: "2026-11-21" },
  Claude: { set: false },
};

// Completeness: a field counts as filled once it has one entry. People count as one field.
export function completeness(c: Client) {
  const missing: { category: string; field: string }[] = [];
  let filled = 0;
  let total = 0;
  const perCategory: { key: string; title: string; filled: number; total: number }[] = [];
  for (const cat of CATEGORIES) {
    let cf = 0;
    for (const f of cat.fields) {
      total++;
      if (c.facts[cat.key][f.key].length > 0) {
        filled++;
        cf++;
      } else missing.push({ category: cat.title, field: f.label });
    }
    perCategory.push({ key: cat.key, title: cat.title, filled: cf, total: cat.fields.length });
  }
  total++;
  if (c.people.length > 0) filled++;
  else missing.push({ category: "People", field: "At least one person" });
  perCategory.push({ key: "people", title: "People", filled: c.people.length > 0 ? 1 : 0, total: 1 });
  return { filled, total, pct: Math.round((filled / total) * 100), missing, perCategory };
}

export function unsureFacts(c: Client) {
  const out: { where: string; value: string; unsure: Unsure }[] = [];
  for (const cat of CATEGORIES)
    for (const f of cat.fields)
      for (const en of c.facts[cat.key][f.key])
        if (en.unsure) out.push({ where: `${cat.title} · ${f.label}`, value: en.value, unsure: en.unsure });
  for (const p of c.people) if (p.unsure) out.push({ where: "People", value: p.name, unsure: p.unsure });
  return out;
}
