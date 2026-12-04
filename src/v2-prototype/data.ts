// PROTOTYPE, throwaway. Campaign Forge v2 mock: every client, person, voice and number here is made up, except John's
// Roofing: a real client, added 5 Dec 2026 to test with real people (internal only, never published).
// Nothing is saved or sent anywhere; reloading the page resets it. Phones use 555-01xx, the range kept for fiction,
// behind a real area code. Domains look real but were checked unregistered on 4 Dec 2026 (no DNS), so no link
// points at a real business; riversideroofing.com, for one, is a real company's.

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
  // Optional: the name typed the way it sounds ("dayl WIT-uh-ker"), set only when the voice says it wrong.
  // Sent as plain text in the name's place, so it works on every model. Real app: an alias rule in the client's dictionary.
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

// Contact facts only, one of each, until someone needs more (3 Dec). Services, offers, cities served and the like
// are left to each reel's copy, so nobody keeps lists that go stale.
export type BusinessKey = "nameInContent" | "phones" | "emails" | "websites" | "address";
export type BrandKey = "logos" | "colors";

export const BUSINESS_FIELDS: FieldDef<BusinessKey>[] = [
  { key: "nameInContent", label: "Business name", description: "Spelled exactly as content should write it.", required: true, single: true, placeholder: "Riverside Roofing", addLabel: "Add name" },
  { key: "phones", label: "Phone", description: "", required: true, single: true, placeholder: "(217) 555-0100", addLabel: "Add phone" },
  { key: "emails", label: "Email", description: "", single: true, placeholder: "office@yourbusiness.com", addLabel: "Add email" },
  { key: "websites", label: "Website", description: "", single: true, placeholder: "yourbusiness.com", addLabel: "Add website" },
  { key: "address", label: "Address", description: "", single: true, placeholder: "1200 River Rd, Springfield, IL 62701", addLabel: "Add address" },
];

export const BRAND_FIELDS: FieldDef<BrandKey>[] = [
  { key: "logos", label: "Logos", description: "One for light backgrounds, one for dark.", kind: "file", labelPlaceholder: "Light, dark…", addLabel: "Add logo" },
  { key: "colors", label: "Colors", description: "Each with its role.", kind: "color", placeholder: "#1E3A8A", labelPlaceholder: "Main, accent…", addLabel: "Add color" },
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
};

// ---- ElevenLabs text-to-speech models ----
// The API doesn't say which models apply phoneme rules (GET /v1/models has no such field), so the app keeps this list itself.
// Per the two newest ElevenLabs guides: v4, v4 Turbo, v3 and Flash v2 apply them; Flash v2.5 and Multilingual v2 skip them silently.
// Pronunciation is a respelling sent as text, which every model reads, so every model is offered (4 Dec). Before that it
// was IPA only and only the models that apply it were offered. Tested 3 Dec with the IPA for
// "banana" inline on a made-up word, checked by speech-to-text: v4, v4 Turbo and v3 said "banana"; Flash v2 said
// "Benin" and Multilingual v2 "Bay Nana". So Flash v2 is out too.

export type VoiceModelId = "eleven_v4" | "eleven_v4_turbo" | "eleven_v3" | "eleven_flash_v2" | "eleven_flash_v2_5" | "eleven_multilingual_v2";
export type VoiceModel = { id: VoiceModelId; name: string; short: string };

export const VOICE_MODELS: VoiceModel[] = [
  { id: "eleven_v4", name: "Eleven v4", short: "v4" },
  { id: "eleven_v4_turbo", name: "Eleven v4 Turbo", short: "v4 Turbo" },
  { id: "eleven_v3", name: "Eleven v3", short: "v3" },
  { id: "eleven_flash_v2", name: "Flash v2", short: "Flash v2" },
  { id: "eleven_flash_v2_5", name: "Flash v2.5", short: "Flash v2.5" },
  { id: "eleven_multilingual_v2", name: "Multilingual v2", short: "Multilingual v2" },
];

export const voiceModel = (id: VoiceModelId) => VOICE_MODELS.find((m) => m.id === id) ?? VOICE_MODELS[0];

