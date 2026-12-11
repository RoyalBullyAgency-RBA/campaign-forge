// PROTOTYPE, throwaway. In-memory state for the v2 mock, plus a log of what the real app would have done.
import { createContext, useContext, useEffect, useState, type ReactNode } from "react";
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
  type VoiceModelId,
} from "./data";
import { basisNow, clipValues, takeInUse, hasLive, newReel, picksKey, restoreValues, seedReels, settled, speakersOf, valuesOf, voicesKey, withLiveResults, type Clip, type LiveResults, type Reel, type StepKey } from "./reelData";
import { spendTake } from "./scenario";
import type { LiveTake } from "./live";

export type ViewAs = Role | "Not staff";
export type LogLine = { id: string; at: string; text: string };

type State = {
  clients: Client[];
  reels: Reel[];
  members: Member[];
  invites: Invite[];
  voices: ElVoice[];
  subscription: ElSubscription;
  // True once the voices and usage came from the real ElevenLabs account, through the dev server's proxy.
  live: boolean;
  viewAs: ViewAs;
  logLines: LogLine[];
};

const initial = (): State => {
  const clients = seedClients();
  return {
  clients,
  reels: seedReels(clients),
  members: seedMembers(),
  invites: [],
  voices: structuredClone(EL_VOICES),
  subscription: structuredClone(EL_SUBSCRIPTION),
  live: false,
  viewAs: "Owner",
  logLines: [],
  };
};

