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