export type Role = "Owner" | "Admin" | "Member";
export type Member = { id: string; name: string; email: string; role: Role; joinedAt: string; you?: boolean };
export type Invite = { id: string; role: Role; link: string; createdAt: string };

let counter = 0;
export const newId = (prefix = "id") => `${prefix}-${Date.now().toString(36)}-${(counter++).toString(36)}`;

const e = (value: string, extra: Partial<Entry> = {}): Entry => ({ id: newId("e"), value, ...extra });
// Riverside Roofing's photos and logos are real images, made up in ChatGPT on 3 Dec 2026 (public/v2-seed/riverside).
// Nobody in them is a real person.
const seed = (file: string): Photo => ({ id: newId("ph"), name: `${file}.jpg`, previewUrl: `/v2-seed/riverside/${file}.jpg` });
// John's Roofing's files, from johnsroofingdfw.com on 5 Dec 2026.
const johns = (file: string): Photo => ({ id: newId("ph"), name: file, previewUrl: `/v2-seed/johns/${file}` });
const ago = (minutes: number) => new Date(Date.now() - minutes * 60_000).toISOString();
export const localDate = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
const daysAgo = (days: number) => localDate(new Date(Date.now() - days * 86_400_000));

export function emptyBusiness(): Client["business"] {
  return { nameInContent: [], phones: [], emails: [], websites: [], address: [] };
}
export function emptyBrand(): Client["brand"] {
  return { logos: [], colors: [] };
}

// ---- Mock ElevenLabs account ----

const preview = (id: string) => `https://storage.example/voices/${id}/preview.mp3`;

