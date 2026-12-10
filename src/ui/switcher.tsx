// The top bar's switcher: who the page is for, the agency or one client, and the list to move
// between them. Typing finds a client by its name; New client adds one.
import { useNavigate } from "@tanstack/react-router";
import { Building2, ChevronsUpDown, Plus, Search } from "lucide-react";
import { useState } from "react";

import { Button } from "@/components/ui/button";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import type { ClientSummary } from "@/functions/clients";
import { isReady } from "@/lib/clients";
import { cn } from "@/lib/utils";

import { ClientMark } from "./client-parts";
import { NewClientDialog } from "./new-client";

const AGENCY = "Agency";

function AgencyMark({ size }: { size: "sm" | "md" }) {
  return (
    <span
      aria-hidden
      className={cn(
        "inline-flex shrink-0 items-center justify-center rounded-md bg-primary text-primary-foreground",
        size === "sm" ? "h-6 w-6" : "h-8 w-8",
      )}
    >
      <Building2 className={size === "sm" ? "h-3.5 w-3.5" : "h-4 w-4"} />
    </span>
  );
}

const OPTION = "h-9 w-full justify-start gap-2.5 px-2 text-left font-normal";

export function Switcher({
  clients,
  current,
}: {
  clients: ClientSummary[];
  /** The client the page is for, or null for the agency. */
  current: ClientSummary | null;
}) {
  const navigate = useNavigate();
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [adding, setAdding] = useState(false);

  const wanted = query.trim().toLowerCase();
  const found = clients.filter((client) => client.name.toLowerCase().includes(wanted));
  const agencyFound = AGENCY.toLowerCase().includes(wanted);

  const openList = (opened: boolean) => {
    setOpen(opened);
    if (!opened) setQuery("");
  };

  const goToAgency = () => {
    openList(false);
    return navigate({ to: "/dashboard" });
  };

  const goTo = (client: ClientSummary) => {
    openList(false);
    return navigate({ to: "/clients/$client/profile", params: { client: client.id } });
  };

  return (
    <>
      <Popover open={open} onOpenChange={openList}>
        <PopoverTrigger asChild>
          <Button
            variant="outline"
            className="h-auto min-w-[14rem] max-w-full justify-start gap-2.5 bg-card py-1.5 pl-1.5 pr-3 text-left font-normal hover:border-ring hover:bg-card hover:text-foreground"
          >
            {current ? <ClientMark client={current} size="md" /> : <AgencyMark size="md" />}
            <span className="min-w-0 flex-1 leading-tight">
              {/* Its name is what it shows, said as what it does: "Switch from Agency All clients and settings". */}
              <span className="block truncate text-sm font-semibold">
                <span className="sr-only">Switch from </span>
                {current ? current.name : AGENCY}
              </span>
              <span className="block truncate text-xs text-muted-foreground">
                {current ? "Client" : "All clients and settings"}
              </span>
            </span>
            <ChevronsUpDown className="h-4 w-4 shrink-0 text-muted-foreground" aria-hidden />
          </Button>
        </PopoverTrigger>
        <PopoverContent align="start" aria-label="Switch to" className="w-80 p-0">
          <div className="flex items-center gap-2 border-b px-3">
            <Search className="h-4 w-4 shrink-0 text-muted-foreground" aria-hidden />
            <input
              type="text"
              aria-label="Find a client"
              placeholder="Find a client"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              className="h-10 w-full bg-transparent text-sm outline-none placeholder:text-muted-foreground"
            />
          </div>
          <div className="max-h-80 overflow-y-auto p-1">
            {agencyFound && (
              <Button variant="ghost" className={OPTION} onClick={goToAgency}>
                <AgencyMark size="sm" />
                {AGENCY}
              </Button>
            )}
            {found.map((client) => (
              <Button
                key={client.id}
                variant="ghost"
                className={OPTION}
                onClick={() => goTo(client)}
              >
                <ClientMark client={client} />
                <span className="min-w-0 flex-1 truncate">{client.name}</span>
                {isReady(client) && <span className="text-xs text-muted-foreground">Ready</span>}
              </Button>
            ))}
            {!agencyFound && found.length === 0 && (
              <p className="px-2 py-2.5 text-sm text-muted-foreground">
                No client called &ldquo;{query.trim()}&rdquo;.
              </p>
            )}
          </div>
          <div className="border-t p-1">
            <Button
              variant="ghost"
              className={OPTION}
              onClick={() => {
                openList(false);
                setAdding(true);
              }}
            >
              <Plus className="h-4 w-4" aria-hidden />
              New client
            </Button>
          </div>
        </PopoverContent>
      </Popover>
      <NewClientDialog open={adding} onOpenChange={setAdding} />
    </>
  );
}
