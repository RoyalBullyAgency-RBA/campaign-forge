import { createFileRoute, Link } from "@tanstack/react-router";
import { Plus } from "lucide-react";
import { useState } from "react";

import { Button } from "@/components/ui/button";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { APP_NAME } from "@/lib/app-name";
import { editedAgo, isReady, needs } from "@/lib/clients";
import { formatDay } from "@/lib/time";
import { ClientMark, DoubtsBadge } from "@/ui/client-parts";
import { useClients } from "@/ui/clients-context";
import { useTimeZone } from "@/ui/me-context";
import { NewClientDialog } from "@/ui/new-client";
import { PageHeader } from "@/ui/page";

// Every client the agency has, what each still needs, how many of its facts are marked Not sure,
// and New client.
export const Route = createFileRoute("/_team/clients/")({
  head: () => ({ meta: [{ title: `Clients · ${APP_NAME}` }] }),
  component: Clients,
});

const counted = (count: number) => `${count} ${count === 1 ? "client" : "clients"}.`;

function Clients() {
  const { clients, readAt } = useClients();
  const timeZone = useTimeZone();
  const [adding, setAdding] = useState(false);
  return (
    <>
      <PageHeader
        title="Clients"
        description={counted(clients.length)}
        actions={
          <Button onClick={() => setAdding(true)}>
            <Plus aria-hidden /> New client
          </Button>
        }
      />
      <NewClientDialog open={adding} onOpenChange={setAdding} />
      <div className="overflow-hidden rounded-lg border bg-card">
        <Table>
          <TableHeader>
            <TableRow className="hover:bg-transparent">
              <TableHead className="h-11 pl-4">Client</TableHead>
              <TableHead className="h-11">Ready</TableHead>
              <TableHead className="h-11">To check</TableHead>
              <TableHead className="h-11">Added</TableHead>
              <TableHead className="h-11 pr-4">Last edited</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {clients.length === 0 && (
              <TableRow className="hover:bg-transparent">
                <TableCell colSpan={5} className="px-4 py-6 text-muted-foreground">
                  No clients yet. Add the first with New client.
                </TableCell>
              </TableRow>
            )}
            {clients.map((client) => (
              <TableRow key={client.id}>
                <TableCell className="py-3 pl-4">
                  <Link
                    to="/clients/$client/profile"
                    params={{ client: client.id }}
                    className="inline-flex items-center gap-2.5 font-semibold outline-none hover:underline focus-visible:ring-2 focus-visible:ring-ring"
                  >
                    <ClientMark client={client} />
                    {client.name}
                  </Link>
                </TableCell>
                <TableCell className="py-3">
                  {isReady(client) ? (
                    <span className="inline-flex items-center rounded-md border px-1.5 py-0.5 text-xs font-medium">
                      Ready
                    </span>
                  ) : (
                    <span className="text-muted-foreground">{needs(client)}</span>
                  )}
                </TableCell>
                <TableCell className="py-3 text-muted-foreground">
                  {client.doubts.length === 0 ? (
                    "None"
                  ) : (
                    <DoubtsBadge
                      count={client.doubts.length}
                      counted={client.doubts.length === 1 ? "fact" : "facts"}
                    />
                  )}
                </TableCell>
                <TableCell className="py-3 text-muted-foreground">
                  {formatDay(new Date(client.addedAt), timeZone)}
                </TableCell>
                <TableCell className="py-3 pr-4 text-muted-foreground">
                  {editedAgo(client, readAt, timeZone)}
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </div>
    </>
  );
}
