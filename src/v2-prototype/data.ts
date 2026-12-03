// PROTOTYPE, throwaway. Campaign Forge v2 mock: every client, person, voice and number here is made up.
// Nothing is saved or sent anywhere; reloading the page resets it. Phones use 555-01xx, domains use .example.

export type Unsure = { note: string; source: string };

export type Entry = {
  id: string;
  value: string;
  label?: string;
  unsure?: Unsure;
  // Files picked in the browser get a local preview URL; it never leaves this tab.
  previewUrl?: string;
};

export type Photo = { id: string; name: string; previewUrl?: string };

// How the app names a voice's origin. Mapped from ElevenLabs GET /v2/voices `category`:
// cloned -> Cloned, premade -> Default, generated -> Designed, professional (shared from the Voice Library) -> From library.
export type VoiceKind = "cloned" | "default" | "designed" | "library";
export type ElCategory = "cloned" | "premade" | "generated" | "professional";

export const KIND_LABEL: Record<VoiceKind, string> = {
  cloned: "Cloned",
  default: "Default",
  designed: "Designed",
  library: "From library",
};

export function kindOf(category: ElCategory): VoiceKind {
  return category === "cloned" ? "cloned" : category === "premade" ? "default" : category === "generated" ? "designed" : "library";
}

// Shaped like one item of ElevenLabs GET /v2/voices. `needs_verification` is the mock's note of an
// add-voice response that came back with requires_verification.
export type ElVoice = {
  voice_id: string;
  name: string;
  category: ElCategory;
  labels: { accent?: string; gender?: string; age?: string };
  description: string | null;
  preview_url: string | null;
  needs_verification?: boolean;
};

// People and objects split on one rule: a person speaks, an object never does.
// So a person always has a voice (a stock one until a clone exists) and an object has no voice field at all.
// Someone who appears but never talks, like a crew member in the background, can be added as an object.
// A mascot that talks is a person.
export type Person = {
  id: string;
  name: string;
  // Only for how to introduce them: "Dale, owner of Riverside Roofing".
  title: string;
  photos: Photo[];
  voiceId: string;
  // Optional IPA, stored bare with real ˈ and ˌ. Real app: a phoneme rule in the client's "IPA" dictionary.
  ipa: string;
  // Optional plain spelling ("Shiv-awn"). Real app: an alias rule in the client's "spelling" dictionary. Every model applies it.
  sayAs: string;
};

export type RefObject = { id: string; name: string; photos: Photo[] };

export type FieldDef<K extends string> = {
  key: K;
  label: string;
  description: string;
  required?: boolean;
  single?: boolean;
  kind?: "text" | "color" | "file";
  placeholder?: string;
  // Shown when an entry can carry a label (phones, logos, colors).
  labelPlaceholder?: string;
  addLabel: string;
};

export type BusinessKey = "nameInContent" | "phones" | "emails" | "websites" | "services" | "cities" | "offers";
export type BrandKey = "logos" | "colors" | "tagline";

export const BUSINESS_FIELDS: FieldDef<BusinessKey>[] = [
  {
    key: "nameInContent",
    label: "Name in content",
    description: "Spelled exactly as content should write it.",
    required: true,
    single: true,
    placeholder: "Riverside Roofing",
    addLabel: "Add name",
  },
  {
    key: "phones",
    label: "Phones",
    description: "At least one. Label where each is listed.",
    required: true,
    placeholder: "(555) 010-0000",
    labelPlaceholder: "Google, truck wrap…",
    addLabel: "Add phone",
  },
  { key: "emails", label: "Email", description: "A public address for the business.", placeholder: "hello@business.example", addLabel: "Add email" },
  { key: "websites", label: "Website", description: "The business's own site.", placeholder: "business.example", addLabel: "Add website" },
  { key: "services", label: "Services", description: "What the business does, one per line.", placeholder: "Roof repair", addLabel: "Add service" },
  { key: "cities", label: "Cities served", description: "Towns and areas they work in.", placeholder: "Springfield", addLabel: "Add city" },
  { key: "offers", label: "Offers", description: "Current deals, like a free inspection.", placeholder: "Free roof inspection", addLabel: "Add offer" },
];

