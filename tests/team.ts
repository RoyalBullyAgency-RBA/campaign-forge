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

/**
 * The link the auth server sends to the new address of an email change this account asked for,
 * landing on `landing`. The stack sends no email, so none reaches anyone: the auth server's admin
 * API makes the same link, in place of the one it would have sent. Fails when the account hasn't
 * asked to change to `to`, so a journey can't pass on a change the app never asked for.
 */
export async function linkToNewEmail(account: Account, to: string, landing: string) {
  const auth = admin().auth.admin;
  const held = await auth.getUserById(account.id);
  if (held.error) throw new Error(held.error.message);
  if (held.data.user.new_email !== to) {
    throw new Error(`${account.email} hasn't asked to change to ${to}.`);
  }
  const made = await auth.generateLink({
    type: "email_change_new",
    email: account.email,
    newEmail: to,
    options: { redirectTo: landing },
  });
  if (made.error) throw new Error(made.error.message);
  return made.data.properties.action_link;
}
