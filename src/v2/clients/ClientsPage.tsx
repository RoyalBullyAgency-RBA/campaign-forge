import { Link } from "react-router-dom";
import { Button } from "@/components/ui/button";
import { ClientLogo } from "@/v2/components/Logo";
import { PageHeader } from "@/v2/components/Page";
import { EmptyState, ErrorMessage, Loading } from "@/v2/components/States";
import { displayName, useClients } from "@/v2/data";

const addClient = (
  <Button asChild>
    <Link to="/v2/clients/new">Add client</Link>
  </Button>
);

export default function ClientsPage() {
  const clients = useClients();
  const empty = clients.data?.length === 0;

  return (
    <>
      {/* With no clients the empty state holds the button. */}
      <PageHeader title="Clients" actions={!empty && addClient} />
      {clients.isPending && <Loading what="Loading clients" />}
      {clients.isError && (
        <ErrorMessage error={clients.error} onRetry={() => void clients.refetch()} />
      )}
      {empty && (
        <EmptyState title="No clients yet" action={addClient}>
          Add the first one with only a name. The rest can be filled in later.
        </EmptyState>
      )}
      {!!clients.data?.length && (
        <ul aria-label="Clients" className="max-w-2xl divide-y border-y">
          {clients.data.map((client) => (
            <li key={client.id}>
              <Link
                to={`/v2/clients/${client.id}`}
                className="flex min-h-16 items-center gap-4 rounded-md px-2 py-3 text-sm font-medium transition-colors hover:bg-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring motion-reduce:transition-none"
              >
                <ClientLogo client={client} />
                <span className="min-w-0 break-words">{displayName(client)}</span>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </>
  );
}
