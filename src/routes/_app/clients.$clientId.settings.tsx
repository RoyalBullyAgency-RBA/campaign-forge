import { createFileRoute } from "@tanstack/react-router";

import { ClientSettingsPage } from "@/components/app/ClientPages";

export const Route = createFileRoute("/_app/clients/$clientId/settings")({
  head: () => ({ meta: [{ title: "Client settings · Campaign Forge" }] }),
  component: Settings,
});

function Settings() {
  const { clientId } = Route.useParams();
  return <ClientSettingsPage key={clientId} clientId={clientId} />;
}