export const BRAND_FIELDS: FieldDef<BrandKey>[] = [
  { key: "logos", label: "Logos", description: "Label each so the team can tell them apart.", kind: "file", labelPlaceholder: "Dark, light, square…", addLabel: "Add logo" },
  { key: "colors", label: "Colors", description: "Content uses them only when you choose to.", kind: "color", placeholder: "#1E3A8A", labelPlaceholder: "Main, accent…", addLabel: "Add color" },
  { key: "tagline", label: "Tagline", description: "The line the business uses about itself.", single: true, placeholder: "Roofs done right, the first time.", addLabel: "Add tagline" },
];

export type Client = {
  id: string;
  // Internal name, for staff. Content uses business.nameInContent.
  name: string;
  createdAt: string;
  updatedAt: string;
  updatedBy: string;
  business: Record<BusinessKey, Entry[]>;
  brand: Record<BrandKey, Entry[]>;
  people: Person[];
  objects: RefObject[];
  // Set once per client in its Settings; every voice-over and "Hear it" for this client uses it.
  voiceModel: VoiceModelId;
  // Set once per client: how every reel's voice should sound. Never chosen per reel.
  tone: string;
};

// ---- ElevenLabs text-to-speech models ----
// The API doesn't say which models apply phoneme rules (GET /v1/models has no such field), so the app keeps this list itself.
// Per the two newest ElevenLabs guides: v4, v4 Turbo, v3 and Flash v2 apply them; Flash v2.5 and Multilingual v2 skip them silently.

export type VoiceModelId = "eleven_v4" | "eleven_v4_turbo" | "eleven_v3" | "eleven_flash_v2" | "eleven_flash_v2_5" | "eleven_multilingual_v2";
export type VoiceModel = { id: VoiceModelId; name: string; short: string; appliesIpa: boolean };

export const VOICE_MODELS: VoiceModel[] = [
  { id: "eleven_v4", name: "Eleven v4", short: "v4", appliesIpa: true },
  { id: "eleven_v4_turbo", name: "Eleven v4 Turbo", short: "v4 Turbo", appliesIpa: true },
  { id: "eleven_v3", name: "Eleven v3", short: "v3", appliesIpa: true },
  { id: "eleven_flash_v2", name: "Flash v2", short: "Flash v2", appliesIpa: true },
  { id: "eleven_flash_v2_5", name: "Flash v2.5", short: "Flash v2.5", appliesIpa: false },
  { id: "eleven_multilingual_v2", name: "Multilingual v2", short: "Multilingual v2", appliesIpa: false },
];

export const voiceModel = (id: VoiceModelId) => VOICE_MODELS.find((m) => m.id === id) ?? VOICE_MODELS[0];

// Which of a person's fields a model will use for their name.
export type NameSource = "ipa" | "spelling" | "name";
export function nameSource(p: Pick<Person, "ipa" | "sayAs">, model: VoiceModel): NameSource {
  if (p.ipa.trim() && model.appliesIpa) return "ipa";
  if (p.sayAs.trim()) return "spelling";
  return "name";
}
export const SOURCE_LABEL: Record<NameSource, string> = { ipa: "IPA", spelling: "spelling", name: "name as written" };

export type Role = "Owner" | "Admin" | "Member";
export type Member = { id: string; name: string; email: string; role: Role; joinedAt: string; you?: boolean };
export type Invite = { id: string; role: Role; link: string; createdAt: string };

let counter = 0;
export const newId = (prefix = "id") => `${prefix}-${Date.now().toString(36)}-${(counter++).toString(36)}`;

const e = (value: string, extra: Partial<Entry> = {}): Entry => ({ id: newId("e"), value, ...extra });
const ph = (name: string): Photo => ({ id: newId("ph"), name });
const ago = (minutes: number) => new Date(Date.now() - minutes * 60_000).toISOString();
export const localDate = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
const daysAgo = (days: number) => localDate(new Date(Date.now() - days * 86_400_000));

export function emptyBusiness(): Client["business"] {
  return { nameInContent: [], phones: [], emails: [], websites: [], services: [], cities: [], offers: [] };
}
export function emptyBrand(): Client["brand"] {
  return { logos: [], colors: [], tagline: [] };
}

// ---- Mock ElevenLabs account ----

const preview = (id: string) => `https://storage.example/voices/${id}/preview.mp3`;

