// App frame: sidebar with the wordmark and navigation, and a top bar with the Agency/client switcher.
import { Link, useLocation, useNavigate, useParams } from "@tanstack/react-router";
import {
  Building2,
  ChevronsUpDown,
  IdCard,
  LayoutGrid,
  Plus,
  Search,
  Settings,
  Sparkle,
  Users,
} from "lucide-react";
import { useState, type ReactNode } from "react";

import { ActionButton, ActionForm } from "@/components/ui/action";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { clients, keys, useClients, useWrite } from "@/data/queries";
import { initials } from "@/domain/clients";
import { ROLE_LABEL, type Me } from "@/domain/team";
import { cn } from "@/lib/utils";

export const APP_NAME = "Campaign Forge";

export function Wordmark() {
  return (
    <span className="inline-flex shrink-0 items-center gap-2.5">
      <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-md bg-primary text-primary-foreground">
        <Sparkle className="h-3.5 w-3.5" aria-hidden />
      </span>
      <span className="whitespace-nowrap text-sm font-semibold tracking-tight text-foreground">
        {APP_NAME}
      </span>
    </span>
  );
}

const RAIL =
  "flex h-9 items-center gap-2.5 rounded-lg px-2.5 text-sm font-medium text-sidebar-foreground outline-none transition-colors hover:bg-sidebar-accent/60 hover:text-sidebar-accent-foreground focus-visible:ring-2 focus-visible:ring-sidebar-ring";
const RAIL_ACTIVE = { className: "bg-sidebar-accent text-sidebar-accent-foreground" };

function RailItem({ icon: Icon, children }: { icon: typeof Settings; children: ReactNode }) {
  return (
    <>
      <Icon className="h-4 w-4 shrink-0" aria-hidden />
      {children}
    </>
  );
}

// A plain neutral monogram. Never the client's brand color.
export function ClientBadge({ name, size = "sm" }: { name: string; size?: "sm" | "md" | "lg" }) {
  return (
    <span
      className={cn(
        "inline-flex shrink-0 items-center justify-center rounded-md border bg-muted font-medium text-muted-foreground",
        size === "lg"
          ? "h-10 w-10 text-sm"
          : size === "md"
            ? "h-8 w-8 text-xs font-semibold text-foreground"
            : "h-6 w-6 text-xs",
      )}
      aria-hidden
    >
      {initials(name)}
    </span>
  );
}

function AgencyMark({ size = "sm" }: { size?: "sm" | "md" }) {
  return (
    <span
      className={cn(
        "inline-flex shrink-0 items-center justify-center rounded-md bg-primary text-primary-foreground",
        size === "md" ? "h-8 w-8" : "h-6 w-6",
      )}
      aria-hidden
    >
      <Building2 className={size === "md" ? "h-4 w-4" : "h-3.5 w-3.5"} />
    </span>
  );
}

const useClientId = (): string | undefined => {
  const params: { clientId?: string } = useParams({ strict: false });
  return params.clientId;
};

function Switcher() {
  const list = useClients().data ?? [];
  const clientId = useClientId();
  const current = list.find((c) => c.id === clientId);
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState("");
  const [creating, setCreating] = useState(false);
  const navigate = useNavigate();
  const shown = list.filter((c) => c.name.toLowerCase().includes(q.toLowerCase()));

  const go = (to: () => Promise<void>) => {
    setOpen(false);
    setQ("");
    void to();
  };

  return (
    <>
      <Popover open={open} onOpenChange={setOpen}>
        <PopoverTrigger asChild>
          <button className="flex min-w-[14rem] max-w-full items-center gap-2.5 rounded-lg border bg-card py-1.5 pl-1.5 pr-3 text-left outline-none hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring data-[state=open]:bg-accent">
            {/* Said before what the button shows, so its spoken name holds the words on it. */}
            <span className="sr-only">Switch from</span>
            {current ? <ClientBadge name={current.name} size="md" /> : <AgencyMark size="md" />}
            <span className="min-w-0 flex-1 leading-tight">
              <span className="block truncate text-sm font-semibold">
                {current ? current.name : "Agency"}
              </span>
              <span className="block truncate text-xs text-muted-foreground">
                {current ? "Client" : "All clients and settings"}
              </span>
            </span>
            <ChevronsUpDown className="ml-1 h-4 w-4 shrink-0 text-muted-foreground" aria-hidden />
          </button>
        </PopoverTrigger>
        <PopoverContent align="start" className="w-80 p-0">
          <div className="flex items-center gap-2 border-b px-3">
            <Search className="h-4 w-4 text-muted-foreground" aria-hidden />
            <input
              autoFocus
              value={q}
              onChange={(e) => setQ(e.target.value)}
              placeholder="Find a client"
              aria-label="Find a client"
              className="h-10 w-full bg-transparent text-sm outline-none placeholder:text-muted-foreground"
            />
          </div>
          <div className="max-h-80 overflow-auto p-1">
            {!q && (
              <ActionButton
                onClick={() => go(() => navigate({ to: "/dashboard" }))}
                className="flex w-full items-center gap-2 rounded px-2 py-1.5 text-left text-sm hover:bg-accent focus-visible:bg-accent focus-visible:outline-none"
              >
                <AgencyMark />
                Agency
              </ActionButton>
            )}
            {shown.map((c) => (
              <ActionButton
                key={c.id}
                onClick={() =>
                  go(() =>
                    navigate({ to: "/clients/$clientId/profile", params: { clientId: c.id } }),
                  )
                }
                className={cn(
                  "flex w-full items-center gap-2 rounded px-2 py-1.5 text-left text-sm hover:bg-accent focus-visible:bg-accent focus-visible:outline-none",
                  c.id === clientId && "font-medium",
                )}
              >
                <ClientBadge name={c.name} />
                <span className="flex-1 truncate">{c.name}</span>
                <span className="text-xs text-muted-foreground">
                  {c.missing.length === 0 ? "Ready" : "Not ready"}
                </span>
              </ActionButton>
            ))}
            {shown.length === 0 && (
              <p className="px-2 py-3 text-sm text-muted-foreground">
                {q ? `No client called "${q}".` : "No clients yet."}
              </p>
            )}
          </div>
          <div className="border-t p-1">
            <ActionButton
              onClick={() => {
                setOpen(false);
                setCreating(true);
              }}
              className="flex w-full items-center gap-2 rounded px-2 py-1.5 text-left text-sm hover:bg-accent focus-visible:bg-accent focus-visible:outline-none"
            >
              <Plus className="h-4 w-4" aria-hidden /> New client
            </ActionButton>
          </div>
        </PopoverContent>
      </Popover>
      <NewClientDialog open={creating} onOpenChange={setCreating} />
    </>
  );
}

