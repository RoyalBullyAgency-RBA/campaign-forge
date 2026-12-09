// A test acts as a user of its own without signing in: the token tests/support/database.ts signs
// is taken as that user, and one signed any other way is refused.
import { createClient } from "@supabase/supabase-js";
import { describe, expect, it } from "vitest";

import { local, newUser, signed } from "../support/database";

/** How the data API answers a request carrying this token. */
async function dataApiAnswers(token: string): Promise<number> {
  const { url, publishableKey } = local();
  const answer = await fetch(`${url}/rest/v1/`, {
    headers: { apikey: publishableKey, Authorization: `Bearer ${token}` },
  });
  return answer.status;
}

describe("newUser", () => {
  it("makes a user the auth server knows by the token signed for them", async () => {
    const user = await newUser();
    const { url, secretKey } = local();
    const admin = createClient(url, secretKey, { auth: { persistSession: false } });
    const { data, error } = await admin.auth.getUser(user.token);
    expect(error).toBeNull();
    expect(data.user?.id).toBe(user.id);
    expect(data.user?.email).toBe(user.email);
  });

  it("makes a token the data API takes", async () => {
    const user = await newUser();
    expect(await dataApiAnswers(user.token)).toBe(200);
  });

  it("is the only way in: the data API refuses a token signed with another secret", async () => {
    const user = await newUser();
    const forged = signed(
      { sub: user.id, role: "authenticated", aud: "authenticated", iss: "supabase-demo" },
      "a-secret-that-is-not-the-stacks-own-and-is-long-enough",
    );
    expect(await dataApiAnswers(forged)).toBe(401);
  });
});
