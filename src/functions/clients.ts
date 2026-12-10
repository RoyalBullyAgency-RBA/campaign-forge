// The agency's clients: adding one by its name, every client for the frame and the agency's
// pages, one client's profile and saving its business facts and which of them are Not sure, which
// anyone on the team does, and
// its Settings: renaming it, picking its voice model and deleting it, which only an Owner or Admin
// does. The database holds who may (supabase/migrations/).
import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";

import type { Database } from "@/database.types";
import { now } from "@/lib/clock";
import { failure, success, type Result } from "@/lib/result";
import { everyRow, maybe, must } from "@/server/db";
import { someone } from "@/server/session";

/** The longest a client's name is, as the database holds it. */
export const CLIENT_NAME_LENGTH = 80;

const CLIENT_NAME = z.string().trim().min(1).max(CLIENT_NAME_LENGTH);

/** What a save made over a version someone else has already saved over is told. */
const SAVED_FIRST = "Someone else saved this client first. Reload the page to see their changes.";

/** The longest each business fact is, as the database holds it. */
export const FACT_LENGTH = {
  businessName: 200,
  phone: 40,
  email: 200,
  website: 200,
  address: 300,
} as const;

/** A business fact, by the name the app gives it. */
export type FactKey = keyof typeof FACT_LENGTH;

/** Every business fact, in the order the Profile shows them. */
export const FACT_KEYS = ["businessName", "phone", "email", "website", "address"] as const;

/** The column each business fact is held in, which is also how its mark is held. */
const COLUMN = {
  businessName: "business_name",
  phone: "phone",
  email: "email",
  website: "website",
  address: "address",
} as const satisfies Record<FactKey, string>;

/** The longest a Not sure mark's note or source is, as the database holds it. */
export const DOUBT_LENGTH = 300;

/** What someone isn't sure of about a fact, and where it came from. Either may be blank. */
export type Doubt = { note: string; source: string };

/** A fact marked Not sure. */
export type FactDoubt = Doubt & { fact: FactKey };

/** The facts marked Not sure, at most one mark each. */
export type Doubts = Partial<Record<FactKey, Doubt>>;

const DOUBT = z.object({ note: z.string(), source: z.string() });

/** The marks as the database holds them, keyed by column, in the Profile's order of the facts. */
const heldDoubts = (held: unknown): FactDoubt[] => {
  const byColumn = z.record(z.string(), DOUBT).parse(held);
  return FACT_KEYS.flatMap((fact) => {
    const doubt = byColumn[COLUMN[fact]];
    return doubt ? [{ fact, ...doubt }] : [];
  });
};

/** A client as the switcher and the agency's pages list it. */
export type ClientSummary = {
  id: string;
  name: string;
  businessName: string | null;
  phone: string | null;
  /** Its facts marked Not sure, in the Profile's order. */
  doubts: FactDoubt[];
  addedAt: string;
  editedAt: string;
  /** Who last edited it, or null once they've left the team. */
  editedBy: string | null;
};

/** Every client, and the time it was read at, which "just now" and "2 hours ago" count from. */
export type ClientList = { readAt: string; clients: ClientSummary[] };

/** The ElevenLabs model every voice-over and Hear it for a client uses. */
export type VoiceModel = Database["public"]["Enums"]["voice_model"];

/** Every voice model, as a client's Settings offers them. */
export const VOICE_MODELS: readonly VoiceModel[] = ["eleven_v4", "eleven_v4_turbo", "eleven_v3"];

/** A client as their Profile and Settings show them. */
export type ClientProfile = ClientSummary & {
  email: string | null;
  website: string | null;
  address: string | null;
  voiceModel: VoiceModel;
  version: number;
};

type SummaryRow = {
  id: string;
  name: string;
  business_name: string | null;
  phone: string | null;
  doubts: unknown;
  added_at: string;
  edited_at: string;
  edited_by_name: string | null;
};

const SUMMARY = "id, name, business_name, phone, doubts, added_at, edited_at, edited_by_name";

const summary = (row: SummaryRow): ClientSummary => ({
  id: row.id,
  name: row.name,
  businessName: row.business_name,
  phone: row.phone,
  doubts: heldDoubts(row.doubts),
  addedAt: row.added_at,
  editedAt: row.edited_at,
  editedBy: row.edited_by_name,
});

export const clientList = createServerFn({ method: "GET" }).handler(
  async (): Promise<ClientList> => {
    const person = await someone();
    const rows = await everyRow(() =>
      person.db.from("clients").select(SUMMARY, { count: "exact" }).order("name").order("id"),
    );
    return { readAt: now().toISOString(), clients: rows.map(summary) };
  },
);

/** One client's Profile, and the time it was read at. */
export type ProfilePage = { readAt: string; client: ClientProfile };

