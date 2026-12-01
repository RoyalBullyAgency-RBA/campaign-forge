import type { FakeDatabase } from "./database";
import { BackendError, UnknownRequest } from "./errors";
import { json, readObject, text, type FakeRequest, type FakeResponse } from "./http";
import type { Row } from "./schema";

interface Account {
  id: string;
  email: string;
  password: string;
  confirmed: boolean;
  newEmail?: string;
  createdAt: string;
  fullName: string;
}

export interface NewAccount {
  email: string;
  full_name: string | null;
  role?: "admin" | "user";
  password?: string;
}

export const PASSWORD = "correct horse battery staple";
const HOUR = 3600;
const encode = (value: unknown) => Buffer.from(JSON.stringify(value)).toString("base64url");

/** Supabase Auth. */
export class FakeAuth {
  /** The password reset emails asked for. */
  readonly recoveries: { email: string; redirectTo: string | null }[] = [];
  readonly #db: FakeDatabase;
  readonly #accounts: Account[] = [];
  readonly #tokens = new Map<string, Account>();
  readonly #refreshTokens = new Map<string, Account>();

  constructor(db: FakeDatabase) {
    this.#db = db;
  }

  /** A confirmed account with its profile, as `handle_new_user` makes it. */
  addAccount({ email, full_name, role = "user", password = PASSWORD }: NewAccount): Row<"profiles"> {
    const account = this.#register(email, password, full_name ?? "", true);
    const [profile] = this.#db.update("profiles", { id: account.id }, { full_name, role });
    if (profile === undefined) throw new Error(`${email} has no profile`);
    return profile;
  }

  removeAccount(id: string): void {
    this.#accounts.splice(this.#index(id), 1);
    this.#db.delete("profiles", { id });
  }

  /** A signed-in session, as supabase-js keeps it. */
  session(userId: string): Record<string, unknown> {
    const account = this.#accounts[this.#index(userId)];
    if (account === undefined) throw new Error(`no account ${userId}`);
    return this.#startSession(account);
  }

  isConfirmed(email: string): boolean | undefined {
    return this.#accounts.find((account) => account.email === email)?.confirmed;
  }

  hasPassword(email: string, password: string): boolean {
    return this.#accounts.some((account) => account.email === email && account.password === password);
  }

  /** Who sent a request, or null when signed out. */
  caller(request: FakeRequest, publishableKey: string): string | null {
    const header = request.headers["authorization"] ?? "";
    const token = header.replace(/^Bearer /, "");
    if (token === "" || token === publishableKey) return null;
    const account = this.#tokens.get(token);
    if (account === undefined) throw new UnknownRequest(`${request.url.pathname} with a token nobody was given`);
    return account.id;
  }

  handle(path: string, request: FakeRequest, caller: string | null): FakeResponse {
    switch (`${request.method} ${path}`) {
      case "POST token":
        return this.#token(request);
      case "POST signup":
        return this.#signUp(request);
      case "POST recover":
        this.recoveries.push({
          email: text(readObject(request)["email"]) ?? "",
          redirectTo: request.url.searchParams.get("redirect_to"),
        });
        return json({});
      case "GET user":
        return json(this.#user(this.#current(caller)));
      case "PUT user":
        return this.#updateUser(request, this.#current(caller));
      case "POST logout":
        this.#tokens.delete((request.headers["authorization"] ?? "").replace(/^Bearer /, ""));
        return { status: 204 };
      default:
        throw new UnknownRequest(`${request.method} auth/v1/${path}`);
    }
  }

  #index(id: string): number {
    const index = this.#accounts.findIndex((account) => account.id === id);
    if (index === -1) throw new Error(`no account ${id}`);
    return index;
  }

  #register(email: string, password: string, fullName: string, confirmed: boolean): Account {
    const account = { id: crypto.randomUUID(), email, password, confirmed, fullName, createdAt: this.#db.now() };
    this.#accounts.push(account);
    this.#db.insert("profiles", { id: account.id, email, full_name: fullName });
    return account;
  }

