// Server functions that spend the agency's ElevenLabs credits run only for team members.
import { createMiddleware } from "@tanstack/react-start";
import { getRequestHeader } from "@tanstack/react-start/server";

import { dbAs, must } from "@/data/supabase";
import { accessToken } from "@/data/team";

export const requireMember = createMiddleware({ type: "function" })
  .client(async ({ next }) => {
    const token = await accessToken();
    return next({ headers: token ? { Authorization: `Bearer ${token}` } : {} });
  })
  .server(async ({ next }) => {
    const token = getRequestHeader("authorization")?.replace(/^Bearer\s+/i, "");
    if (!token) throw new Error("Sign in first.");
    // The database checks the token and the membership in one call.
    if (!must(await dbAs(token).rpc("is_member"))) {
      throw new Error("Only the agency's team can use voices.");
    }
    return next();
  });
