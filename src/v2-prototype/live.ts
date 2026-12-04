// PROTOTYPE, throwaway: the switch between mocked and real Generate buttons, and the calls to the dev server's
// /api/live jobs (prototype-live.ts). Off by default; the bar shows what's been spent.
import { useSyncExternalStore } from "react";

export type LiveRef = { file: string } | { generated: string };
export type LiveTake = { video: string; raw: string; first: string; last: string; heard: string; segments: { name: string; from: number; to: number }[]; dollars: number };
type State = { on: boolean; ready: boolean; spent: number; step: string | null };

const KEY = "v2-live";
let state: State = { on: localStorage.getItem(KEY) === "on", ready: false, spent: 0, step: null };
const subs = new Set<() => void>();
const set = (patch: Partial<State>) => {
  state = { ...state, ...patch };
  subs.forEach((f) => f());
};

export const useLive = () =>
  useSyncExternalStore(
    (f) => {
      subs.add(f);
      return () => subs.delete(f);
    },
    () => state,
  );
export const liveOn = () => state.on && state.ready;
export function setLive(on: boolean) {
  localStorage.setItem(KEY, on ? "on" : "off");
  set({ on });
}

export async function refreshLive() {
  try {
    const r = await fetch("/api/live/status");
    const d = (await r.json()) as { ready: boolean; spent: number };
    set({ ready: d.ready, spent: d.spent });
  } catch {
    set({ ready: false });
  }
}
void refreshLive();

// Start a job and wait for it, reporting each step it's on.
export async function runLive<T>(kind: "cover" | "hook" | "clip", payload: unknown): Promise<T> {
  const r = await fetch(`/api/live/${kind}`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(payload) });
  const { id, error } = (await r.json()) as { id?: string; error?: string };
  if (!id) throw new Error(error ?? `Couldn't start the ${kind}`);
  for (;;) {
    await new Promise((ok) => setTimeout(ok, 3000));
    const j = (await (await fetch(`/api/live/job/${id}`)).json()) as { status: string; step: string; result?: T; error?: string };
    set({ step: `${kind}: ${j.step}` });
    if (j.status === "done") {
      set({ step: null });
      void refreshLive();
      return j.result as T;
    }
    if (j.status === "failed") {
      set({ step: null });
      void refreshLive();
      throw new Error(j.error ?? `The ${kind} failed`);
    }
  }
}

// A photo the server can read: a Profile photo in public/v2-seed, or a file the server made.
export const fileRef = (url: string | undefined): LiveRef | null => (url && (url.startsWith("/v2-seed/") || url.startsWith("/api/live/media/")) ? { file: url } : null);