  #current(caller: string | null): Account {
    const account = this.#accounts.find(({ id }) => id === caller);
    if (account === undefined) throw authError(401, "no_authorization", "This endpoint requires a valid Bearer token");
    return account;
  }

  #token(request: FakeRequest): FakeResponse {
    const grant = request.url.searchParams.get("grant_type") ?? "";
    const body = readObject(request);
    if (grant === "password") {
      const account = this.#accounts.find(({ email, password }) => email === body["email"] && password === body["password"]);
      if (account === undefined) throw authError(400, "invalid_credentials", "Invalid login credentials");
      if (!account.confirmed) throw authError(400, "email_not_confirmed", "Email not confirmed");
      return json(this.#startSession(account));
    }
    if (grant === "refresh_token") {
      const account = this.#refreshTokens.get(text(body["refresh_token"]) ?? "");
      if (account === undefined) throw authError(400, "refresh_token_not_found", "Invalid Refresh Token");
      return json(this.#startSession(account));
    }
    throw new UnknownRequest(`auth/v1/token?grant_type=${grant}`);
  }

  #signUp(request: FakeRequest): FakeResponse {
    const { email, password, data } = readObject(request);
    const name = typeof data === "object" && data !== null && "full_name" in data ? text(data.full_name) : undefined;
    const address = text(email) ?? "";
    const taken = this.#accounts.find((account) => account.email === address);
    // Someone who already has an account is not told so.
    if (taken !== undefined) return json({ ...this.#user(taken), id: crypto.randomUUID(), identities: [] });
    return json(this.#user(this.#register(address, text(password) ?? "", name ?? "", false)));
  }

  #updateUser(request: FakeRequest, account: Account): FakeResponse {
    const { email, password, ...others } = readObject(request);
    const unknown = Object.keys(others).filter((key) => !key.startsWith("code_challenge"));
    if (unknown.length > 0) throw new UnknownRequest(`auth/v1/user with ${unknown.join(", ")}`);
    const next = text(password);
    if (next === account.password) {
      throw authError(422, "same_password", "New password should be different from the old password.");
    }
    if (next !== undefined) account.password = next;
    const address = text(email);
    if (address !== undefined) account.newEmail = address;
    return json(this.#user(account));
  }

  #startSession(account: Account): Record<string, unknown> {
    const issued = Math.floor(Date.now() / 1000);
    const claims = {
      aud: "authenticated",
      email: account.email,
      exp: issued + HOUR,
      iat: issued,
      jti: crypto.randomUUID(),
      role: "authenticated",
      sub: account.id,
    };
    const accessToken = `${encode({ alg: "HS256", typ: "JWT" })}.${encode(claims)}.${encode("signature")}`;
    const refreshToken = crypto.randomUUID();
    this.#tokens.set(accessToken, account);
    this.#refreshTokens.set(refreshToken, account);
    return {
      access_token: accessToken,
      token_type: "bearer",
      expires_in: HOUR,
      expires_at: issued + HOUR,
      refresh_token: refreshToken,
      user: this.#user(account),
      weak_password: null,
    };
  }

  #user({ id, email, confirmed, createdAt, fullName, newEmail }: Account): Record<string, unknown> {
    return {
      id,
      aud: "authenticated",
      role: "authenticated",
      email,
      ...(newEmail === undefined ? {} : { new_email: newEmail, email_change_sent_at: createdAt }),
      ...(confirmed ? { email_confirmed_at: createdAt, confirmed_at: createdAt } : { confirmation_sent_at: createdAt }),
      phone: "",
      app_metadata: { provider: "email", providers: ["email"] },
      user_metadata: { email, email_verified: confirmed, full_name: fullName, phone_verified: false, sub: id },
      identities: [
        {
          id,
          identity_id: id,
          user_id: id,
          identity_data: { email, email_verified: confirmed, full_name: fullName, phone_verified: false, sub: id },
          provider: "email",
          created_at: createdAt,
          updated_at: createdAt,
          email,
        },
      ],
      created_at: createdAt,
      updated_at: createdAt,
      is_anonymous: false,
    };
  }
}

function authError(status: number, code: string, message: string): BackendError {
  return new BackendError(status, code, message);
}
