import { PageHeader } from "@/v2/components/Page";
import { displayName } from "@/v2/data";
import { useRouteClient } from "@/v2/layout/useRouteClient";

export default function DetailsPage() {
  const client = useRouteClient();
  return <PageHeader title="Details" documentTitle={`Details | ${displayName(client)}`} />;
}
