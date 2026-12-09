// The teammate on this page, for any page inside the frame to read.
import { createContext, useContext } from "react";

import type { Me } from "@/functions/session";

export const MeContext = createContext<Me | null>(null);

/** The teammate on this page. Only pages inside the frame, which shows only to a teammate, ask. */
export function useMe(): Me {
  const me = useContext(MeContext);
  if (!me) throw new Error("useMe() is for pages inside the frame, which only a teammate sees.");
  return me;
}
