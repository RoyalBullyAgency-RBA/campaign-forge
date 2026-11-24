import { Link, Outlet, useParams } from "react-router-dom";
import { Button } from "@/components/ui/button";
import { PageHeader } from "@/v2/components/Page";
import { ErrorMessage, Loading } from "@/v2/components/States";
import { useClient } from "@/v2/data";

/** Loads the client in the address, and gives it to the page through useRouteClient. */
export function ClientRoute() {
  const { id = "" } = useParams();
  const client = useClient(id);

  if (client.data) return <Outlet key={id} context={client.data} />;
  if (client.isPending) return <Loading what="Opening client" />;
  if (client.isError) {
    return (
      <>
        <PageHeader title="Client" />
        <ErrorMessage error={client.error} onRetry={() => void client.refetch()} />
      </>
    );
  }
  return (
    <>
      <PageHeader
        title="This client doesn't exist"
        description="It may have been deleted, or it was added in another browser."
      />
      <Button asChild variant="outline">
        <Link to="/v2/clients">See all clients</Link>
      </Button>
    </>
  );
}
