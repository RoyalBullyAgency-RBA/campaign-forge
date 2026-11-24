import { PageHeader } from "@/v2/components/Page";
import { displayName } from "@/v2/data";
import { useRouteClient } from "@/v2/layout/useRouteClient";

export default function ClientOverviewPage() {
  const client = useRouteClient();
  return <PageHeader title={displayName(client)} documentTitle={`Overview | ${displayName(client)}`} />;
}