// The made-up people use three of ElevenLabs' own stock voices, so they work against the real account too.
export const EL_VOICES: ElVoice[] = [
  { voice_id: "cjVigY5qzO86Huf0OWal", name: "Eric - Smooth, Trustworthy", category: "premade", labels: { accent: "american", gender: "male", age: "middle_aged" }, description: null, preview_url: null },
  { voice_id: "EXAVITQu4vr4xnSDxMaL", name: "Sarah - Mature, Reassuring, Confident", category: "premade", labels: { accent: "american", gender: "female", age: "young" }, description: null, preview_url: null },
  { voice_id: "N2lVS1w4EtoT3dr4eOWO", name: "Callum - Husky Trickster", category: "premade", labels: { accent: "american", gender: "male", age: "middle_aged" }, description: null, preview_url: null },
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
export type ElSubscription = { tier: string; voice_slots_used: number; voice_limit: number; can_use_instant_voice_cloning: boolean; character_count?: number; character_limit?: number };

export const EL_SUBSCRIPTION: ElSubscription = { tier: "Creator", voice_slots_used: 12, voice_limit: 30, can_use_instant_voice_cloning: true };

// ---- Seed data ----

const dale: Person = {
  id: "p-dale",
  name: "Dale Whitaker",
  title: "Owner",
  photos: [seed("dale-front"), seed("dale-three-quarter"), seed("dale-profile"), seed("dale-on-roof")],
  voiceId: "cjVigY5qzO86Huf0OWal",
  sayAs: "",
};
const marisol: Person = { id: "p-marisol", name: "Marisol Vega", title: "Office manager", photos: [seed("marisol-front"), seed("marisol-three-quarter"), seed("marisol-front-desk")], voiceId: "EXAVITQu4vr4xnSDxMaL", sayAs: "mar-ee-SOLE VAY-guh" };

function client(c: Omit<Client, "business" | "brand" | "voiceModel"> & { voiceModel?: VoiceModelId; business?: Partial<Client["business"]>; brand?: Partial<Client["brand"]> }): Client {
  return { voiceModel: "eleven_v4", ...c, business: { ...emptyBusiness(), ...c.business }, brand: { ...emptyBrand(), ...c.brand } };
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
        phones: [e("(217) 555-0148")],
        emails: [e("office@riversideroofingil.com")],
        websites: [e("riversideroofingil.com")],
        address: [e("1200 River Rd, Springfield, IL 62701")],
      },
      brand: {
        logos: [e("riverside-logo-light.jpg", { label: "Light", previewUrl: "/v2-seed/riverside/riverside-logo-light.jpg" }), e("riverside-logo-dark.jpg", { label: "Dark", previewUrl: "/v2-seed/riverside/riverside-logo-dark.jpg" })],
        colors: [e("#1E3A8A", { label: "Main" }), e("#F59E0B", { label: "Accent" })],
      },
      people: [
        dale,
        marisol,
        { id: "p-rivet", name: "Rivet the beaver", title: "Mascot", photos: [seed("rivet-front"), seed("rivet-waving"), seed("rivet-on-roof")], voiceId: "N2lVS1w4EtoT3dr4eOWO", sayAs: "" },
      ],
      objects: [
        { id: "o-cricket", name: "Roof cricket", photos: [seed("cricket-front"), seed("cricket-side")] },
        { id: "o-truck", name: "Company truck", photos: [seed("truck-side"), seed("truck-rear")] },
      ],
    }),
    // Real, from royal-bully-ops .scratch/client-source-of-truth/johns-roofing.md (22 Nov) and johnsroofingdfw.com (5 Dec).
    client({
      id: "johns-roofing",
      name: "John's Roofing",
      createdAt: daysAgo(0),
      updatedAt: ago(1),
      updatedBy: "Stefan",
      business: {
        nameInContent: [e("John's Roofing")],
        phones: [
          e("(469) 547-5435", {
            unsure: {
              note: "The call-or-text line on the site and Facebook. Google, BBB and Yelp show John's own cell instead, which must never be published (Michael, 16 Oct).",
              source: "johnsroofingdfw.com; client-source-of-truth row 7–8",
            },
          }),
        ],
        emails: [e("outreach@johnsroofingdfw.com")],
        websites: [e("johnsroofingdfw.com")],
        address: [
          e("McKinney, TX", {
            unsure: { note: "A service-area business: say \"based in McKinney, TX\", never a street and never Fate. Facebook, Yelp and BBB each show a different street.", source: "AI-CONTENT-RULES.md §2; client-source-of-truth row 10" },
          }),
        ],
      },
      brand: {
        logos: [e("johns-roofing-logo-3.png", { label: "Light and dark", previewUrl: "/v2-seed/johns/johns-logo.png" })],
        colors: [
          e("#0C1F3A", { label: "Main", unsure: { note: "Navy from the website's colors (taken from the truck wrap), not given by the client.", source: "Site styles.css" } }),
          e("#FA6E1D", { label: "Accent", unsure: { note: "Safety orange from the website's colors, not given by the client.", source: "Site styles.css" } }),
        ],
      },
      // Stock ElevenLabs voices until they're cloned: Eric for John, Sarah for Jennifer.
      people: [
        { id: "p-john", name: "John Hernandez", title: "Owner", photos: [johns("john-front.png")], voiceId: "cjVigY5qzO86Huf0OWal", sayAs: "" },
        { id: "p-jennifer", name: "Jennifer Hernandez", title: "Co-owner", photos: [johns("jennifer-front.png")], voiceId: "EXAVITQu4vr4xnSDxMaL", sayAs: "" },
      ],
      objects: [],
    }),
    client({
      id: "summit-pest-control",
      name: "Summit Pest Control",
      createdAt: daysAgo(5),
      updatedAt: ago(60 * 26),
      updatedBy: "Stefan",
      business: {
        nameInContent: [e("Summit Pest Control")],
        websites: [e("summitpestcontrolil.com")],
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
    { id: "m-you", name: "Stefan", email: "stefan@tallgrassmarketingco.com", role: "Owner", joinedAt: "2026-11-01", you: true },
    { id: "m-priya", name: "Priya Nair", email: "priya@tallgrassmarketingco.com", role: "Admin", joinedAt: "2026-11-12" },
    { id: "m-jordan", name: "Jordan Reyes", email: "jordan@tallgrassmarketingco.com", role: "Member", joinedAt: "2026-11-19" },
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
