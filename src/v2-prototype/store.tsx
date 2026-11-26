// PROTOTYPE, throwaway. In-memory state for the v2 mock, plus a log of what the real app would have done.
import { createContext, useContext, useState, type ReactNode } from "react";
import {
  EL_SUBSCRIPTION,
  EL_VOICES,
  emptyBrand,
  emptyBusiness,
  localDate,
  newId,
  seedClients,
  seedMembers,
  type Client,
  type ElSubscription,
  type ElVoice,
  type Invite,
  type Member,
  type Person,
  type RefObject,
  type Role,
} from "./data";

export type ViewAs = Role | "Not staff";
export type LogLine = { id: string; at: string; text: string };

type State = {
  clients: Client[];
  members: Member[];
  invites: Invite[];
  voices: ElVoice[];
  subscription: ElSubscription;
  viewAs: ViewAs;
  logLines: LogLine[];
};

const initial = (): State => ({
  clients: seedClients(),
  members: seedMembers(),
  invites: [],
  voices: structuredClone(EL_VOICES),
  subscription: structuredClone(EL_SUBSCRIPTION),
  viewAs: "Owner",
  logLines: [],
});

function slugify(name: string, taken: string[]) {
  const base = name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "client";
  let slug = base;
  for (let i = 2; taken.includes(slug); i++) slug = `${base}-${i}`;
  return slug;
}

const now = () => new Date().toISOString();
const today = () => localDate(new Date());
const ME = "Stefan";

function useStoreValue() {
  const [s, set] = useState<State>(initial);

  const log = (text: string) =>
    set((p) => ({ ...p, logLines: [{ id: newId("log"), at: new Date().toLocaleTimeString([], { hour: "numeric", minute: "2-digit", second: "2-digit" }), text }, ...p.logLines].slice(0, 80) }));

  const touch = (id: string, fn: (c: Client) => Client) =>
    set((p) => ({ ...p, clients: p.clients.map((c) => (c.id === id ? { ...fn(c), updatedAt: now(), updatedBy: ME } : c)) }));

  return {
    ...s,
    log,
    reset: () => set(initial()),
    setViewAs: (viewAs: ViewAs) => set((p) => ({ ...p, viewAs })),

    createClient(name: string): string {
      const id = slugify(name, s.clients.map((c) => c.id));
      const c: Client = { id, name, createdAt: today(), updatedAt: now(), updatedBy: ME, business: emptyBusiness(), brand: emptyBrand(), people: [], objects: [] };
      set((p) => ({ ...p, clients: [...p.clients, c] }));
      log(`Would insert client "${name}" with only its internal name.`);
      return id;
    },
    renameClient(id: string, name: string) {
      touch(id, (c) => ({ ...c, name }));
      log(`Would rename the client to "${name}". The name in content is unchanged.`);
    },
    deleteClient(id: string) {
      const name = s.clients.find((c) => c.id === id)?.name;
      set((p) => ({ ...p, clients: p.clients.filter((c) => c.id !== id) }));
      log(`Would delete "${name}" with its details, brand files, people, photos and reference objects. ElevenLabs voices stay in the account.`);
    },
    saveBusiness(id: string, business: Client["business"]) {
      touch(id, (c) => ({ ...c, business }));
      log("Would update the client's business details.");
    },
    saveBrand(id: string, brand: Client["brand"]) {
      touch(id, (c) => ({ ...c, brand }));
      log("Would update the client's brand: logo files to storage, colors and tagline to the client row.");
    },
    savePerson(id: string, person: Person) {
      touch(id, (c) => ({
        ...c,
        people: c.people.some((p) => p.id === person.id) ? c.people.map((p) => (p.id === person.id ? person : p)) : [...c.people, person],
      }));
    },
    removePerson(id: string, personId: string) {
      touch(id, (c) => ({ ...c, people: c.people.filter((p) => p.id !== personId) }));
      log("Would remove a person and their photos. Their ElevenLabs voice stays in the account.");
    },
    setVoice(id: string, personId: string, voice: ElVoice) {
      touch(id, (c) => ({ ...c, people: c.people.map((p) => (p.id === personId ? { ...p, voiceId: voice.voice_id } : p)) }));
      log(`Would link ElevenLabs voice ${voice.voice_id} ("${voice.name}") to this person.`);
    },
    addVoice(v: ElVoice, usesSlot: boolean) {
      set((p) => ({
        ...p,
        voices: p.voices.some((x) => x.voice_id === v.voice_id) ? p.voices : [v, ...p.voices],
        subscription: usesSlot ? { ...p.subscription, voice_slots_used: p.subscription.voice_slots_used + 1 } : p.subscription,
      }));
    },
    saveObject(id: string, obj: RefObject) {
      touch(id, (c) => ({
        ...c,
        objects: c.objects.some((o) => o.id === obj.id) ? c.objects.map((o) => (o.id === obj.id ? obj : o)) : [...c.objects, obj],
      }));
    },
    removeObject(id: string, objId: string) {
      touch(id, (c) => ({ ...c, objects: c.objects.filter((o) => o.id !== objId) }));
      log("Would delete a reference object and its photos.");
    },

    createInvite(role: Role): Invite {
      const invite = { id: newId("inv"), role, link: `https://campaign-forge.example/join/${newId("t").slice(-8)}`, createdAt: today() };
      set((p) => ({ ...p, invites: [invite, ...p.invites] }));
      log(`Would create a ${role} invite link. No email is sent.`);
      return invite;
    },
    revokeInvite(inviteId: string) {
      set((p) => ({ ...p, invites: p.invites.filter((i) => i.id !== inviteId) }));
      log("Would revoke an invite link.");
    },
    setRole(memberId: string, role: Role) {
      set((p) => ({ ...p, members: p.members.map((m) => (m.id === memberId ? { ...m, role } : m)) }));
      log(`Would change a teammate's role to ${role}.`);
    },
    removeMember(memberId: string) {
      set((p) => ({ ...p, members: p.members.filter((m) => m.id !== memberId) }));
      log("Would remove a teammate's access.");
    },
    saveAccount(name: string, email: string) {
      set((p) => ({ ...p, members: p.members.map((m) => (m.you ? { ...m, name, email } : m)) }));
      log("Would update your name and email. A changed email gets a confirmation link first.");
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
