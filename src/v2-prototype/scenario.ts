// PROTOTYPE, throwaway: cases the made-up data never runs into by itself, switched on from the bar at the bottom.
// Each one is used up by the next Generate or Save, then goes back to the plain case.
import { useSyncExternalStore } from "react";

// What the next clip's Generate runs into.
export type TakeCase = "works" | "refused" | "misheard" | "closed";
export const TAKE_CASES: { id: TakeCase; label: string }[] = [
  { id: "works", label: "Works" },
  { id: "refused", label: "Leonardo fails" },
  { id: "misheard", label: "Lines heard wrong" },
  { id: "closed", label: "Tab closed halfway" },
];
type State = { take: TakeCase; teammateFirst: boolean };

let state: State = { take: "works", teammateFirst: false };
const subs = new Set<() => void>();
const set = (patch: Partial<State>) => {
  state = { ...state, ...patch };
  subs.forEach((f) => f());
};

export const useScenario = () =>
  useSyncExternalStore(
    (f) => {
      subs.add(f);
      return () => subs.delete(f);
    },
    () => state,
  );
export const setScenario = set;
export function spendTake(): TakeCase {
  const t = state.take;
  if (t !== "works") set({ take: "works" });
  return t;
}
export function spendTeammateFirst(): boolean {
  const t = state.teammateFirst;
  if (t) set({ teammateFirst: false });
  return t;
}
