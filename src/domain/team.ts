// Who's on the agency's team and what each role may do. The database enforces the same rules.

export const ROLES = ["owner", "admin", "member"] as const;
export type Role = (typeof ROLES)[number];

export type Member = {
  userId: string;
  name: string;
  email: string;
  role: Role;
  joinedAt: Date;
};

export type Invite = { id: string; token: string; role: Role; createdAt: Date };

/** The signed-in person: on the team with a role, or signed in but never invited. */
export type Me =
  | { kind: "member"; userId: string; email: string; name: string; role: Role }
  | { kind: "not_staff"; userId: string; email: string };

export const ROLE_LABEL: Record<Role, string> = {
  owner: "Owner",
  admin: "Admin",
  member: "Member",
};

export const ROLE_HINT: Record<Role, string> = {
  owner: "Everything, including other owners.",
  admin: "Everything except changing owners.",
  member: "Clients only. Can't see Team.",
};

export const canManage = (role: Role) => role === "owner" || role === "admin";

/** The roles someone with `role` may hand out or change others to. */
export const assignableRoles = (role: Role): Role[] =>
  role === "owner" ? [...ROLES] : canManage(role) ? ["admin", "member"] : [];

/** Whether `me` may change or remove `other`. Nobody changes themselves; only owners touch owners. */
export function canChange(me: { userId: string; role: Role }, other: Member): boolean {
  if (other.userId === me.userId || !canManage(me.role)) return false;
  return other.role !== "owner" || me.role === "owner";
}

export const isRole = (v: string): v is Role => ROLES.some((r) => r === v);
