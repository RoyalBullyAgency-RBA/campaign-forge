// Who is signed in. The auth server's session lives in two cookies the page's own scripts can't
// read: the access token, which acts as the person on the database, and the refresh token, which
// gets a new access token once that one is refused. Only the server reads or sets them.
import {
  deleteCookie,
  getCookie,
  getRequestProtocol,
  setCookie,
} from "@tanstack/react-start/server";

import { dbAs, type Db } from "./db";
import { serverEnv } from "./env";

const ACCESS = "cc-access";
const REFRESH = "cc-refresh";

/**
 * The session a password reset link gave, until a new password is saved with it. It signs nobody
 * in: the app's session is the two cookies above. The browser keeps it until it closes, never on
 * disk, and the page's own scripts can't read it.
 */
const RECOVERY_ACCESS = "cc-recovery-access";
const RECOVERY_REFRESH = "cc-recovery-refresh";

/** How long the browser keeps the cookies, in seconds: the most a browser allows. */
const KEPT = 400 * 24 * 60 * 60;

/** A session the auth server gave: what the cookies hold. */
export type Tokens = { access_token: string; refresh_token: string };

/**
 * Someone signed in, and a database client acting as them. `newEmail` is the address they asked
 * to change to, until they open the link sent to it; their session is what the cookies hold.
 */
export type Person = {
  id: string;
  email: string;
  newEmail: string | null;
  db: Db;
  session: Tokens;
};

type User = { id: string; email?: string | undefined; new_email?: string | undefined };

const person = (user: User, session: Tokens): Person => ({
  id: user.id,
  email: user.email ?? "",
  newEmail: user.new_email ?? null,
  db: dbAs(session.access_token),
  session,
});

/** What the auth server answers a call with when it fails. */
type AuthFailure = { message: string; status?: number | undefined; code?: string | undefined };

/**
 * Whether the auth server turned this request down, as it does a wrong password or a token that's
 * expired or signed out, rather than failing to answer it. Only a refusal means "not signed in".
 */
export const refused = (failure: AuthFailure): boolean =>
  failure.status !== undefined && failure.status >= 400 && failure.status < 500;

/** A client for the auth server before anyone is signed in, as the browser's would be. */
export const nobody = (): Db => dbAs(serverEnv().SUPABASE_PUBLISHABLE_KEY);

function keep(tokens: Tokens) {
  const options = { ...cookieOptions(), maxAge: KEPT };
  setCookie(ACCESS, tokens.access_token, options);
  setCookie(REFRESH, tokens.refresh_token, options);
}

function cookieOptions() {
  return {
    httpOnly: true,
    sameSite: "lax",
    path: "/",
    secure: getRequestProtocol({ xForwardedProto: true }) === "https",
  } satisfies Parameters<typeof setCookie>[2];
}

function forget() {
  deleteCookie(ACCESS, { path: "/" });
  deleteCookie(REFRESH, { path: "/" });
}

/** Starts the session the auth server gave at sign-in. */
export const startSession = keep;

/** Who holds this request's session, or null when nobody does, or it's ended. */
export async function signedIn(): Promise<Person | null> {
  const access = getCookie(ACCESS);
  if (access) {
    const { data, error } = await dbAs(access).auth.getUser(access);
    if (!error) {
      return person(data.user, { access_token: access, refresh_token: getCookie(REFRESH) ?? "" });
    }
    if (!refused(error)) throw new Error(error.message);
  }
  const refresh = getCookie(REFRESH);
  if (!refresh) {
    forget();
    return null;
  }
  const { data, error } = await nobody().auth.refreshSession({ refresh_token: refresh });
  if (error && !refused(error)) throw new Error(error.message);
  if (error || !data.session || !data.user) {
    forget();
    return null;
  }
  keep(data.session);
  return person(data.user, data.session);
}

/** Whoever holds this request's session. Throws when nobody does, so the page asks them to sign in again. */
export async function someone(): Promise<Person> {
  const person = await signedIn();
  if (!person) throw new Error("You're signed out. Sign in again.");
  return person;
}

/**
 * The auth server's client acting as this person, for a change to their own account that only
 * they may ask for. Their session stays as it was: the access token is the one just checked, so
 * nothing is refreshed.
 */
