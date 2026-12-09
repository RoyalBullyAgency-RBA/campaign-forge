// A teammate's own account: their name and their password.
import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";

import { failure, success, type Result } from "@/lib/result";
import { maybe } from "@/server/db";
import { nobody, refused, signedIn, type Person } from "@/server/session";

/** The fewest characters a new password has. */
export const PASSWORD_LENGTH = 8;

/** The longest a name is, as the database holds it. */
export const NAME_LENGTH = 80;

async function someone(): Promise<Person> {
  const person = await signedIn();
  if (!person) throw new Error("You're signed out. Sign in again.");
  return person;
}

export const saveName = createServerFn({ method: "POST" })
  .validator(
    z.object({ name: z.string().trim().min(1).max(NAME_LENGTH), version: z.number().int() }),
  )
  .handler(async ({ data }): Promise<Result<null>> => {
    const person = await someone();
    const saved = maybe(
      await person.db
        .from("teammates")
        .update({ name: data.name, version: data.version + 1 })
        .eq("user_id", person.id)
        .eq("version", data.version)
        .select("user_id")
        .maybeSingle(),
    );
    if (!saved) {
      return failure("Your account was changed somewhere else first. Reload the page to see it.");
    }
    return success(null);
  });

export const changePassword = createServerFn({ method: "POST" })
  .validator(z.object({ current: z.string().min(1), next: z.string().min(PASSWORD_LENGTH) }))
  .handler(async ({ data }): Promise<Result<null>> => {
    const person = await someone();
    // A session of its own, from the current password, proves it and makes the change. It's ended
    // after, and the one this page signed in with carries on.
    const proof = nobody();
    const check = await proof.auth.signInWithPassword({
      email: person.email,
      password: data.current,
    });
    if (check.error) {
      if (check.error.code === "invalid_credentials") {
        return failure("That isn't your current password.");
      }
      throw new Error(check.error.message);
    }
    const changed = await proof.auth.updateUser({ password: data.next });
    const ended = await proof.auth.signOut({ scope: "local" });
    if (changed.error) {
      if (refused(changed.error)) return failure(changed.error.message);
      throw new Error(changed.error.message);
    }
    if (ended.error) throw new Error(ended.error.message);
    return success(null);
  });