// Any text: an address with no such client is told it doesn't exist, as a mistyped one is.
const CLIENT_ID = z.object({ id: z.string() });

export const clientProfile = createServerFn({ method: "GET" })
  .validator(CLIENT_ID)
  .handler(async ({ data }): Promise<ProfilePage | null> => {
    if (!z.uuid().safeParse(data.id).success) return null;
    const person = await someone();
    const row = maybe(
      await person.db
        .from("clients")
        .select(`${SUMMARY}, email, website, address, voice_model, version`)
        .eq("id", data.id)
        .maybeSingle(),
    );
    if (!row) return null;
    return {
      readAt: now().toISOString(),
      client: {
        ...summary(row),
        email: row.email,
        website: row.website,
        address: row.address,
        voiceModel: row.voice_model,
        version: row.version,
      },
    };
  });

export const addClient = createServerFn({ method: "POST" })
  .validator(z.object({ name: CLIENT_NAME }))
  .handler(async ({ data }): Promise<string> => {
    const person = await someone();
    const added = must(
      await person.db.from("clients").insert({ name: data.name }).select("id").single(),
    );
    return added.id;
  });

/** A fact as typed: blank is taken away, and the rest is held without the spaces around it. */
const fact = (longest: number) =>
  z
    .string()
    .trim()
    .max(longest)
    .transform((typed) => (typed === "" ? null : typed));

const email = z
  .string()
  .trim()
  .pipe(z.union([z.literal(""), z.email().max(FACT_LENGTH.email)]))
  .transform((typed) => (typed === "" ? null : typed));

export const saveBusiness = createServerFn({ method: "POST" })
  .validator(
    z.object({
      id: z.uuid(),
      version: z.number().int(),
      businessName: fact(FACT_LENGTH.businessName),
      phone: fact(FACT_LENGTH.phone),
      email,
      website: fact(FACT_LENGTH.website),
      address: fact(FACT_LENGTH.address),
      doubts: z.partialRecord(
        z.enum(FACT_KEYS),
        z.object({
          note: z.string().trim().max(DOUBT_LENGTH),
          source: z.string().trim().max(DOUBT_LENGTH),
        }),
      ),
    }),
  )
  .handler(async ({ data }): Promise<Result<null>> => {
    const person = await someone();
    // A fact saved blank takes its mark away with it: only a fact the client has is in doubt.
    const doubts: Partial<Record<(typeof COLUMN)[FactKey], Doubt>> = {};
    for (const fact of FACT_KEYS) {
      const doubt = data.doubts[fact];
      if (doubt && data[fact] !== null) doubts[COLUMN[fact]] = doubt;
    }
    const saved = maybe(
      await person.db
        .from("clients")
        .update({
          business_name: data.businessName,
          phone: data.phone,
          email: data.email,
          website: data.website,
          address: data.address,
          doubts,
          version: data.version + 1,
        })
        .eq("id", data.id)
        .eq("version", data.version)
        .select("id")
        .maybeSingle(),
    );
    if (!saved) return failure(SAVED_FIRST);
    return success(null);
  });

export const renameClient = createServerFn({ method: "POST" })
  .validator(z.object({ id: z.uuid(), version: z.number().int(), name: CLIENT_NAME }))
  .handler(async ({ data }): Promise<Result<null>> => {
    const person = await someone();
    const saved = maybe(
      await person.db
        .from("clients")
        .update({ name: data.name, version: data.version + 1 })
        .eq("id", data.id)
        .eq("version", data.version)
        .select("id")
        .maybeSingle(),
    );
    if (!saved) return failure(SAVED_FIRST);
    return success(null);
  });

export const pickVoiceModel = createServerFn({ method: "POST" })
  .validator(
    z.object({ id: z.uuid(), version: z.number().int(), voiceModel: z.enum(VOICE_MODELS) }),
  )
  .handler(async ({ data }): Promise<Result<null>> => {
    const person = await someone();
    const saved = maybe(
      await person.db
        .from("clients")
        .update({ voice_model: data.voiceModel, version: data.version + 1 })
        .eq("id", data.id)
        .eq("version", data.version)
        .select("id")
        .maybeSingle(),
    );
    if (!saved) return failure(SAVED_FIRST);
    return success(null);
  });

export const deleteClient = createServerFn({ method: "POST" })
  .validator(z.object({ id: z.uuid() }))
  .handler(async ({ data }): Promise<Result<null>> => {
    const person = await someone();
    const gone = maybe(
      await person.db.from("clients").delete().eq("id", data.id).select("id").maybeSingle(),
    );
    if (gone) return success(null);
    // Row level security deletes nothing for a Member, as it finds nothing once a client is gone.
    if (!must(await person.db.rpc("runs_clients"))) {
      return failure("Only an owner or admin can delete a client.");
    }
    return failure("Someone else deleted this client first.");
  });
