// Clients of the local database (bunx supabase start), signed in as the seeded team.
import { createClient } from "@supabase/supabase-js";
import { readFileSync } from "node:fs";
import { parseEnv } from "node:util";

import type { Database } from "@/data/database.types";

// Read from the file itself: Vitest has already put production's values from .env in process.env.
const env = parseEnv(readFileSync(".env.local-db", "utf8"));
const url = env["VITE_SUPABASE_URL"] ?? "";
const key = env["VITE_SUPABASE_PUBLISHABLE_KEY"] ?? "";
if (!/^http:\/\/(127\.0\.0\.1|localhost):/.test(url)) {
  throw new Error(`Database tests run only against the local database, not ${url}`);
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
