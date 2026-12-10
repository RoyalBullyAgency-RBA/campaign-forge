// The team: invite links, who's on it, their roles, and joining by a link. Owners and Admins run
// it; only an Owner makes, changes or removes an Owner. The database holds each of these rules
// (supabase/migrations/), so a call that breaks one fails whoever sends it.
import { createServerFn } from "@tanstack/react-start";
import { getRequestHost, getRequestProtocol } from "@tanstack/react-start/server";
import { z } from "zod";

import { failure, success, type Result } from "@/lib/result";
import { dbAs, everyRow, maybe, must, ok } from "@/server/db";
import { nobody, refused, signedIn, startSession, type Person } from "@/server/session";

import { NAME_LENGTH, PASSWORD_LENGTH } from "./account";
import type { Role } from "./session";

const ROLE = z.enum(["owner", "admin", "member"]);

/** An invite link as Team lists it. */
export type Invite = { id: string; role: Role; link: string };

/** Someone on the team as Team lists them. */
export type Teammate = {
  id: string;
  name: string;
  email: string;
  role: Role;
  version: number;
  joinedAt: string;
  you: boolean;
};

/** What Team shows: the invite links the person may see, and everyone on the team. */
export type TeamPage = { invites: Invite[]; teammates: Teammate[] };

async function someone(): Promise<Person> {
  const person = await signedIn();
  if (!person) throw new Error("You're signed out. Sign in again.");
  return person;
}

/** The address a link's token opens, on the site this request came to. */
function linkTo(token: string): string {
  const protocol = getRequestProtocol({ xForwardedProto: true });
  const host = getRequestHost({ xForwardedHost: true });
  return `${protocol}://${host}/join/${token}`;
}

export const teamPage = createServerFn({ method: "GET" }).handler(async (): Promise<TeamPage> => {
  const person = await someone();
  const [invites, teammates] = await Promise.all([
    everyRow(() =>
      person.db
        .from("invites")
        .select("id, role, token", { count: "exact" })
        .order("made_at")
        .order("id"),
    ),
    everyRow(() =>
      person.db
        .rpc("team", {}, { count: "exact" })
        .select("user_id, name, email, role, version, joined_at")
        .order("joined_at")
        .order("user_id"),
    ),
  ]);
  return {
    invites: invites.map(({ id, role, token }) => ({ id, role, link: linkTo(token) })),
    teammates: teammates.map((row) => ({
      id: row.user_id,
      name: row.name,
      email: row.email,
      role: row.role,
      version: row.version,
      joinedAt: row.joined_at,
      you: row.user_id === person.id,
    })),
  };
});

export const makeInvite = createServerFn({ method: "POST" })
  .validator(z.object({ role: ROLE }))
  .handler(async ({ data }): Promise<string> => {
    const person = await someone();
    const made = must(
      await person.db.from("invites").insert({ role: data.role }).select("token").single(),
    );
    return linkTo(made.token);
  });

export const revokeInvite = createServerFn({ method: "POST" })
  .validator(z.object({ id: z.uuid() }))
  .handler(async ({ data }) => {
    const person = await someone();
    ok(await person.db.from("invites").delete().eq("id", data.id));
  });

export const changeRole = createServerFn({ method: "POST" })
  .validator(z.object({ teammate: z.uuid(), role: ROLE, version: z.number().int() }))
  .handler(async ({ data }): Promise<Result<null>> => {
    const person = await someone();
    const changed = must(
      await person.db.rpc("set_role", {
        teammate: data.teammate,
        new_role: data.role,
        read_version: data.version,
      }),
    );
    if (!changed) {
      return failure("Someone else changed this teammate first. Reload the page to see it.");
    }
    return success(null);
  });

export const removeTeammate = createServerFn({ method: "POST" })
  .validator(z.object({ teammate: z.uuid() }))
  .handler(async ({ data }) => {
    const person = await someone();
    must(await person.db.rpc("remove_teammate", { teammate: data.teammate }));
  });

/** What an invite link's page shows: the role it gives, and who's signed in, if anyone. */
export type Invitation =
  { valid: false } | { valid: true; role: Role; signedInAs: string | null; onTeam: boolean };

// Any text: a mistyped link is told it doesn't work, like a revoked one.
const TOKEN = z.string();

export const invitation = createServerFn({ method: "GET" })
  .validator(z.object({ token: TOKEN }))
  .handler(async ({ data }): Promise<Invitation> => {
    const role = maybe(await nobody().rpc("invite_role", { link: data.token }));
    if (!role) return { valid: false };
    const person = await signedIn();
    if (!person) return { valid: true, role, signedInAs: null, onTeam: false };
    const mine = maybe(await person.db.rpc("my_role"));
    return { valid: true, role, signedInAs: person.email, onTeam: mine !== null };
  });

/** What a link that no longer works is told when someone tries to join by it. */
const LINK_GONE = "This invite link doesn't work any more. Ask an owner or admin for a new one.";

const NAME = z.string().trim().min(1).max(NAME_LENGTH);

/** Puts the person this client acts as on the team by the link. */
async function join(person: Pick<Person, "db">, token: string, name: string) {
  return maybe(await person.db.rpc("join_team", { link: token, name }));
}

export const joinAsMe = createServerFn({ method: "POST" })
  .validator(z.object({ token: TOKEN, name: NAME }))
  .handler(async ({ data }): Promise<Result<null>> => {
    const person = await someone();
    if (!(await join(person, data.token, data.name))) return failure(LINK_GONE);
    return success(null);
  });

export const joinWithNewAccount = createServerFn({ method: "POST" })
  .validator(
    z.object({
      token: TOKEN,
      name: NAME,
      email: z.string().trim().min(1),
      password: z.string().min(PASSWORD_LENGTH),
    }),
  )
  .handler(async ({ data }): Promise<Result<null>> => {
    // A link that no longer works makes no account.
    if (!maybe(await nobody().rpc("invite_role", { link: data.token }))) return failure(LINK_GONE);
    const made = await nobody().auth.signUp({ email: data.email, password: data.password });
    if (made.error) {
      if (made.error.code === "user_already_exists") {
        return failure("There's already an account with that email. Sign in to join with it.");
      }
      if (refused(made.error)) return failure(made.error.message);
      throw new Error(made.error.message);
    }
    // Where the auth server asks for the email to be confirmed first, signing up starts no session.
    const session = made.data.session;
    if (!session) {
      return failure(
        `Open the link we sent to ${data.email}, then open this invite link again and sign in.`,
      );
    }
    startSession(session);
    if (!(await join({ db: dbAs(session.access_token) }, data.token, data.name))) {
      return failure(LINK_GONE);
    }
    return success(null);
  });
