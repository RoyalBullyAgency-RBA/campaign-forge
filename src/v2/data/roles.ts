import type { Person, Role } from "./types";

export const ROLES: Role[] = ["Owner", "Admin", "Member"];

export const ROLE_SUMMARY: Record<Role, string> = {
  Owner: "Can do everything.",
  Admin: "Can do everything except change or remove an Owner.",
  Member: "Can work on clients and their own account.",
};

/** People and API keys are for Owners and Admins. */
export function canManageSettings(role: Role): boolean {
  return role !== "Member";
}

/** The roles someone may give another person. Only an Owner makes an Owner. */
export function rolesToGive(role: Role): Role[] {
  if (role === "Owner") return ROLES;
  return role === "Admin" ? ["Admin", "Member"] : [];
}

export function isLastOwner(person: Person, people: Person[]): boolean {
  return person.role === "Owner" && people.filter((p) => p.role === "Owner").length === 1;
}

/** Why this role can't edit this person, or null when it can. */
export function whyNotEdit(role: Role, person: Person): string | null {
  if (!canManageSettings(role)) return "Only Owners and Admins can change people.";
  if (person.role === "Owner" && role !== "Owner") return "Only an Owner can change an Owner.";
  return null;
}

/** Why this person can't be given that role, or null when they can. */
export function whyNotRole(role: Role, person: Person, next: Role, people: Person[]): string | null {
  const refused = whyNotEdit(role, person);
  if (refused || next === person.role) return refused;
  if (!rolesToGive(role).includes(next)) return "Only an Owner can make someone an Owner.";
  if (isLastOwner(person, people)) return "The last Owner can't be given another role.";
  return null;
}

/** Why this person can't be removed, or null when they can. */
export function whyNotRemove(role: Role, person: Person, people: Person[]): string | null {
  if (!canManageSettings(role)) return "Only Owners and Admins can remove people.";
  if (person.role === "Owner" && role !== "Owner") return "Only an Owner can remove an Owner.";
  if (isLastOwner(person, people)) return "The last Owner can't be removed.";
  if (person.isYou) return "You can't remove yourself.";
  return null;
}