export const EL_VOICES: ElVoice[] = [
  { voice_id: "r7Qd2VwLk9Tz4HcN1pXa", name: "Dale Whitaker (Riverside Roofing)", category: "cloned", labels: { accent: "American", gender: "male", age: "middle aged" }, description: "Cloned from a phone recording", preview_url: preview("r7Qd2VwLk9Tz4HcN1pXa") },
  { voice_id: "m2Vb8YcQ0sLe5JtR7wKu", name: "Marco Ruiz (Ruiz HVAC)", category: "cloned", labels: { accent: "American", gender: "male", age: "young" }, description: null, preview_url: preview("m2Vb8YcQ0sLe5JtR7wKu") },
  { voice_id: "h5Nn1PzA7gXr3DkW9qEs", name: "Harlan", category: "premade", labels: { accent: "American", gender: "male", age: "middle aged" }, description: "Warm and steady", preview_url: preview("h5Nn1PzA7gXr3DkW9qEs") },
  { voice_id: "b9Ty4KmE2uQo6LcV0rFa", name: "Bea", category: "premade", labels: { accent: "American", gender: "female", age: "young" }, description: "Bright and upbeat", preview_url: preview("b9Ty4KmE2uQo6LcV0rFa") },
  { voice_id: "o3Wc7RjH5nZs1MyB8tLd", name: "Otto", category: "premade", labels: { accent: "British", gender: "male", age: "old" }, description: "Deep, slow narrator", preview_url: preview("o3Wc7RjH5nZs1MyB8tLd") },
  { voice_id: "g6Pe0XvS4kDa9NhJ2mQi", name: "Gruff contractor", category: "generated", labels: { gender: "male", age: "middle aged" }, description: "Designed from a text description", preview_url: preview("g6Pe0XvS4kDa9NhJ2mQi") },
  { voice_id: "s1Lu8FqB3wTn7GzK5cYo", name: "Southern storyteller", category: "professional", labels: { accent: "Southern US", gender: "male", age: "old" }, description: "Added from the Voice Library", preview_url: preview("s1Lu8FqB3wTn7GzK5cYo") },
];

// A protected Voice Library voice the clone outcome "matches a library voice" points to.
export const LIBRARY_MATCH: ElVoice = {
  voice_id: "L4bR9wQx2Zt7KmPa0sVe",
  name: "Ridge",
  category: "professional",
  labels: { accent: "American", gender: "male", age: "middle aged" },
  description: "Protected voice in the Voice Library",
  preview_url: preview("L4bR9wQx2Zt7KmPa0sVe"),
};

// Shaped like the fields of GET /v1/user/subscription the app reads.
export type ElSubscription = { tier: string; voice_slots_used: number; voice_limit: number; can_use_instant_voice_cloning: boolean };

export const EL_SUBSCRIPTION: ElSubscription = { tier: "Creator", voice_slots_used: 12, voice_limit: 30, can_use_instant_voice_cloning: true };

// ---- Seed data ----

const dale: Person = {
  id: "p-dale",
  name: "Dale Whitaker",
  title: "Owner",
  photos: [ph("dale-headshot.jpg"), ph("dale-on-roof.jpg"), ph("dale-with-truck.jpg")],
  voiceId: "r7Qd2VwLk9Tz4HcN1pXa",
  ipa: "deɪl ˈwɪtəkər",
  sayAs: "Dayl Whit-uh-ker",
};
const marisol: Person = { id: "p-marisol", name: "Marisol Vega", title: "Office manager", photos: [ph("marisol-front-desk.jpg")], voiceId: "b9Ty4KmE2uQo6LcV0rFa", ipa: "", sayAs: "Mah-ree-sole Vay-gah" };

function client(c: Omit<Client, "business" | "brand" | "voiceModel" | "tone"> & { voiceModel?: VoiceModelId; tone?: string; business?: Partial<Client["business"]>; brand?: Partial<Client["brand"]> }): Client {
  return { voiceModel: "eleven_v4", tone: "Calm, steady, confident", ...c, business: { ...emptyBusiness(), ...c.business }, brand: { ...emptyBrand(), ...c.brand } };
}

