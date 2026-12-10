// The agency's clients: adding one by its name, every client for the frame and the agency's
// pages, and one client's profile and saving its business facts. Anyone on the team does each;
// the database holds who may (supabase/migrations/).
import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";

import { now } from "@/lib/clock";
import { failure, success, type Result } from "@/lib/result";
import { everyRow, maybe, must } from "@/server/db";
import { someone } from "@/server/session";

/** The longest a client's name is, as the database holds it. */
export const CLIENT_NAME_LENGTH = 80;

/** A client as the switcher and the agency's pages list it. */
export type ClientSummary = {
  id: string;
  name: string;
  businessName: string | null;
  phone: string | null;
  addedAt: string;
  editedAt: string;
  /** Who last edited it, or null once they've left the team. */
  editedBy: string | null;
};

/** Every client, and the time it was read at, which "just now" and "2 hours ago" count from. */
export type ClientList = { readAt: string; clients: ClientSummary[] };

/** A client as their Profile shows them. */
export type ClientProfile = ClientSummary & {
  email: string | null;
  website: string | null;
  address: string | null;
  version: number;
};

type SummaryRow = {
  id: string;
  name: string;
  business_name: string | null;
  phone: string | null;
  added_at: string;
  edited_at: string;
  edited_by_name: string | null;
};

const SUMMARY = "id, name, business_name, phone, added_at, edited_at, edited_by_name";

const summary = (row: SummaryRow): ClientSummary => ({
  id: row.id,
  name: row.name,
  businessName: row.business_name,
  phone: row.phone,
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
        .select(`${SUMMARY}, email, website, address, version`)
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
        version: row.version,
      },
    };
  });

export const addClient = createServerFn({ method: "POST" })
  .validator(z.object({ name: z.string().trim().min(1).max(CLIENT_NAME_LENGTH) }))
  .handler(async ({ data }): Promise<string> => {
    const person = await someone();
    const added = must(
      await person.db.from("clients").insert({ name: data.name }).select("id").single(),
    );
    return added.id;
  });

/** The longest each business fact is, as the database holds it. */
export const FACT_LENGTH = {
  businessName: 200,
  phone: 40,
  email: 200,
  website: 200,
  address: 300,
} as const;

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
    }),
  )
  .handler(async ({ data }): Promise<Result<null>> => {
    const person = await someone();
    const saved = maybe(
      await person.db
        .from("clients")
        .update({
          business_name: data.businessName,
          phone: data.phone,
          email: data.email,
          website: data.website,
          address: data.address,
          version: data.version + 1,
        })
        .eq("id", data.id)
        .eq("version", data.version)
        .select("id")
        .maybeSingle(),
    );
    if (!saved) {
      return failure("Someone else saved this client first. Reload the page to see their changes.");
    }
    return success(null);
  });
