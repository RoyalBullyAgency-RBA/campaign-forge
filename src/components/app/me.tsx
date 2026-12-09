// The signed-in team member, for every page inside the app frame.
import { createContext, useContext } from "react";

import type { Me } from "@/domain/team";

export type Member = Extract<Me, { kind: "member" }>;

export const MeContext = createContext<Member | null>(null);

export function useMember(): Member {
  const me = useContext(MeContext);
  if (!me) throw new Error("useMember outside the app frame");
  return me;
}
