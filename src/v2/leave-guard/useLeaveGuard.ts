import { createContext, useCallback, useContext, useLayoutEffect, useRef } from "react";
import { useSignOut } from "@/v2/data";

export type Address = { pathname: string; search: string };

/** `holds` says whether leaving for an address, or leaving the app, would lose something. */
export type Guard = { holds: (to?: Address) => boolean };

export const LeaveGuardContext = createContext<{
  register: (guard: Guard) => () => void;
  mayLeave: () => Promise<boolean>;
}>({ register: () => () => {}, mayLeave: async () => true });

/**
 * Warns before leaving while `dirty`, however the person leaves. `allow` names addresses that keep
 * what was typed, such as the form's own other tabs.
 *
 * Returns `release`: call it once the save has worked, just before navigating on.
 */
export function useLeaveGuard(
  dirty: boolean,
  { allow }: { allow?: (to: Address) => boolean } = {},
): () => void {
  const { register } = useContext(LeaveGuardContext);
  const now = useRef({ dirty, allow, released: false });

  useLayoutEffect(() => {
    // Released until what's on screen is clean again, such as after the save's own refresh.
    now.current = { dirty, allow, released: dirty && now.current.released };
  });

  useLayoutEffect(
    () =>
      register({
        holds: (to) => {
          const { dirty: unsaved, allow: keeps, released } = now.current;
          return unsaved && !released && !(to && keeps?.(to));
        },
      }),
    [register],
  );

  return useCallback(() => {
    now.current.released = true;
  }, []);
}

/** Signs out, asking first when something is unsaved. */
export function useGuardedSignOut() {
  const { mayLeave } = useContext(LeaveGuardContext);
  const signOut = useSignOut();
  return async () => {
    if (await mayLeave()) await signOut();
  };
}
