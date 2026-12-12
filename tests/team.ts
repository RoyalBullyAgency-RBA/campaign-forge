// Putting a test's own accounts on the team, as the first Owner's is put on it outside the app,
// and making accounts that sign in with a password, as a person does on the sign-in page.
import { createClient, type Session } from "@supabase/supabase-js";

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

/**
 * An account of the test's own that signs in with this password, on the team or not. Its address
 * is the first one free for the name: "priya.nair@test.local", then "priya.nair.2@test.local". A
 * journey starts from the run's first database (tests/e2e/fixtures.ts), so it gets the same
 * address on every run; database tests share theirs, so each still gets an address of its own.
 */
export async function newAccount(called = "Someone", password?: string): Promise<Account> {
  const name = called.toLowerCase().replaceAll(/[^a-z0-9]+/g, ".");
  for (let tried = 1; ; tried += 1) {
    const email = `${name}${tried === 1 ? "" : `.${tried}`}@test.local`;
    const given = password ?? `pw-${email}`;
    const made = await admin().auth.admin.createUser({
      email,
      password: given,
      email_confirm: true,
    });
    if (made.error?.code === "email_exists") continue;
    if (made.error) throw new Error(made.error.message);
    return { id: made.data.user.id, email, password: given };
  }
}

/** An account of the test's own on the team, with this name and role. */
export async function newTeammate(name: string, role: Role, password?: string): Promise<Account> {
  const account = await newAccount(name, password);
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

/**
 * Whether the auth server has an account with this address: it makes a reset link only for one.
 * The link is made, not sent, so the mailbox stays as it was.
 */
export async function accountWith(email: string): Promise<boolean> {
  const { error } = await admin().auth.admin.generateLink({ type: "recovery", email });
  if (error?.code === "user_not_found") return false;
  if (error) throw new Error(error.message);
  return true;
}

/** A session from signing in with this account's password, as the sign-in page starts one. */
export async function sessionOf(account: Account): Promise<Session> {
  const { url, publishableKey } = local();
  const auth = createClient<Database>(url, publishableKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  }).auth;
  const { data, error } = await auth.signInWithPassword(account);
  if (error) throw new Error(error.message);
  return data.session;
}
