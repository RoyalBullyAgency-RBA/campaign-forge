import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { Check, Plus } from "lucide-react";

import { Button } from "@/components/ui/button";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { reelList, startReel } from "@/functions/reels";
import { APP_NAME } from "@/lib/app-name";
import { formatAgo } from "@/lib/time";
import { ClientHeading } from "@/ui/client-parts";
import { useTimeZone } from "@/ui/me-context";
import { HELP } from "@/ui/page";

// A client's Reels: each reel with where it is and when it was last edited, the last edited
// first, and New reel, which starts one on its first step. Nothing is posted from the app.
export const Route = createFileRoute("/_team/clients/$client/reels/")({
  loader: async ({ context, params }) => {
    if (!context.page) return null;
    return reelList({ data: { client: params.client } });
  },
  head: ({ match }) => ({
    meta: [
      {
        title: `${match.context.page ? `${match.context.page.client.name} reels · ` : ""}${APP_NAME}`,
      },
    ],
  }),
  component: Reels,
});

function Reels() {
  const { page } = Route.useRouteContext();
  const list = Route.useLoaderData();
  const navigate = useNavigate();
  const timeZone = useTimeZone();
  // Only a teammate sees a client's page, and the client's route found it for them.
  if (!page || !list) return null;
  const { client, readAt } = page;

  const start = async () => {
    const reel = await startReel({ data: { client: client.id } });
    await navigate({ to: "/clients/$client/reels/$reel", params: { client: client.id, reel } });
  };

  return (
    <>
      <ClientHeading client={client} readAt={readAt} />
      <section className="max-w-[64rem]" aria-labelledby="reels-heading">
        <header className="mb-3 flex flex-wrap items-end justify-between gap-x-6 gap-y-2">
          <div className="min-w-0">
            <h2 id="reels-heading" className="text-base font-semibold leading-6">
              Reels
            </h2>
            <p className={`${HELP} max-w-[70ch]`}>
              Short vertical videos, made one step at a time. Nothing is posted from here: you
              download the finished reel and post it yourself.
            </p>
          </div>
          <Button size="sm" onClick={start}>
            <Plus aria-hidden /> New reel
          </Button>
        </header>
        <div className="overflow-hidden rounded-lg border bg-card">
          <Table>
            <TableHeader>
              <TableRow className="hover:bg-transparent">
                <TableHead className="h-11 pl-4">Reel</TableHead>
                <TableHead className="h-11">Where it is</TableHead>
                <TableHead className="h-11 pr-4">Last edited</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {list.reels.length === 0 && (
                <TableRow className="hover:bg-transparent">
                  <TableCell colSpan={3} className="px-4 py-6 text-muted-foreground">
                    No reels yet. Start the first with New reel.
                  </TableCell>
                </TableRow>
              )}
              {list.reels.map((reel) => (
                <TableRow key={reel.id}>
                  <TableCell className="py-3 pl-4">
                    <Link
                      to="/clients/$client/reels/$reel"
                      params={{ client: client.id, reel: reel.id }}
                      className="font-semibold outline-none hover:underline focus-visible:ring-2 focus-visible:ring-ring"
                    >
                      {reel.title}
                    </Link>
                  </TableCell>
                  <TableCell className="py-3">
                    {reel.finished ? (
                      <span className="inline-flex items-center gap-1 rounded-md border px-1.5 py-0.5 text-xs font-medium">
                        <Check className="h-3 w-3" aria-hidden />
                        Finished
                      </span>
                    ) : (
                      <span className="text-muted-foreground">{reel.where}</span>
                    )}
                  </TableCell>
                  <TableCell className="py-3 pr-4 text-muted-foreground">
                    {formatAgo(new Date(reel.editedAt), new Date(list.readAt), timeZone)}
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      </section>
    </>
  );
}
