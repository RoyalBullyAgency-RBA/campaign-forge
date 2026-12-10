import { createFileRoute, Link } from "@tanstack/react-router";

import { buttonVariants } from "@/components/ui/button";
import type { ClientSummary } from "@/functions/clients";
import { APP_NAME } from "@/lib/app-name";
import { editedAgo, FACT_LABEL, isReady, needs } from "@/lib/clients";
import { cn } from "@/lib/utils";
import { ClientMark, DoubtsBadge } from "@/ui/client-parts";
import { useClients } from "@/ui/clients-context";
import { useTimeZone } from "@/ui/me-context";
import { HELP, PageHeader, Panel } from "@/ui/page";

// The agency's first page: how many clients are ready for content, what the rest still need, the
// clients edited last, and the facts someone marked Not sure, with their notes and sources.
export const Route = createFileRoute("/_team/dashboard")({
  head: () => ({ meta: [{ title: `Dashboard · ${APP_NAME}` }] }),
  component: Dashboard,
});

/** How many of the clients edited last the dashboard lists. */
const RECENT = 5;

const ROW = "flex items-center gap-3 border-b px-4 py-3 last:border-b-0";

function Dashboard() {
  const { clients } = useClients();
  const ready = clients.filter(isReady).length;
  return (
    <>
      <PageHeader
        title="Dashboard"
        description={
          clients.length === 0
            ? "No clients yet."
            : `${ready} of ${clients.length} clients are ready for content.`
        }
      />
      <div className="grid items-start gap-8 lg:grid-cols-[minmax(0,42rem)_minmax(0,1fr)]">
        <div className="min-w-0 space-y-8">
          <NotReady clients={clients} />
          <RecentlyEdited clients={clients} />
        </div>
        <FactsToCheck clients={clients} />
      </div>
    </>
  );
}

function NotReady({ clients }: { clients: ClientSummary[] }) {
  // The ones added first have waited longest.
  const waiting = clients
    .filter((client) => !isReady(client))
    .sort((a, b) => a.addedAt.localeCompare(b.addedAt) || a.id.localeCompare(b.id));
  return (
    <Panel
      title="Not ready yet"
      description="A client is ready once it has the name in content and a phone number."
    >
      {waiting.length === 0 ? (
        <p className={cn(HELP, "px-4 py-3")}>
          {clients.length === 0 ? "No clients yet." : "Every client is ready."}
        </p>
      ) : (
        <ul aria-label="Not ready yet">
          {waiting.map((client) => (
            <li key={client.id} className={ROW}>
              <ClientMark client={client} />
              <span className="min-w-0 flex-1">
                <span className="block truncate text-sm font-semibold">{client.name}</span>
                {/* All of it, on as many lines as it takes: it's what the client still needs. */}
                <span className="block text-[0.8125rem] text-pretty text-muted-foreground">
                  {needs(client)}
                </span>
              </span>
              <Link
                to="/clients/$client/profile"
                params={{ client: client.id }}
                search={{ edit: "business" }}
                className={buttonVariants({ variant: "outline", size: "sm" })}
              >
                Add details
              </Link>
            </li>
          ))}
        </ul>
      )}
    </Panel>
  );
}

function RecentlyEdited({ clients }: { clients: ClientSummary[] }) {
  const { readAt } = useClients();
  const timeZone = useTimeZone();
  const recent = [...clients]
    .sort((a, b) => b.editedAt.localeCompare(a.editedAt) || a.id.localeCompare(b.id))
    .slice(0, RECENT);
  if (recent.length === 0) return null;
  return (
    <Panel title="Recently edited">
      <ul aria-label="Recently edited">
        {recent.map((client) => (
          <li key={client.id} className={ROW}>
            <ClientMark client={client} />
            <Link
              to="/clients/$client/profile"
              params={{ client: client.id }}
              className="min-w-0 flex-1 truncate text-sm font-semibold outline-none hover:underline focus-visible:ring-2 focus-visible:ring-ring"
            >
              {client.name}
            </Link>
            <span className="shrink-0 text-[0.8125rem] text-muted-foreground">
              {editedAgo(client, readAt, timeZone)}
            </span>
          </li>
        ))}
      </ul>
    </Panel>
  );
}

function FactsToCheck({ clients }: { clients: ClientSummary[] }) {
  const doubted = clients.filter((client) => client.doubts.length > 0);
  return (
    <Panel title="Facts to check" description="Entries someone marked not sure.">
      {doubted.length === 0 ? (
        <p className={cn(HELP, "px-4 py-3")}>Nothing is marked not sure.</p>
      ) : (
        <ul aria-label="Facts to check">
          {doubted.map((client) => (
            <li key={client.id} className="border-b px-4 py-3 last:border-b-0">
              <div className="flex items-center gap-3">
                <Link
                  to="/clients/$client/profile"
                  params={{ client: client.id }}
                  className="min-w-0 flex-1 truncate text-sm font-semibold outline-none hover:underline focus-visible:ring-2 focus-visible:ring-ring"
                >
                  {client.name}
                </Link>
                <DoubtsBadge count={client.doubts.length} counted="to check" />
              </div>
              <dl className="mt-1.5 space-y-1">
                {client.doubts.map((doubt) => (
                  <div key={doubt.fact} className="text-[0.8125rem] leading-5">
                    <dt className="font-medium">{FACT_LABEL[doubt.fact]}</dt>
                    <dd className="text-muted-foreground">
                      {doubt.note && <span className="block">{doubt.note}</span>}
                      {doubt.source && <span className="block">Source: {doubt.source}</span>}
                    </dd>
                  </div>
                ))}
              </dl>
            </li>
          ))}
        </ul>
      )}
    </Panel>
  );
}