// How long each mock model "takes".
const WORK_MS: Record<StepKey, number> = { words: 1100, frame: 1600, video: 2600, overlay: 0, finish: 0 };
// The second stage of a clip's take: its voices going on. Picked up again after a closed tab, it is shown for longer.
const VOICES_MS = 1800;
const RESUME_MS = 4000;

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

  // The voice list and usage come from the real ElevenLabs account when the dev server's proxy has a key.
  // Without it, the mock account below stays. Reset reloads them.
  const loadAccount = () =>
    Promise.all([fetch("/api/el/voices"), fetch("/api/el/subscription")])
      .then(async ([v, u]) => {
        if (!v.ok || !u.ok) return;
        const voices = (await v.json()) as ElVoice[];
        const subscription = (await u.json()) as ElSubscription;
        set((p) => ({ ...p, voices, subscription, live: true }));
      })
      .catch(() => undefined);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(() => void loadAccount(), []);

  // Reels made with real calls are kept by the dev server: read them once, then send each one again when it changes.
  const [loaded, setLoaded] = useState(false);
  useEffect(() => {
    fetch("/api/live/reels")
      .then(async (r) => {
        if (!r.ok) return;
        const saved = Object.values((await r.json()) as Record<string, Reel>).map(settled);
        set((p) => ({ ...p, reels: [...p.reels.map((x) => saved.find((y) => y.id === x.id) ?? x), ...saved.filter((y) => !p.reels.some((x) => x.id === y.id))] }));
      })
      .catch(() => undefined)
      .finally(() => setLoaded(true));
  }, []);
  useEffect(() => {
    if (!loaded) return;
    const t = window.setTimeout(() => {
      for (const r of s.reels.filter(hasLive)) void fetch("/api/live/reels", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(r) }).catch(() => undefined);
    }, 600);
    return () => window.clearTimeout(t);
  }, [s.reels, loaded]);
  // Dev only: put a run's results back into a reel (window.__v2Restore("reel-id", results)).
  useEffect(() => {
    (window as unknown as { __v2Restore?: (id: string, res: LiveResults) => void }).__v2Restore = (id, res) => set((p) => ({ ...p, reels: p.reels.map((x) => (x.id === id ? withLiveResults(x, res) : x)) }));
  }, []);

  const touch = (id: string, fn: (c: Client) => Client) =>
    set((p) => ({ ...p, clients: p.clients.map((c) => (c.id === id ? { ...fn(c), updatedAt: now(), updatedBy: ME } : c)) }));

  return {
    ...s,
    log,
    reset: () => {
      set(initial());
      void loadAccount();
    },
    loadAccount,
    setViewAs: (viewAs: ViewAs) => set((p) => ({ ...p, viewAs })),

    createClient(name: string): string {
      const id = slugify(name, s.clients.map((c) => c.id));
      const c: Client = { id, name, createdAt: today(), updatedAt: now(), updatedBy: ME, business: emptyBusiness(), brand: emptyBrand(), people: [], objects: [], voiceModel: "eleven_v4" };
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
    setVoiceModel(id: string, model: VoiceModelId, name: string) {
      touch(id, (c) => ({ ...c, voiceModel: model }));
      log(`Would set this client's text-to-speech model to ${model} (${name}). Every voice-over and "Hear it" for the client uses it from now on.`);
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

    // ---- Reels ----
    createReel(c: Client): string {
      const r = newReel(c);
      set((p) => ({ ...p, reels: [r, ...p.reels] }));
      log(`Would insert an empty reel for ${c.name}.`);
      return r.id;
    },
    updateReel(id: string, fn: (r: Reel) => Reel) {
      // A draft isn't an edit yet: "Last edited" moves when something is saved or made (rule 2).
      set((p) => ({ ...p, reels: p.reels.map((r) => (r.id === id ? fn(r) : r)) }));
    },
    deleteReel(id: string) {
      set((p) => ({ ...p, reels: p.reels.filter((r) => r.id !== id) }));
      log("Would delete the reel and the files made for it.");
    },
    // Start a mock model run for one step. `apply` fills in what the model "made" when it finishes.
    // The output remembers the values and upstream versions it was made from, so changes later mark it out of date.
    runStep(id: string, key: StepKey, note: string | undefined, apply: (r: Reel) => Reel) {
      set((p) => ({
        ...p,
        reels: p.reels.map((r) => (r.id === id ? { ...r, updatedAt: now(), steps: { ...r.steps, [key]: { ...r.steps[key], working: true } } } : r)),
      }));
      window.setTimeout(() => {
        set((p) => ({
          ...p,
          reels: p.reels.map((r) => {
            if (r.id !== id || !r.steps[key].working) return r;
            const st = r.steps[key];
            const next = apply(r);
            return {
              ...next,
              updatedAt: now(),
              steps: { ...next.steps, [key]: { ...st, working: false, made: st.made + 1, madeWith: valuesOf(next, key), madeBasis: basisNow(next, key), notes: note ? [...st.notes, note] : st.notes } },
            };
          }),
        }));
      }, WORK_MS[key]);
    },
    // The same as runStep and runClip, but the work is a real call: the step stays "working" until it comes back.
    // A failure leaves everything as it was and says why in the log.
    runStepLive(id: string, key: StepKey, work: () => Promise<(r: Reel) => Reel>) {
      set((p) => ({ ...p, reels: p.reels.map((r) => (r.id === id ? { ...r, steps: { ...r.steps, [key]: { ...r.steps[key], working: true } } } : r)) }));
      work().then(
        (apply) =>
          set((p) => ({
            ...p,
            reels: p.reels.map((r) => {
              if (r.id !== id) return r;
              const st = r.steps[key];
              const next = apply(r);
              return { ...next, updatedAt: now(), steps: { ...next.steps, [key]: { ...st, working: false, made: st.made + 1, madeWith: valuesOf(next, key), madeBasis: basisNow(next, key) } } };
            }),
          })),
        (e: unknown) => {
          set((p) => ({ ...p, reels: p.reels.map((r) => (r.id === id ? { ...r, steps: { ...r.steps, [key]: { ...r.steps[key], working: false } } } : r)) }));
          log(`Real call failed: ${e instanceof Error ? e.message : String(e)}`);
        },
      );
    },
    runClipLive(id: string, clipId: string, work: () => Promise<LiveTake>) {
      const setClip = (r: Reel, fn: (k: Reel["video"]["clips"][number]) => Reel["video"]["clips"][number]): Reel => ({ ...r, video: { ...r.video, clips: r.video.clips.map((k) => (k.id === clipId ? fn(k) : k)) } });
      set((p) => ({ ...p, reels: p.reels.map((r) => (r.id === id ? setClip(r, (k) => ({ ...k, working: true })) : r)) }));
      work().then(
        (take) =>
          set((p) => ({
            ...p,
            reels: p.reels.map((r) => {
              if (r.id !== id) return r;
              const next = setClip(r, (k) => ({ ...k, working: false, takes: k.takes + 1, liveTakes: { ...(k.liveTakes ?? {}), [k.takes + 1]: take }, madeWith: clipValues(r, k), madeFrame: picksKey(r, k) }));
              const st = next.steps.video;
              return { ...next, updatedAt: now(), steps: { ...next.steps, video: { ...st, made: st.made + 1, madeWith: valuesOf(next, "video"), madeBasis: basisNow(next, "video") } } };
            }),
          })),
        (e: unknown) => {
          set((p) => ({ ...p, reels: p.reels.map((r) => (r.id === id ? setClip(r, (k) => ({ ...k, working: false })) : r)) }));
          log(`Real call failed: ${e instanceof Error ? e.message : String(e)}`);
        },
      );
    },
    // Make one clip again, in two stages that are each kept: the clip arrives, then its voices go on.
    // The Video step's version goes up with every clip take, so Finish sees the change.
    // The case picked in the bar decides how this try goes: Leonardo fails (no take, nothing charged), the lines are
    // heard wrong (the take is kept in the model's own voices), or the tab is closed after the clip arrived.
    runClip(id: string, clipId: string) {
      const how = spendTake();
      const setClip = (r: Reel, fn: (k: Clip) => Clip): Reel => ({ ...r, video: { ...r.video, clips: r.video.clips.map((k) => (k.id === clipId ? fn(k) : k)) } });
      const onReel = (fn: (r: Reel, c: Client | undefined) => Reel) => set((p) => ({ ...p, reels: p.reels.map((r) => (r.id === id ? { ...fn(r, p.clients.find((c) => c.id === r.clientId)), updatedAt: now() } : r)) }));
      // The take counts once its voices are on, or once it's known they can't go on.
      const finish = (voicesOff: boolean) =>
        onReel((r, c) => {
          const next = setClip(r, (k) => {
            if (!k.working) return k;
            // Each take keeps what it was made from, the one in use until now included.
            const was = takeInUse(k);
            const madeOf = { ...(k.madeOf ?? {}), ...(k.takes && !k.madeOf?.[was] ? { [was]: { with: k.madeWith, frame: k.madeFrame } } : {}), [k.takes + 1]: { with: clipValues(r, k), frame: picksKey(r, k) } };
            return { ...k, working: false, stage: undefined, takes: k.takes + 1, inUse: undefined, madeOf, madeWith: clipValues(r, k), madeFrame: picksKey(r, k), voicesOf: c ? voicesKey(c, k) : undefined, voicesOff };
          });
          const st = next.steps.video;
          return { ...next, steps: { ...next.steps, video: { ...st, made: st.made + 1, madeWith: valuesOf(next, "video"), madeBasis: basisNow(next, "video") } } };
        });
      onReel((r) => setClip(r, (k) => ({ ...k, working: true, stage: "making", startedAt: Date.now(), failed: undefined })));
      window.setTimeout(() => {
        if (how === "refused") {
          onReel((r) => setClip(r, (k) => (k.working ? { ...k, working: false, stage: undefined, failed: "Leonardo stopped with an error before the clip was made, so nothing was charged." } : k)));
          log("Would keep the failed try with Leonardo's own message, and charge nothing: Leonardo bills a clip only when it's made.");
          return;
        }
        const reel = s.reels.find((r) => r.id === id);
        const client = s.clients.find((c) => c.id === reel?.clientId);
        const clip = reel?.video.clips.find((k) => k.id === clipId);
        if (!client || !clip || speakersOf(client, clip).length === 0) return finish(false);
        onReel((r) => setClip(r, (k) => (k.working ? { ...k, stage: how === "closed" ? "resume" : "voices" } : k)));
        if (how === "closed") log("Would find the take saved at \"clip arrived\" when the reel is opened again, and carry on from there: transcription and Voice Changer only. Leonardo isn't called or paid again.");
        window.setTimeout(() => {
          finish(how === "misheard");
          if (how === "misheard") log("Would keep the take in the model's own voices: the transcription didn't match the lines, so no line could be given to its speaker.");
        }, how === "closed" ? RESUME_MS : VOICES_MS);
      }, WORK_MS.video);
    },
    // "Use this take": an earlier take is the one in use again, judged by what it was made from. Clips that start
    // where this one ends were made from one of its takes, so they're fine again if it's the take they were made from.
    useTake(id: string, clipId: string, n: number) {
      const setClip = (r: Reel, fn: (k: Clip) => Clip): Reel => ({ ...r, video: { ...r.video, clips: r.video.clips.map((k) => (k.id === clipId ? fn(k) : k)) } });
      set((p) => ({
        ...p,
        reels: p.reels.map((r) => {
          if (r.id !== id) return r;
          const next = setClip(r, (k) => {
            const was = takeInUse(k);
            const madeOf = { ...(k.madeOf ?? {}), ...(!k.madeOf?.[was] ? { [was]: { with: k.madeWith, frame: k.madeFrame } } : {}) };
            const rec = madeOf[n] ?? { with: k.madeWith, frame: k.madeFrame };
            return { ...k, inUse: n === k.takes ? undefined : n, madeOf, madeWith: rec.with, madeFrame: rec.frame };
          });
          const st = next.steps.video;
          return { ...next, steps: { ...next.steps, video: { ...st, made: st.made + 1, madeWith: valuesOf(next, "video"), madeBasis: basisNow(next, "video") } } };
        }),
      }));
      log(`Would make take ${n} the one in use. Every take is kept, with what it was made from.`);
    },
    // The voices again on the take as it is: the same video and lips, each speaker's lines through Voice Changer again.
    redoVoices(id: string, clipId: string) {
      const setClip = (r: Reel, fn: (k: Clip) => Clip): Reel => ({ ...r, video: { ...r.video, clips: r.video.clips.map((k) => (k.id === clipId ? fn(k) : k)) } });
      const onReel = (fn: (r: Reel, c: Client | undefined) => Reel) => set((p) => ({ ...p, reels: p.reels.map((r) => (r.id === id ? { ...fn(r, p.clients.find((c) => c.id === r.clientId)), updatedAt: now() } : r)) }));
      onReel((r) => setClip(r, (k) => ({ ...k, working: true, stage: "redo", startedAt: Date.now(), failed: undefined })));
      log("Would step the take back to \"clip arrived\" and put the voices on again: transcription, then Voice Changer once per speaker, on the clip's own sound. Leonardo isn't called, so the video and the lips stay exactly as they are.");
      window.setTimeout(() => {
        onReel((r, c) => {
          const next = setClip(r, (k) => (k.working ? { ...k, working: false, stage: undefined, voicesOf: c ? voicesKey(c, k) : undefined, voicesOff: false } : k));
          const st = next.steps.video;
          return { ...next, steps: { ...next.steps, video: { ...st, made: st.made + 1, madeWith: valuesOf(next, "video"), madeBasis: basisNow(next, "video") } } };
        });
      }, VOICES_MS);
    },
    // "Looks good" and "Save": take the step's current values and latest output.
    acceptStep(id: string, key: StepKey) {
      set((p) => ({
        ...p,
        reels: p.reels.map((r) => {
          if (r.id !== id) return r;
          const st = r.steps[key];
          // Steps nothing generates (Words, Finish) count as made from what's upstream when accepted.
          const fresh = key === "words" || key === "overlay" || key === "finish";
          const made = fresh ? Math.max(1, st.made) : st.made;
          const madeBasis = fresh ? basisNow(r, key) : st.madeBasis ?? {};
          // Saving the cover records what was in use, for its history.
          const cv = r.cover;
          const snap = key === "frame" && (cv.source === "generate" ? (cv.generated ?? 0) > 0 : !!cv.imageId)
            ? [...(cv.saves ?? []), { picture: cv.source === "generate" ? `generated:${cv.generated}` : `image:${cv.imageId}`, look: cv.hook.source === "generate" && cv.hook.current ? cv.hook.current : null, hookUpload: cv.hook.source === "upload" ? cv.hook.uploadUrl : null, at: now() }]
            : cv.saves;
          return {
            ...r,
            cover: { ...cv, saves: snap },
            writtenFrom: key === "words" ? r.words.topic : r.writtenFrom,
            writtenKind: key === "words" ? r.words.kind : r.writtenKind,
            updatedAt: now(),
            steps: { ...r.steps, [key]: { ...st, made, madeBasis, madeWith: fresh ? valuesOf(r, key) : st.madeWith, accepted: { values: valuesOf(r, key), made, basis: madeBasis } } },
          };
        }),
      }));
    },
    // Back to the last accepted values and output.
    discardStep(id: string, key: StepKey) {
      set((p) => ({
        ...p,
        reels: p.reels.map((r) => {
          const acc = r.steps[key].accepted;
          if (r.id !== id || !acc) return r;
          const restored = restoreValues(r, key, acc.values);
          const back = key === "words" ? { ...restored, writtenFrom: restored.words.topic, writtenKind: restored.words.kind } : restored;
          return { ...back, updatedAt: now(), steps: { ...back.steps, [key]: { ...back.steps[key], made: acc.made, madeWith: acc.values, madeBasis: acc.basis } } };
        }),
      }));
    },

    createInvite(role: Role): Invite {
      const invite = { id: newId("inv"), role, link: `https://app.campaignforgehq.com/join/${newId("t").slice(-8)}`, createdAt: today() };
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
