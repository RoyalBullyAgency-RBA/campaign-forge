// Putting a test's own accounts on the team, as the first Owner's is put on it outside the app,
// and making accounts that sign in with a password, as a person does on the sign-in page.
import { createClient } from "@supabase/supabase-js";
import { randomUUID } from "node:crypto";

import type { Database } from "@/database.types";

import { local } from "./support/database";

export type Role = Database["public"]["Enums"]["team_role"];

/** A client that skips row level security, for setting a test's world up. Never the app's. */
function admin() {
  const { url, secretKey } = local();
  return createClient<Database>(url, secretKey, { auth: { persistSession: false } });
}

/** Puts this account on the team, with this name and role. */
export async function onTeam(userId: string, name: string, role: Role): Promise<void> {
  const { error } = await admin().from("teammates").insert({ user_id: userId, name, role });
  if (error) throw new Error(error.message);
}

export type Account = { id: string; email: string; password: string };

/** An account of the test's own that signs in with this password, on the team or not. */
export async function newAccount(password = `pw-${randomUUID()}`): Promise<Account> {
  const email = `${randomUUID()}@test.local`;
  const made = await admin().auth.admin.createUser({ email, password, email_confirm: true });
  if (made.error) throw new Error(made.error.message);
  return { id: made.data.user.id, email, password };
}

/** An account of the test's own on the team, with this name and role. */
export async function newTeammate(name: string, role: Role, password?: string): Promise<Account> {
  const account = await newAccount(password);
  await onTeam(account.id, name, role);
  return account;
}

/** Gives this teammate another role, as another teammate's save does: their version moves on. */
export async function changedRole(account: Account, role: Role): Promise<void> {
  const db = admin();
  const read = await db.from("teammates").select("version").eq("user_id", account.id).single();
  if (read.error) throw new Error(read.error.message);
  const { error } = await db
    .from("teammates")
    .update({ role, version: read.data.version + 1 })
    .eq("user_id", account.id);
  if (error) throw new Error(error.message);
}
