import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { Command } from "cmdk";
import { Building2, Check, ChevronsUpDown, Search } from "lucide-react";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { ClientLogo } from "@/v2/components/Logo";
import { ErrorMessage } from "@/v2/components/States";
import { displayName, useClients, type Client } from "@/v2/data";

const AGENCY = "agency";
const ITEM =
  "flex min-h-11 cursor-pointer items-center gap-3 rounded-md px-2 text-sm data-[selected=true]:bg-accent";

function AgencyMark() {
  return (
    <span
      aria-hidden
      className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-md bg-primary text-primary-foreground"
    >
      <Building2 className="h-4 w-4" />
    </span>
  );
}

/** Whose work this is: the Agency's, or one client's. */
export function Switcher({ client }: { client: Client | null }) {
  const [open, setOpen] = useState(false);
  const navigate = useNavigate();
  const clients = useClients();
  const name = client ? displayName(client) : "Agency";

  const choose = (address: string) => {
    setOpen(false);
    navigate(address);
  };

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger
        aria-label={`Switch client: ${name}`}
        className="flex h-11 min-w-0 max-w-sm items-center gap-3 rounded-md px-2 text-left font-semibold transition-colors hover:bg-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring motion-reduce:transition-none"
      >
        {client ? <ClientLogo client={client} size="sm" /> : <AgencyMark />}
        <span className="min-w-0 truncate">{name}</span>
        <ChevronsUpDown aria-hidden className="h-4 w-4 shrink-0 text-muted-foreground" />
      </PopoverTrigger>
      <PopoverContent
        align="start"
        aria-label="Switch client"
        className="w-[min(22rem,calc(100vw-2rem))] p-0 motion-reduce:!animate-none"
      >
        <Command
          label="Search clients"
          filter={(_, search, words = []) =>
            words.join(" ").toLowerCase().includes(search.trim().toLowerCase()) ? 1 : 0
          }
        >
          <div className="flex items-center gap-2.5 rounded-t-md border-b px-3 focus-within:ring-2 focus-within:ring-inset focus-within:ring-ring">
            <Search aria-hidden className="h-4 w-4 shrink-0 text-muted-foreground" />
            <Command.Input
              placeholder="Search by name"
              className="h-11 min-w-0 flex-1 bg-transparent text-base outline-none placeholder:text-muted-foreground md:text-sm"
            />
          </div>
          <Command.List className="max-h-[min(22rem,60vh)] overflow-y-auto overflow-x-hidden p-1">
            <Command.Empty className="px-2 py-3 text-sm text-muted-foreground">
              No client by that name.
            </Command.Empty>
            <Command.Item
              value={AGENCY}
              keywords={["Agency"]}
              onSelect={() => choose("/v2")}
              className={ITEM}
            >
              <AgencyMark />
              <span className="min-w-0 flex-1 truncate">Agency</span>
              {!client && <Check aria-hidden className="h-4 w-4 shrink-0" />}
            </Command.Item>
            {(clients.data ?? []).map((each) => (
              <Command.Item
                key={each.id}
                value={each.id}
                keywords={[each.stageName, each.legalName]}
                onSelect={() => choose(`/v2/clients/${each.id}`)}
                className={ITEM}
              >
                <ClientLogo client={each} size="sm" />
                <span className="min-w-0 flex-1 truncate">{displayName(each)}</span>
                {each.id === client?.id && <Check aria-hidden className="h-4 w-4 shrink-0" />}
              </Command.Item>
            ))}
          </Command.List>
          {clients.isError && (
            <div className="p-2">
              <ErrorMessage error={clients.error} onRetry={() => void clients.refetch()} />
            </div>
          )}
        </Command>
      </PopoverContent>
    </Popover>
  );
}
