import { Link } from "react-router-dom";
import { Button } from "@/components/ui/button";
import { PageHeader, Section } from "@/v2/components/Page";
import { EmptyState, ErrorMessage, Loading } from "@/v2/components/States";
import { useClients } from "@/v2/data";
import { ApiKeys } from "./ApiKeys";
import { ClientRow } from "./ClientRow";

export default function DashboardPage() {
  return (
    <>
      <PageHeader title="Dashboard" />
      <ApiKeys />
      <Clients />
    </>
  );
}

function Clients() {
  const clients = useClients();
  const count = clients.data?.length;

  return (
    <Section
      title="Clients"
      description={count ? `${count} ${count === 1 ? "client" : "clients"}` : null}
    >
      {clients.isPending && <Loading what="Loading clients" />}
      {clients.isError && (
        <ErrorMessage error={clients.error} onRetry={() => void clients.refetch()} />
      )}
      {count === 0 && !clients.isError && (
        <EmptyState
          title="No clients yet"
          action={
            <Button asChild>
              <Link to="/v2/clients/new">Add client</Link>
            </Button>
          }
        >
          Add a client with only a name. The rest can be filled in later.
        </EmptyState>
      )}
      {!!count && (
        <ul className="divide-y">
          {clients.data?.map((client) => (
            <ClientRow key={client.id} client={client} />
          ))}
        </ul>
      )}
    </Section>
  );
}
