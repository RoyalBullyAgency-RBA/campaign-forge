// The guard every control's work runs behind. ./action.tsx has the button and the form built on
// it; a control that is neither, such as a switch that saves, calls this itself.
import { useHydrated } from "@tanstack/react-router";
import { useState } from "react";

import { showError } from "@/lib/show-error";

/**
 * A control's work, guarded. `run` does nothing until the page is hydrated, or while an earlier
 * run is still going: work that returns a promise is going until the promise settles. A promise
 * that rejects is shown to the person. `busy` says when the control should be off.
 */
export function useAction<A extends unknown[]>(work: (...args: A) => unknown) {
  const ready = useHydrated();
  const [running, setRunning] = useState(false);
  const busy = !ready || running;
  const run = (...args: A) => {
    if (busy) return;
    const result = work(...args);
    if (!(result instanceof Promise)) return;
    setRunning(true);
    void result.catch(showError).finally(() => setRunning(false));
  };
  return { run, busy };
}
