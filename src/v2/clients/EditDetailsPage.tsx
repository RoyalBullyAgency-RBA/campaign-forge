import { PageHeader } from "@/v2/components/Page";
import { displayName } from "@/v2/data";
import { useRouteClient } from "@/v2/layout/useRouteClient";

export default function EditDetailsPage() {
  const client = useRouteClient();
  return <PageHeader title="Edit details" documentTitle={`Edit details | ${displayName(client)}`} />;
}
