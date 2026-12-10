// How the app writes a person's role and the letters on their round badge.
import type { Role } from "@/functions/session";

const ROLE_NAMES: Record<Role, string> = { owner: "Owner", admin: "Admin", member: "Member" };

/** A role after "is now" or "invited as": "an Owner", "an Admin", "a Member". */
export const aRole = (role: Role): string => `${role === "member" ? "a" : "an"} ${roleName(role)}`;

/** Every role, from the most it may do to the least. */
export const ROLES: readonly Role[] = ["owner", "admin", "member"];

/** A role as the app writes it. */
export const roleName = (role: Role): string => ROLE_NAMES[role];

/** The first letters of a name's first two words, as on the round badge for a person. */
export const initials = (name: string): string =>
  name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((word) => word.charAt(0).toUpperCase())
    .join("") || "?";
