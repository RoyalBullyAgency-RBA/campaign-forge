// The small parts every page shows a client with: its letters, whether it's ready, how many of
// its facts are marked Not sure, and the heading of each of its own pages.
import { AlertCircle, AlertTriangle, Check } from "lucide-react";

import type { ClientSummary } from "@/functions/clients";
import { editedAgo, isReady, needsInShort, type ReadyFacts } from "@/lib/clients";
import { initials } from "@/lib/people";
import { formatDay } from "@/lib/time";
import { cn } from "@/lib/utils";

import { useTimeZone } from "./me-context";
import { HELP } from "./page";

/** The client's letters on a plain square, never its brand's colour. */
export function ClientMark({
  client,
  size = "sm",
}: {
  client: Pick<ClientSummary, "name">;
  size?: "sm" | "md" | "lg";
}) {
  return (
    <span
      aria-hidden
      className={cn(
        "inline-flex shrink-0 items-center justify-center rounded-md border bg-muted font-semibold text-muted-foreground",
        size === "sm" && "h-6 w-6 text-[0.625rem]",
        size === "md" && "h-8 w-8 text-xs",
        size === "lg" && "h-10 w-10 text-sm",
      )}
    >
      {initials(client.name)}
    </span>
  );
}

/** "Ready" with a tick, or what the client still needs, on a badge. */
export function ReadyBadge({ client }: { client: ReadyFacts }) {
  if (isReady(client)) {
    return (
      <span className="inline-flex items-center gap-1 rounded-md border px-1.5 py-0.5 text-xs font-medium text-foreground">
        <Check className="h-3 w-3" aria-hidden />
        Ready
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1 rounded-md border border-amber-400/60 bg-amber-400/10 px-1.5 py-0.5 text-xs font-medium text-amber-300">
      <AlertTriangle className="h-3 w-3" aria-hidden />
      {needsInShort(client)}
    </span>
  );
}

/** How many of a client's facts are marked Not sure, as the Clients list's To check column says it: an amber mark and the number, or None. */
export function ToCheck({ count }: { count: number }) {
  if (count === 0) return <span className="text-muted-foreground">None</span>;
  return (
    <span className="inline-flex items-center gap-1 font-medium text-amber-300">
      <AlertCircle className="h-3.5 w-3.5" aria-hidden />
      <span className="tabular-nums">{count}</span>
    </span>
  );
}

/** What's marked Not sure, in amber: "1 not sure", or "2 to check" as the dashboard counts. */
export function DoubtsBadge({ count, counted }: { count: number; counted: string }) {
  return (
    <span className="inline-flex items-center gap-1 rounded-md border border-amber-400/60 bg-amber-400/10 px-1.5 py-0.5 text-xs font-medium text-amber-300">
      <AlertCircle className="h-3 w-3" aria-hidden />
      {count} {counted}
    </span>
  );
}

/**
 * The title of each of a client's own pages: its letters, its name, whether it's ready and how many
 * of its facts are marked Not sure, and when it was added and last edited, counted from `readAt`.
 */
export function ClientHeading({ client, readAt }: { client: ClientSummary; readAt: string }) {
  const timeZone = useTimeZone();
  return (
    <div className="flex items-start gap-3 pb-6">
      <ClientMark client={client} size="lg" />
      <div className="min-w-0">
        <h1 className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xl font-semibold leading-7 tracking-tight">
          <span className="min-w-0 truncate">{client.name}</span>
          <ReadyBadge client={client} />
          {client.doubts.length > 0 && (
            <DoubtsBadge count={client.doubts.length} counted="not sure" />
          )}
        </h1>
        <p className={cn(HELP, "mt-0.5")}>
          Added {formatDay(new Date(client.addedAt), timeZone)} · Last edited{" "}
          {editedAgo(client, readAt, timeZone)}
        </p>
      </div>
    </div>
  );
}
