// Clients of this run's own database, signed in as the team in supabase/rows.
import { createClient } from "@supabase/supabase-js";

import type { Database } from "@/data/database.types";

// Never VITE_SUPABASE_URL: that one is production's, from .env.
const url = process.env["LOCAL_SUPABASE_URL"] ?? "";
const key = process.env["LOCAL_SUPABASE_KEY"] ?? "";
if (!/^http:\/\/(127\.0\.0\.1|localhost):/.test(url)) {
  throw new Error(
    `Database tests run against a database of their own, which the check starts: node scripts/check.ts, or node scripts/test.ts <file> <junit> for one file. LOCAL_SUPABASE_URL is "${url}".`,
  );
}

export type Who = "owner" | "admin" | "member" | "outsider";

export function anon() {
  return createClient<Database>(url, key, { auth: { persistSession: false } });
}

export async function as(who: Who) {
  const db = anon();
  const { error } = await db.auth.signInWithPassword({
    email: `${who}@campaign-forge.test`,
    password: "password123",
  });
  if (error) throw new Error(`Sign-in as ${who} failed: ${error.message}. Is supabase running?`);
  return db;
}

/** A brand-new account that signed up but was never invited. */
export async function stranger() {
  const db = anon();
  const email = `stranger-${crypto.randomUUID()}@campaign-forge.test`;
  const { error } = await db.auth.signUp({ email, password: "password123" });
  if (error) throw new Error(error.message);
  return db;
}

export const unique = (name: string) => `${name} ${crypto.randomUUID().slice(0, 8)}`;
