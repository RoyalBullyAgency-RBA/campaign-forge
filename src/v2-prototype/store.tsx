// PROTOTYPE, throwaway. In-memory state for the v2 mock, plus a log of what the real app would have done.
import { createContext, useContext, useState, type ReactNode } from "react";
import {
  SEED_CLIENTS,
  SEED_KEYS,
  SEED_MEMBERS,
  emptyFacts,
  newId,
  type ApiKeyName,
  type ApiKeyState,
  type CategoryKey,
  type Client,
  type Entry,
  type Invite,
  type Member,
  type Person,
  type Role,
} from "./data";

export type ViewAs = Role | "Not staff";

export type LogLine = { id: string; at: string; text: string };

type State = {
  clients: Client[];
  members: Member[];
  invites: Invite[];
  keys: Record<ApiKeyName, ApiKeyState>;
  viewAs: ViewAs;
  log: LogLine[];
};

const initial = (): State => ({
  clients: structuredClone(SEED_CLIENTS),
  members: structuredClone(SEED_MEMBERS),
  invites: [],
  keys: structuredClone(SEED_KEYS),
  viewAs: "Owner",
  log: [],
});

function slugify(name: string, taken: string[]) {
  const base = name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "client";
  let slug = base;
  for (let i = 2; taken.includes(slug); i++) slug = `${base}-${i}`;
  return slug;
}

const today = () => new Date().toISOString().slice(0, 10);

function useStoreValue() {
  const [s, set] = useState<State>(initial);

  const log = (text: string) =>
    set((p) => ({ ...p, log: [{ id: newId("log"), at: new Date().toLocaleTimeString(), text }, ...p.log].slice(0, 50) }));

  const updateClient = (id: string, fn: (c: Client) => Client) =>
    set((p) => ({ ...p, clients: p.clients.map((c) => (c.id === id ? fn(c) : c)) }));

  return {
    ...s,
    reset: () => set(initial()),
    setViewAs: (viewAs: ViewAs) => set((p) => ({ ...p, viewAs })),

    createClient(name: string): string {
      const id = slugify(name, s.clients.map((c) => c.id));
      set((p) => ({
        ...p,
        clients: [...p.clients, { id, name, createdAt: today(), facts: emptyFacts(), people: [], voiceIds: {} }],
      }));
      log(`Would insert client "${name}" (only a name).`);
      return id;
    },
    renameClient(id: string, name: string) {
      updateClient(id, (c) => ({ ...c, name }));
      log(`Would rename client to "${name}".`);
    },
    deleteClient(id: string) {
      const name = s.clients.find((c) => c.id === id)?.name;
      set((p) => ({ ...p, clients: p.clients.filter((c) => c.id !== id) }));
      log(`Would delete client "${name}" with all its facts, people and private files.`);
    },
    saveCategory(id: string, key: CategoryKey, title: string, fields: Record<string, Entry[]>) {
      updateClient(id, (c) => ({ ...c, facts: { ...c.facts, [key]: fields } }));
      const n = Object.values(fields).reduce((a, v) => a + v.length, 0);
      const unsure = Object.values(fields).flat().filter((x) => x.unsure).length;
      log(`Would save ${title}: ${n} entries${unsure ? `, ${unsure} marked not sure` : ""}.`);
    },
    savePeople(id: string, people: Person[]) {
      updateClient(id, (c) => ({ ...c, people }));
      log(`Would save People: ${people.length} ${people.length === 1 ? "person" : "people"}.`);
    },
    setVoiceId(id: string, personId: string, voiceId: string) {
      updateClient(id, (c) => ({ ...c, voiceIds: { ...c.voiceIds, [personId]: voiceId } }));
      log(voiceId ? `Would save ElevenLabs voice ID ${voiceId} for a person.` : "Would clear a voice ID.");
    },

    createInvite(role: Role): Invite {
      const invite = { id: newId("inv"), role, link: `https://campaign-forge.example/accept-invite?token=${newId("tok")}`, createdAt: today() };
      set((p) => ({ ...p, invites: [invite, ...p.invites] }));
      log(`Would create a ${role} invite link (no email is sent).`);
      return invite;
    },
    revokeInvite(inviteId: string) {
      set((p) => ({ ...p, invites: p.invites.filter((i) => i.id !== inviteId) }));
      log("Would revoke an invite link.");
    },
    setRole(memberId: string, role: Role) {
      set((p) => ({ ...p, members: p.members.map((m) => (m.id === memberId ? { ...m, role } : m)) }));
      log(`Would change a member's role to ${role}.`);
    },
    removeMember(memberId: string) {
      set((p) => ({ ...p, members: p.members.filter((m) => m.id !== memberId) }));
      log("Would remove a member's staff access.");
    },
    saveKey(name: ApiKeyName) {
      set((p) => ({ ...p, keys: { ...p.keys, [name]: { set: true, updatedAt: today() } } }));
      log(`Would send the ${name} key to the server. The browser never reads it back.`);
    },
    removeKey(name: ApiKeyName) {
      set((p) => ({ ...p, keys: { ...p.keys, [name]: { set: false } } }));
      log(`Would delete the ${name} key on the server.`);
    },
    saveAccount(what: string) {
      log(`Would update your ${what}.`);
    },
  };
}

type Store = ReturnType<typeof useStoreValue>;
const Ctx = createContext<Store | null>(null);

export function StoreProvider({ children }: { children: ReactNode }) {
  const value = useStoreValue();
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useStore() {
  const v = useContext(Ctx);
  if (!v) throw new Error("useStore outside StoreProvider");
  return v;
}

export const canManage = (v: ViewAs) => v === "Owner" || v === "Admin";
