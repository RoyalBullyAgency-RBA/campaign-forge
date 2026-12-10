// The teammate on this page, and the time zone to write times in, for any page inside the frame
// to read.
import { createContext, useContext } from "react";

import type { Me } from "@/functions/session";

export const MeContext = createContext<Me | null>(null);

/** The teammate on this page. Only pages inside the frame, which shows only to a teammate, ask. */
export function useMe(): Me {
  const me = useContext(MeContext);
  if (!me) throw new Error("useMe() is for pages inside the frame, which only a teammate sees.");
  return me;
}

export const TimeZoneContext = createContext<string | null>(null);

/** The time zone the frame's pages write times in: the browser's, once it has said it. */
export function useTimeZone(): string {
  const zone = useContext(TimeZoneContext);
  if (!zone) throw new Error("useTimeZone() is for pages inside the frame.");
  return zone;
}
