import { createFileRoute } from "@tanstack/react-router";

import { ClientsPage } from "@/components/app/AgencyPages";

export const Route = createFileRoute("/_app/clients/")({
  head: () => ({ meta: [{ title: "Clients · Campaign Forge" }] }),
  component: ClientsPage,
});
