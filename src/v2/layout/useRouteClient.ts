import { useOutletContext } from "react-router-dom";
import type { Client } from "@/v2/data";

/** The client in the address, for pages under /v2/clients/:id. It's always there. */
export const useRouteClient = () => useOutletContext<Client>();
