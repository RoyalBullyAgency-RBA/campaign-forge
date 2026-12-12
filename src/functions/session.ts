// Signing in and out, and who the person on this page is.
import { createServerFn } from "@tanstack/react-start";
import { getCookie } from "@tanstack/react-start/server";
import { z } from "zod";

import type { Database } from "@/database.types";
import { failure, success, type Result } from "@/lib/result";
import { FIRST_TIME_ZONE, isTimeZone } from "@/lib/time";
import { maybe } from "@/server/db";
import { endSession, nobody, refused, signedIn, startSession } from "@/server/session";

export type Role = Database["public"]["Enums"]["team_role"];

/**
 * A teammate as the frame and their Account show them. `newEmail` is the address they asked to
 * change to, until they open the link sent to it.
 */
export type Me = {
  name: string;
  email: string;
  newEmail: string | null;
  role: Role;
  version: number;
};

/** Who is on this page: nobody, an account that isn't on the team, or a teammate. */
export type Who =
  | { signedIn: false }
  | {
      signedIn: true;
      /** Their account's id. */
      id: string;
      email: string;
      me: Me | null;
      sidebarShown: boolean;
      timeZone: string;
    };

/** The cookie the frame keeps the sidebar's state in, so the page comes from the server as it was left. */
export const SIDEBAR_COOKIE = "cc-sidebar";

/** The cookie the frame keeps the browser's time zone in, so the server writes times as it would. */
export const TIME_ZONE_COOKIE = "cc-time-zone";

function timeZone(): string {
  const kept = getCookie(TIME_ZONE_COOKIE);
  return kept && isTimeZone(kept) ? kept : FIRST_TIME_ZONE;
}

export const whoAmI = createServerFn({ method: "GET" }).handler(async (): Promise<Who> => {
  const person = await signedIn();
  if (!person) return { signedIn: false };
  const row = maybe(
    await person.db
      .from("teammates")
      .select("name, role, version")
      .eq("user_id", person.id)
      .maybeSingle(),
  );
  return {
    signedIn: true,
    id: person.id,
    email: person.email,
    me: row ? { ...row, email: person.email, newEmail: person.newEmail } : null,
    sidebarShown: getCookie(SIDEBAR_COOKIE) !== "hidden",
    timeZone: timeZone(),
  };
});

/** What a wrong email or password is told. It doesn't say which, so it can't be used to find accounts. */
export const NO_MATCH = "That email and password don't match.";

export const signIn = createServerFn({ method: "POST" })
  .validator(z.object({ email: z.string().trim().min(1), password: z.string().min(1) }))
  .handler(async ({ data }): Promise<Result<null>> => {
    const { data: answer, error } = await nobody().auth.signInWithPassword(data);
    if (error) {
      if (error.code === "invalid_credentials" || error.code === "validation_failed") {
        return failure(NO_MATCH);
      }
      if (refused(error)) return failure(error.message);
      throw new Error(error.message);
    }
    startSession(answer.session);
    return success(null);
  });

export const signOut = createServerFn({ method: "POST" }).handler(async () => {
  await endSession();
});
