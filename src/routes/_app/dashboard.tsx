import { createFileRoute } from "@tanstack/react-router";

import { DashboardPage } from "@/components/app/AgencyPages";

export const Route = createFileRoute("/_app/dashboard")({
  head: () => ({ meta: [{ title: "Dashboard · Campaign Forge" }] }),
  component: DashboardPage,
});
