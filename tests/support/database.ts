// This run's own database, for tests: its address and keys, and users to act as. The check and
// scripts/test.ts start it and set these; nothing here reaches production's.
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { createHmac, randomUUID } from "node:crypto";

import type { Database } from "@/database.types";

export type Db = SupabaseClient<Database>;

export function given(name: string): string {
  const value = process.env[name];
  if (!value) {
    throw new Error(
      `${name} isn't set. Database tests run against a database of their own, which the check starts: node scripts/check.ts, or node scripts/test.ts <file> <junit report> for one file.`,
    );
  }
  return value;
}

export const local = () => {
  const url = given("LOCAL_SUPABASE_URL");
  if (!/^http:\/\/(127\.0\.0\.1|localhost):\d+$/.test(url)) {
    throw new Error(`Tests use this machine's own database, not ${url}.`);
  }
  return {
    url,
    publishableKey: given("LOCAL_SUPABASE_PUBLISHABLE_KEY"),
    secretKey: given("LOCAL_SUPABASE_SECRET_KEY"),
    anonKey: given("LOCAL_SUPABASE_ANON_KEY"),
  };
};

/** The local stack's published demo secret, which every Supabase CLI stack signs its keys with. */
const DEMO_SECRET = "super-secret-jwt-token-with-at-least-32-characters-long";

const base64url = (text: string | Buffer) => Buffer.from(text).toString("base64url");

/** A token signed with `secret`, as the auth server would sign it. */
export function signed(claims: Record<string, string>, secret = DEMO_SECRET): string {
  const head = `${base64url(JSON.stringify({ alg: "HS256", typ: "JWT" }))}.${base64url(JSON.stringify(claims))}`;
  return `${head}.${createHmac("sha256", secret).update(head).digest("base64url")}`;
}

/** Fails loudly if this stack doesn't sign with the demo secret, so a token signed here would be refused. */
function signsWithDemoSecret(anonKey: string) {
  const [header = "", payload = "", signature = ""] = anonKey.split(".");
  const expected = createHmac("sha256", DEMO_SECRET).update(`${header}.${payload}`).digest();
  if (!expected.equals(Buffer.from(signature, "base64url"))) {
    throw new Error(
      "The local stack no longer signs its keys with the published demo secret, so tests/support/database.ts can't make tokens for its users. Read the stack's JWT secret from `supabase status` and use that.",
    );
  }
}

export type TestUser = { id: string; email: string; token: string; db: Db };

/**
 * A user of the test's own, and a client acting as them, so row level security applies as it
 * does in production. One call to the auth server makes the user; the token is signed here, with
 * no expiry, so no test queues to sign in and none reads the clock.
 */
export async function newUser(): Promise<TestUser> {
  const { url, publishableKey, secretKey, anonKey } = local();
  signsWithDemoSecret(anonKey);
  const admin = createClient<Database>(url, secretKey, { auth: { persistSession: false } });
  const email = `${randomUUID()}@test.local`;
  const made = await admin.auth.admin.createUser({ email, email_confirm: true });
  if (made.error) throw new Error(made.error.message);
  const id = made.data.user.id;
  const token = signed({
    sub: id,
    email,
    role: "authenticated",
    aud: "authenticated",
    iss: "supabase-demo",
  });
  const db = createClient<Database>(url, publishableKey, {
    auth: { persistSession: false, autoRefreshToken: false },
    global: { headers: { Authorization: `Bearer ${token}` } },
  });
  return { id, email, token, db };
}