export async function ownAccount(who: Person): Promise<Db["auth"]> {
  const auth = nobody().auth;
  const { error } = await auth.setSession(who.session);
  if (error) throw new Error(error.message);
  return auth;
}

/** Ends this request's session, on the auth server and in the browser. */
export async function endSession(): Promise<void> {
  const access = getCookie(ACCESS);
  forget();
  if (!access) return;
  const { error } = await nobody().auth.admin.signOut(access, "local");
  // A session the auth server already refuses is ended as it is.
  if (error && !refused(error)) throw new Error(error.message);
}

/** How the auth server says a session began: from a link it emailed, or a password, and so on. */
type Claims = { amr?: ({ method: string } | string)[] | undefined };

/**
 * Whether these claims are of a session the auth server began from a link it emailed, as a
 * password reset link's is, rather than from a password.
 */
export const fromEmailedLink = (claims: Claims): boolean =>
  (claims.amr ?? []).some((entry) => {
    const method = typeof entry === "string" ? entry : entry.method;
    return method === "otp" || method === "recovery";
  });

/**
 * Holds the session a password reset link gave, once the auth server confirms it is one: a
 * session from a password, or a token it didn't sign, is refused. Nobody is signed in by it.
 */
export async function holdRecovery(tokens: Tokens): Promise<boolean> {
  // Whatever link this browser held before is let go of, whether this one works or not.
  dropRecovery();
  const auth = nobody().auth;
  // The auth server itself answers whether it still takes the token: a signature alone doesn't
  // say whether the session was ended.
  const user = await auth.getUser(tokens.access_token);
  if (user.error) {
    if (refused(user.error)) return false;
    throw new Error(user.error.message);
  }
  const { data, error } = await auth.getClaims(tokens.access_token);
  if (error) throw new Error(error.message);
  if (!data || !fromEmailedLink(data.claims)) return false;
  keepRecovery(tokens);
  return true;
}

function keepRecovery(tokens: Tokens) {
  setCookie(RECOVERY_ACCESS, tokens.access_token, cookieOptions());
  setCookie(RECOVERY_REFRESH, tokens.refresh_token, cookieOptions());
}

/** Lets go of the reset link's session this browser holds, if it holds one. */
export function dropRecovery() {
  deleteCookie(RECOVERY_ACCESS, { path: "/" });
  deleteCookie(RECOVERY_REFRESH, { path: "/" });
}

/**
 * The auth server's client acting as the account whose reset link this browser opened, or null
 * when it opened none, or the auth server no longer takes that session. Only this session, never
 * the one the app's cookies hold, may set that account's password.
 */
async function recovering(): Promise<Db["auth"] | null> {
  const access = getCookie(RECOVERY_ACCESS);
  const refresh = getCookie(RECOVERY_REFRESH);
  if (!access || !refresh) {
    dropRecovery();
    return null;
  }
  const auth = nobody().auth;
  const { data, error } = await auth.setSession({ access_token: access, refresh_token: refresh });
  if (error) {
    if (!refused(error)) throw new Error(error.message);
    dropRecovery();
    return null;
  }
  // An access token that had run out was swapped for a new one, and the refresh token with it.
  if (data.session && data.session.access_token !== access) keepRecovery(data.session);
  return auth;
}

/** Whether this browser holds a reset link's session the auth server still takes. */
export async function recoveryHeld(): Promise<boolean> {
  return (await recovering()) !== null;
}

/** What saving a new password with a reset link's session came to. */
export type Reset =
  { saved: true } | { saved: false; linkGone: true } | { saved: false; refusal: string };

/**
 * Sets the password of the account whose reset link this browser opened, then signs this browser
 * in as that account, ending whatever session it held before, whoever's it was.
 */
export async function resetPassword(password: string): Promise<Reset> {
  const auth = await recovering();
  if (!auth) return { saved: false, linkGone: true };
  const changed = await auth.updateUser({ password });
  if (changed.error) {
    if (refused(changed.error)) return { saved: false, refusal: changed.error.message };
    throw new Error(changed.error.message);
  }
  const { data, error } = await auth.getSession();
  if (error) throw new Error(error.message);
  if (!data.session) throw new Error("The auth server gave no session after the new password.");
  dropRecovery();
  await endSession();
  keep(data.session);
  return { saved: true };
}
