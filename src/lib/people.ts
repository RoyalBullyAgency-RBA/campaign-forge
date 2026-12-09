// How the app writes a person's role and the letters on their round badge.
import type { Role } from "@/functions/session";

const ROLE_NAMES: Record<Role, string> = { owner: "Owner", admin: "Admin", member: "Member" };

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
