// Signing in, the signed-in person, and the agency's team.
import { isRole, type Invite, type Me, type Member, type Role } from "@/domain/team";
import { parseTimestamp } from "@/lib/clock";

import { db, everyRow, maybe, must, ok } from "./supabase";

function role(value: string): Role {
  if (!isRole(value)) throw new Error(`Unknown role ${value}`);
  return value;
}

/** The access token of the signed-in session, or null when nobody is signed in. */
export async function accessToken(): Promise<string | null> {
  const { data } = await db().auth.getSession();
  return data.session?.access_token ?? null;
}

export function onAuthChange(listener: () => void): () => void {
  const { data } = db().auth.onAuthStateChange(() => listener());
  return () => data.subscription.unsubscribe();
}

/** Who's signed in, or null when nobody is. */
export async function getMe(): Promise<Me | null> {
  const { data, error } = await db().auth.getUser();
  if (error || !data.user) return null;
  const { id, email = "" } = data.user;
  const row = maybe(
    await db().from("members").select("name, role").eq("user_id", id).maybeSingle(),
  );
  return row
    ? { kind: "member", userId: id, email, name: row.name, role: role(row.role) }
    : { kind: "not_staff", userId: id, email };
}

export async function signIn(email: string, password: string) {
  const { error } = await db().auth.signInWithPassword({ email: email.trim(), password });
  if (error) throw new Error(error.message);
}

/** Creates the account and signs in. Only someone holding an invite link gets here. */
export async function signUp(email: string, password: string, name: string) {
  const { data, error } = await db().auth.signUp({
    email: email.trim(),
    password,
    options: { data: { full_name: name.trim() } },
  });
  if (error) throw new Error(error.message);
  if (!data.session) {
    throw new Error("Check your email to confirm your address, then open the invite link again.");
  }
}

export async function signOut() {
  const { error } = await db().auth.signOut();
  if (error) throw new Error(error.message);
}

export async function getTeam(): Promise<Member[]> {
  const rows = await everyRow(() => db().rpc("team", undefined, { count: "exact" }));
  return rows.map((r) => ({
    userId: r.user_id,
    name: r.name,
    email: r.email,
    role: role(r.role),
    joinedAt: parseTimestamp(r.joined_at),
  }));
}

export async function getInvites(): Promise<Invite[]> {
  const rows = await everyRow(() =>
    db()
      .from("invites")
      .select("id, token, role, created_at", { count: "exact" })
      .order("created_at", { ascending: false })
      .order("id"),
  );
  return rows.map((r) => ({
    id: r.id,
    token: r.token,
    role: role(r.role),
    createdAt: parseTimestamp(r.created_at),
  }));
}

export async function createInvite(invitedRole: Role, createdBy: string): Promise<Invite> {
  const r = must(
    await db()
      .from("invites")
      .insert({ role: invitedRole, created_by: createdBy })
      .select("id, token, role, created_at")
      .single(),
  );
  return { id: r.id, token: r.token, role: role(r.role), createdAt: parseTimestamp(r.created_at) };
}

export async function revokeInvite(id: string) {
  ok(await db().from("invites").delete().eq("id", id));
}

/** The role an invite link grants, or null when it was revoked. */
export async function inviteRole(token: string): Promise<Role | null> {
  const value = maybe(await db().rpc("invite_role", { invite_token: token }));
  return value ? role(value) : null;
}

export async function acceptInvite(token: string, name: string): Promise<Role> {
  return role(must(await db().rpc("accept_invite", { invite_token: token, member_name: name })));
}

export async function setRole(userId: string, newRole: Role) {
  ok(await db().rpc("set_member_role", { member_id: userId, new_role: newRole }));
}

export async function removeMember(userId: string) {
  ok(await db().rpc("remove_member", { member_id: userId }));
}

export async function renameMe(name: string) {
  ok(await db().rpc("rename_me", { new_name: name }));
}

/** Supabase sends a confirmation link to the new address; the change waits for it. */
export async function changeEmail(email: string) {
  const { error } = await db().auth.updateUser({ email: email.trim() });
  if (error) throw new Error(error.message);
}

/** Checks the current password by signing in with it, then sets the new one. */
export async function changePassword(email: string, current: string, next: string) {
  await signIn(email, current);
  const { error } = await db().auth.updateUser({ password: next });
  if (error) throw new Error(error.message);
}
