// Part 1's people, invites, account and API keys. They show how those pages will work: everything
// is in memory and starts over on a reload. Nothing here takes a key or a password.
import { canManageSettings, ROLES, rolesToGive, whyNotEdit, whyNotRemove, whyNotRole } from "./roles";
import {
  DataError,
  type ApiKeyStatus,
  type Invite,
  type KeyProvider,
  type Person,
  type Role,
} from "./types";
import { emailProblem } from "./validation";

/** Who is signed in, from the old app's sign-in. */
export type Identity = { id: string; name: string; email: string };

const PROVIDERS: { provider: KeyProvider; label: string }[] = [
  { provider: "leonardo", label: "Leonardo" },
  { provider: "elevenlabs", label: "ElevenLabs" },
  { provider: "claude", label: "Claude" },
];

const samplePeople = (): Person[] =>
  ROLES.map((role) => ({
    id: `sample-${role.toLowerCase()}`,
    name: `Sample ${role}`,
    email: `sample.${role.toLowerCase()}@example.com`,
    role,
    isYou: false,
  }));

const fresh = () => ({
  viewAs: "Owner" as Role,
  account: {} as { [userId: string]: { name?: string; email?: string } },
  people: samplePeople(),
  invites: [] as Invite[],
  keys: PROVIDERS.map((key): ApiKeyStatus => ({ ...key, connected: false, lastChanged: null })),
});

let state = fresh();

/** Forgets everything shown so far, as a reload does. */
export function resetPreview() {
  state = fresh();
}

function refuse(reason: string | null) {
  if (reason) throw new DataError("not-allowed", reason);
}

function managersOnly() {
  refuse(canManageSettings(state.viewAs) ? null : "Only Owners and Admins can do this.");
}

function checkName(name: string) {
  if (!name.trim()) throw new DataError("invalid", "Add a name.");
}

function checkEmail(email: string) {
  const wrong = email.trim() ? emailProblem(email) : "Add an email address.";
  if (wrong) throw new DataError("invalid", wrong);
}

export async function currentPerson(me: Identity): Promise<Person> {
  const edits = state.account[me.id] ?? {};
  return {
    id: me.id,
    name: edits.name ?? me.name,
    email: edits.email ?? me.email,
    role: state.viewAs,
    isYou: true,
  };
}

/** Shows the screens as another role sees them. If that leaves no Owner, the sample one returns. */
export async function viewAs(role: Role): Promise<void> {
  state.viewAs = role;
  if (role === "Owner" || state.people.some((person) => person.role === "Owner")) return;
  state.people = [samplePeople()[0], ...state.people.filter((p) => p.id !== "sample-owner")];
}

export async function changeAccount(
  me: Identity,
  change: { name: string; email: string },
): Promise<void> {
  checkName(change.name);
  checkEmail(change.email);
  state.account[me.id] = { name: change.name.trim(), email: change.email.trim() };
}

export async function listPeople(me: Identity): Promise<Person[]> {
  managersOnly();
  return [await currentPerson(me), ...state.people];
}

async function findPerson(me: Identity, id: string) {
  const people = await listPeople(me);
  const person = people.find((p) => p.id === id);
  if (!person) throw new DataError("not-found", "This person isn't on the list any more.");
  return { people, person };
}

export async function changePerson(
  me: Identity,
  id: string,
  change: { name: string; role: Role },
): Promise<void> {
  const { people, person } = await findPerson(me, id);
  refuse(whyNotEdit(state.viewAs, person) ?? whyNotRole(state.viewAs, person, change.role, people));
  checkName(change.name);
  const name = change.name.trim();
  if (person.isYou) {
    state.account[me.id] = { ...state.account[me.id], name };
    state.viewAs = change.role;
  } else {
    state.people = state.people.map((p) => (p.id === id ? { ...p, name, role: change.role } : p));
  }
}

export async function removePerson(me: Identity, id: string): Promise<void> {
  const { people, person } = await findPerson(me, id);
  refuse(whyNotRemove(state.viewAs, person, people));
  state.people = state.people.filter((p) => p.id !== id);
}

export async function listInvites(): Promise<Invite[]> {
  managersOnly();
  return state.invites;
}

export async function createInvite(invite: {
  name: string;
  email: string;
  role: Role;
}): Promise<Invite> {
  managersOnly();
  checkName(invite.name);
  checkEmail(invite.email);
  const allowed = rolesToGive(state.viewAs).includes(invite.role);
  refuse(allowed ? null : "Only an Owner can invite an Owner.");
  const id = crypto.randomUUID();
  const created: Invite = {
    id,
    name: invite.name.trim(),
    email: invite.email.trim(),
    role: invite.role,
    // A sample address: it opens nothing.
    link: `https://example.com/sample-invite/${id.slice(0, 8)}`,
  };
  state.invites = [...state.invites, created];
  return created;
}

export async function cancelInvite(id: string): Promise<void> {
  managersOnly();
  state.invites = state.invites.filter((invite) => invite.id !== id);
}

/** Every staff member may see which keys are connected; Owners and Admins change them. */
export async function listApiKeys(): Promise<ApiKeyStatus[]> {
  return state.keys;
}

async function setKey(provider: KeyProvider, connected: boolean): Promise<void> {
  managersOnly();
  const lastChanged = new Date().toISOString();
  state.keys = state.keys.map((key) =>
    key.provider === provider ? { ...key, connected, lastChanged } : key,
  );
}

/** Shows a provider's key as added or replaced. Takes only which provider, never the key. */
export const connectKey = (provider: KeyProvider) => setKey(provider, true);

/** Shows a provider's key as removed. */
export const disconnectKey = (provider: KeyProvider) => setKey(provider, false);
