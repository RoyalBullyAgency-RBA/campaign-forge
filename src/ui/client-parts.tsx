// The small parts every page shows a client with: its letters and whether it's ready.
import { AlertTriangle, Check } from "lucide-react";

import type { ClientSummary } from "@/functions/clients";
import { isReady, needsInShort, type ReadyFacts } from "@/lib/clients";
import { initials } from "@/lib/people";
import { cn } from "@/lib/utils";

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
