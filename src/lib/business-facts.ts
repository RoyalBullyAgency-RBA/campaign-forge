// A client's business facts as a save changes them: each one as the form takes it, so whatever a
// person can type in the Business card is saved as typed.
import { z } from "zod";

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

// Any address the form's email field takes, which the browser checks with HTML's own pattern: a
// narrower one here would refuse a save the form allowed, and keep the client from being saved.
const email = z
  .string()
  .trim()
  .pipe(z.union([z.literal(""), z.email({ pattern: z.regexes.html5Email }).max(FACT_LENGTH.email)]))
  .transform((typed) => (typed === "" ? null : typed));

/** The business facts a save changes: one it leaves out stays as it was saved. */
export const BUSINESS_CHANGES = z
  .object({
    businessName: fact(FACT_LENGTH.businessName),
    phone: fact(FACT_LENGTH.phone),
    email,
    website: fact(FACT_LENGTH.website),
    address: fact(FACT_LENGTH.address),
  })
  .partial();

export type BusinessChanges = z.input<typeof BUSINESS_CHANGES>;

/** A business fact, by the name the app gives it. */
export type FactKey = keyof typeof FACT_LENGTH;

/** Every business fact, in the order the Profile shows them. */
export const FACT_KEYS = [
  "businessName",
  "phone",
  "email",
  "website",
  "address",
] as const satisfies readonly FactKey[];

/** The longest a Not sure mark's note or source is, as the database holds it. */
export const DOUBT_LENGTH = 300;

/** What someone isn't sure of about a fact, and where it came from. Either may be blank. */
export type Doubt = { note: string; source: string };

/** The facts marked Not sure, at most one mark each. */
export type Doubts = Partial<Record<FactKey, Doubt>>;

/** Every fact marked Not sure, as a save sets them: a mark it leaves out is taken off. */
export const BUSINESS_DOUBTS = z.partialRecord(
  z.enum(FACT_KEYS),
  z.object({
    note: z.string().trim().max(DOUBT_LENGTH),
    source: z.string().trim().max(DOUBT_LENGTH),
  }),
);