export function NewClientDialog({
  open,
  onOpenChange,
}: {
  open: boolean;
  onOpenChange: (v: boolean) => void;
}) {
  const [name, setName] = useState("");
  const navigate = useNavigate();
  const create = useWrite(clients.createClient, () => [keys.clients]);
  const submit = () => {
    if (!name.trim() || create.isPending) return;
    return create.mutate([name], {
      onSuccess: (id) => {
        setName("");
        onOpenChange(false);
        void navigate({
          to: "/clients/$clientId/profile",
          params: { clientId: id },
          hash: "business",
        });
      },
    });
  };
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle>New client</DialogTitle>
          <DialogDescription>
            Only a name is needed now. You add the rest on the client's profile.
          </DialogDescription>
        </DialogHeader>
        <ActionForm onSubmit={submit} className="space-y-2">
          <Label htmlFor="new-client-name">Client name</Label>
          <Input
            id="new-client-name"
            autoFocus
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="Lakeview Plumbing"
          />
        </ActionForm>
        <DialogFooter>
          <Button variant="ghost" onClick={() => onOpenChange(false)}>
            Cancel
          </Button>
          <Button onClick={submit} disabled={!name.trim() || create.isPending}>
            Create client
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

export function Shell({
  me,
  children,
}: {
  me: Extract<Me, { kind: "member" }>;
  children: ReactNode;
}) {
  const clientId = useClientId();
  const current = (useClients().data ?? []).find((c) => c.id === clientId);
  // A client's Profile holds the frame still and scrolls only its sections (see ProfilePage).
  const still = /^\/clients\/[^/]+\/profile\/?$/.test(useLocation().pathname);

  return (
    <div className={cn("flex", still ? "h-screen overflow-hidden" : "min-h-screen")}>
      <aside className="sticky top-0 hidden h-screen w-60 shrink-0 flex-col border-r border-sidebar-border bg-sidebar md:flex">
        <Link
          to="/dashboard"
          className="flex h-[4.5rem] shrink-0 items-center gap-2 px-5 outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-sidebar-ring"
        >
          <Wordmark />
        </Link>
        <nav className="flex flex-1 flex-col gap-1 overflow-y-auto px-3 pt-1" aria-label="Main">
          {clientId ? (
            <>
              <p className="truncate px-2.5 pb-1 text-xs font-medium text-muted-foreground">
                {current?.name ?? "Client"}
              </p>
              <Link
                to="/clients/$clientId/profile"
                params={{ clientId }}
                className={RAIL}
                activeProps={RAIL_ACTIVE}
              >
                <RailItem icon={IdCard}>Profile</RailItem>
              </Link>
              <Link
                to="/clients/$clientId/settings"
                params={{ clientId }}
                className={RAIL}
                activeProps={RAIL_ACTIVE}
              >
                <RailItem icon={Settings}>Settings</RailItem>
              </Link>
            </>
          ) : (
            <>
              <Link to="/dashboard" className={RAIL} activeProps={RAIL_ACTIVE}>
                <RailItem icon={LayoutGrid}>Dashboard</RailItem>
              </Link>
              <Link to="/clients" className={RAIL} activeProps={RAIL_ACTIVE}>
                <RailItem icon={Users}>Clients</RailItem>
              </Link>
              <Link to="/settings" className={RAIL} activeProps={RAIL_ACTIVE}>
                <RailItem icon={Settings}>Settings</RailItem>
              </Link>
            </>
          )}
        </nav>
        <Link
          to="/settings/account"
          className="flex shrink-0 items-center gap-3 border-t border-sidebar-border p-4 outline-none hover:bg-sidebar-accent/60 focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-sidebar-ring"
        >
          <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-primary text-xs font-semibold text-primary-foreground">
            {initials(me.name)}
          </span>
          <span className="min-w-0 flex-1">
            <span className="block truncate text-sm font-medium">{me.name}</span>
            <span className="block truncate text-xs text-muted-foreground">
              {ROLE_LABEL[me.role]}
            </span>
          </span>
        </Link>
      </aside>
      <div className={cn("flex min-w-0 flex-1 flex-col", still && "min-h-0")}>
        <header className="flex h-[4.5rem] w-full shrink-0 items-center gap-3 border-b px-4 md:px-8">
          <Switcher />
        </header>
        <main
          className={cn(
            "w-full flex-1 px-4 pt-6 md:px-8",
            still ? "flex min-h-0 flex-col" : "max-w-[90rem] pb-24",
          )}
        >
          {children}
        </main>
      </div>
    </div>
  );
}