export function seedClients(): Client[] {
  return [
    client({
      id: "riverside-roofing",
      name: "Riverside Roofing",
      createdAt: daysAgo(7),
      updatedAt: ago(140),
      updatedBy: "Jordan Reyes",
      business: {
        nameInContent: [e("Riverside Roofing")],
        phones: [
          e("(555) 010-2231", { label: "Google" }),
          e("(555) 010-7788", { label: "Tracking line (CallSling)" }),
          e("(555) 010-4410", { label: "Facebook", unsure: { note: "Only two old posts list this number. It may be retired.", source: "Facebook page, posts from 2024" } }),
        ],
        emails: [e("hello@riverside-roofing.example")],
        websites: [e("riverside-roofing.example")],
        services: [e("Roof repair"), e("Full replacement"), e("Gutters"), e("Storm damage inspections")],
        cities: [e("Springfield"), e("Shelbyville", { unsure: { note: "The website lists it, the Google profile doesn't.", source: "Website footer" } }), e("Ogdenville")],
        offers: [e("Free roof inspection")],
      },
      brand: {
        logos: [e("riverside-logo-dark.png", { label: "Dark" }), e("riverside-logo-light.png", { label: "Light" })],
        colors: [e("#1E3A8A", { label: "Main" }), e("#F59E0B", { label: "Accent" })],
        tagline: [e("Roofs done right, the first time.")],
      },
      people: [
        dale,
        marisol,
        { id: "p-rivet", name: "Rivet the beaver", title: "Mascot", photos: [ph("rivet-front.png"), ph("rivet-waving.png"), ph("rivet-on-roof.png")], voiceId: "g6Pe0XvS4kDa9NhJ2mQi", ipa: "ˈrɪvɪt", sayAs: "" },
      ],
      objects: [
        { id: "o-cricket", name: "Roof cricket", photos: [ph("cricket-front.jpg"), ph("cricket-side.jpg"), ph("cricket-top.jpg")] },
        { id: "o-truck", name: "Company truck", photos: [ph("truck-side.jpg"), ph("truck-rear.jpg")] },
      ],
    }),
    client({
      id: "summit-pest-control",
      name: "Summit Pest Control",
      createdAt: daysAgo(5),
      updatedAt: ago(60 * 26),
      updatedBy: "Stefan",
      voiceModel: "eleven_multilingual_v2",
      business: {
        nameInContent: [e("Summit Pest Control")],
        websites: [e("summitpest.example")],
        services: [e("Termites"), e("Rodents"), e("Mosquito treatment")],
        cities: [e("Capital City")],
      },
      brand: { colors: [e("#14532D", { label: "Main" })] },
      people: [],
      objects: [],
    }),
    client({ id: "lakeview-plumbing", name: "Lakeview Plumbing", createdAt: daysAgo(0), updatedAt: ago(35), updatedBy: "Stefan", people: [], objects: [] }),
  ];
}

export function seedMembers(): Member[] {
  return [
    { id: "m-you", name: "Stefan", email: "stefan@agency.example", role: "Owner", joinedAt: "2026-11-01", you: true },
    { id: "m-priya", name: "Priya Nair", email: "priya@agency.example", role: "Admin", joinedAt: "2026-11-12" },
    { id: "m-jordan", name: "Jordan Reyes", email: "jordan@agency.example", role: "Member", joinedAt: "2026-11-19" },
  ];
}

// ---- Ready: only the name in content and one phone. Everything else is optional. ----

export function missingForReady(c: Client): string[] {
  const m: string[] = [];
  if (!c.business.nameInContent[0]?.value.trim()) m.push("name in content");
  if (!c.business.phones.some((p) => p.value.trim())) m.push("phone");
  return m;
}

export function toCheckCount(c: Client) {
  const all = [...Object.values(c.business), ...Object.values(c.brand)].flat();
  return all.filter((x) => x.unsure).length;
}

// "name in content and phone" -> "Needs the name in content and a phone"
export function missingSentence(missing: string[]) {
  const words = missing.map((m) => (m === "phone" ? "a phone number" : "the name in content"));
  return `Needs ${words.join(" and ")}`;
}

export type SectionKey = "business" | "brand" | "people" | "objects";
export const SECTIONS: { key: SectionKey; title: string; optional: boolean }[] = [
  { key: "business", title: "Business", optional: false },
  { key: "brand", title: "Brand", optional: true },
  { key: "people", title: "People", optional: true },
  { key: "objects", title: "Reference objects", optional: true },
];
