import { createFileRoute } from "@tanstack/react-router";

import { APP_NAME } from "@/lib/app-name";
import { PageHeader } from "@/ui/page";

// The agency's first page. What each client still needs comes here once there are clients.
export const Route = createFileRoute("/_team/dashboard")({
  head: () => ({ meta: [{ title: `Dashboard · ${APP_NAME}` }] }),
  component: Dashboard,
});

function Dashboard() {
  return <PageHeader title="Dashboard" description="No clients yet." />;
}
