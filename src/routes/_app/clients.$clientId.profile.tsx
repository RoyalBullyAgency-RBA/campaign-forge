import { createFileRoute } from "@tanstack/react-router";
import { z } from "zod";

import { ProfilePage } from "@/components/app/ClientPages";

export const Route = createFileRoute("/_app/clients/$clientId/profile")({
  // ?edit=1 opens Business for editing.
  validateSearch: z.object({ edit: z.literal(1).optional() }),
  head: () => ({ meta: [{ title: "Profile · Campaign Forge" }] }),
  component: Profile,
});

function Profile() {
  const { clientId } = Route.useParams();
  const { edit } = Route.useSearch();
  return <ProfilePage key={clientId} clientId={clientId} edit={edit === 1} />;
}
