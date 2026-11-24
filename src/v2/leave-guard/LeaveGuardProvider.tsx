import { useCallback, useContext, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { parsePath, UNSAFE_NavigationContext, useLocation, type Navigator, type To } from "react-router-dom";
import { ConfirmDialog } from "@/v2/components/ConfirmDialog";
import { beforeRouterPopState } from "./popstate";
import { LeaveGuardContext, type Address, type Guard } from "./useLeaveGuard";

const here = (): Address => ({
  pathname: window.location.pathname,
  search: window.location.search,
});

/** React Router numbers its history entries here; it's how back and forward are told apart. */
const entry = (): number | undefined => (window.history.state as { idx?: number } | null)?.idx;

/**
 * Asks before anything inside it leaves a page with unsaved changes. The app uses BrowserRouter,
 * which has no blocker, so links and navigate() go through a navigator of our own, and the
 * browser's back and forward are undone until the person has answered.
 */
export function LeaveGuardProvider({ children }: { children: ReactNode }) {
  const navigation = useContext(UNSAFE_NavigationContext);
  const location = useLocation();
  const guards = useRef(new Set<Guard>());
  const answer = useRef<((leave: boolean) => void) | null>(null);
  const [asking, setAsking] = useState(false);

  const mustAsk = useCallback((to?: Address) => {
    const from = here();
    const samePage = to && to.pathname === from.pathname && to.search === from.search;
    return !samePage && [...guards.current].some((guard) => guard.holds(to));
  }, []);

  const ask = useCallback(
    () =>
      new Promise<boolean>((resolve) => {
        answer.current?.(false);
        answer.current = resolve;
        setAsking(true);
      }),
    [],
  );

  const reply = useCallback((leave: boolean) => {
    answer.current?.(leave);
    answer.current = null;
    setAsking(false);
  }, []);

  const register = useCallback((guard: Guard) => {
    guards.current.add(guard);
    return () => void guards.current.delete(guard);
  }, []);

  const guard = useMemo(
    () => ({ register, mayLeave: async () => !mustAsk() || ask() }),
    [register, mustAsk, ask],
  );

  const guarded = useMemo(() => {
    const base = navigation.navigator;
    const unlessHeld =
      (go: Navigator["push"]): Navigator["push"] =>
      (to: To, state, options) => {
        const path = typeof to === "string" ? parsePath(to) : to;
        const { pathname, search } = here();
        const target = { pathname: path.pathname ?? pathname, search: path.search ?? (path.pathname ? "" : search) };
        if (!mustAsk(target)) return go(to, state, options);
        void ask().then((leave) => leave && go(to, state, options));
      };
    const navigator = Object.assign(Object.create(base) as Navigator, {
      push: unlessHeld(base.push),
      replace: unlessHeld(base.replace),
    });
    return { ...navigation, navigator };
  }, [navigation, mustAsk, ask]);

  const current = useRef(0);
  useLayoutEffect(() => {
    current.current = entry() ?? 0;
  }, [location]);

  useLayoutEffect(() => {
    let letThrough = false;
    let returning = false;
    let timer = 0;

    // Goes back to the entry on screen, checking until it's there: a person can press Back again
    // while this is on its way.
    const returnToPage = () => {
      window.clearTimeout(timer);
      const away = (entry() ?? current.current) - current.current;
      returning = away !== 0;
      if (!returning) return;
      window.history.go(-away);
      timer = window.setTimeout(returnToPage, 150);
    };

    const leaveBy = (steps: number) => {
      if (returning) return void window.setTimeout(() => leaveBy(steps), 20);
      letThrough = true;
      window.history.go(steps);
    };

    const onPopState = (event: PopStateEvent) => {
      const at = entry();
      if (at === undefined) return;
      const away = at - current.current;
      if (returning) {
        event.stopImmediatePropagation();
        if (away === 0) returnToPage();
        return;
      }
      if (letThrough) {
        letThrough = false;
        return;
      }
      if (away === 0 || ![...guards.current].some((g) => g.holds(here()))) return;
      event.stopImmediatePropagation();
      returnToPage();
      void ask().then((leave) => leave && leaveBy(away));
    };

    const onBeforeUnload = (event: BeforeUnloadEvent) => {
      if (mustAsk()) event.preventDefault();
    };

    const stop = beforeRouterPopState(onPopState);
    window.addEventListener("beforeunload", onBeforeUnload);
    return () => {
      window.clearTimeout(timer);
      stop();
      window.removeEventListener("beforeunload", onBeforeUnload);
    };
  }, [ask, mustAsk]);

  return (
    <LeaveGuardContext.Provider value={guard}>
      <UNSAFE_NavigationContext.Provider value={guarded}>
        {children}
        <ConfirmDialog
          open={asking}
          onOpenChange={(open) => !open && reply(false)}
          title="Leave without saving?"
          description="What you typed here will be lost."
          confirmLabel="Leave"
          cancelLabel="Keep editing"
          destructive
          onConfirm={() => reply(true)}
        />
      </UNSAFE_NavigationContext.Provider>
    </LeaveGuardContext.Provider>
  );
}
