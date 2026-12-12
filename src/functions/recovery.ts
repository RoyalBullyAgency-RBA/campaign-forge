// A forgotten password: a link by email to the account's address, and a new password chosen with
// it. Whether an address has an account is never told: every request is answered the same.
import { createServerFn } from "@tanstack/react-start";
import { getRequestHost, getRequestProtocol } from "@tanstack/react-start/server";
import { z } from "zod";

import { PASSWORD_LENGTH } from "@/functions/account";
import { failure, success, type Result } from "@/lib/result";
import {
  dropRecovery,
  holdRecovery,
  nobody,
  recoveryHeld,
  refused,
  resetPassword,
} from "@/server/session";

/** Where a reset link lands, on the site this request came to, never on an address it was sent. */
function resetPage(): string {
  const protocol = getRequestProtocol({ xForwardedProto: true });
  const host = getRequestHost({ xForwardedHost: true });
  return `${protocol}://${host}/reset-password`;
}

export const requestReset = createServerFn({ method: "POST" })
  .validator(z.object({ email: z.string().trim().min(1) }))
  .handler(async ({ data }): Promise<null> => {
    const asked = await nobody().auth.resetPasswordForEmail(data.email, {
      redirectTo: resetPage(),
    });
    // The auth server sends nothing to an address with no account, and turns down another request
    // too soon after one for an address that has one. Either answer would tell the two apart, so
    // a refusal is answered as a sent link is.
    if (asked.error && !refused(asked.error)) throw new Error(asked.error.message);
    return null;
  });

/** What the page is told when the link it holds no longer works. */
export const LINK_GONE = "This reset link no longer works.";

/**
 * Takes the session a reset link gave, which the auth server put in the page's address. It's held
 * for the new password, and signs nobody in.
 */
export const openReset = createServerFn({ method: "POST" })
  .validator(z.object({ accessToken: z.string().min(1), refreshToken: z.string().min(1) }))
  .handler(async ({ data }): Promise<Result<null>> => {
    const held = await holdRecovery({
      access_token: data.accessToken,
      refresh_token: data.refreshToken,
    });
    return held ? success(null) : failure(LINK_GONE);
  });

/**
 * Lets go of the reset link this browser held, when it opens one that doesn't work: the held one
 * may have been someone else's, on a shared browser.
 */
export const closeReset = createServerFn({ method: "POST" }).handler((): null => {
  dropRecovery();
  return null;
});

/** Whether this browser holds a reset link that still works, as after a reload. */
export const resetOpen = createServerFn({ method: "GET" }).handler(async (): Promise<boolean> =>
  recoveryHeld(),
);

export const saveNewPassword = createServerFn({ method: "POST" })
  .validator(z.object({ password: z.string().min(PASSWORD_LENGTH) }))
  .handler(async ({ data }): Promise<Result<null>> => {
    const reset = await resetPassword(data.password);
    if (reset.saved) return success(null);
    return failure("linkGone" in reset ? LINK_GONE : reset.refusal);
  });
