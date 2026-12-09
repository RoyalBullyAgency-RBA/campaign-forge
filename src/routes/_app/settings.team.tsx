import { createFileRoute } from "@tanstack/react-router";

import { TeamPage } from "@/components/app/AgencyPages";

export const Route = createFileRoute("/_app/settings/team")({
  head: () => ({ meta: [{ title: "Team · Campaign Forge" }] }),
  component: TeamPage,
});
