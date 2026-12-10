// Every client, as the frame read them, for any page inside the frame to list.
import { createContext, useContext } from "react";

import type { ClientList } from "@/functions/clients";

export const ClientsContext = createContext<ClientList | null>(null);

/** Every client, and the time they were read at. Only pages inside the frame ask. */
export function useClients(): ClientList {
  const list = useContext(ClientsContext);
  if (!list) throw new Error("useClients() is for pages inside the frame.");
  return list;
}
