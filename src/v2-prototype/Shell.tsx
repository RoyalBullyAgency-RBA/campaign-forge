// PROTOTYPE, throwaway. App frame: left rail with navigation, a top bar with the Agency/client switcher.
import { useState, type ReactNode } from "react";
import { Link, NavLink, useNavigate, useParams } from "react-router-dom";
import { Building2, ChevronsUpDown, IdCard, LayoutGrid, Plus, Search, Settings, Users } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { cn } from "@/lib/utils";
import { missingForReady, type Client } from "./data";
import { PrototypeBar } from "./PrototypeBar";
import { useStore } from "./store";
import { inkOn, initials, mainColor } from "./ui";

function RailLink({ to, icon: Icon, children }: { to: string; icon: typeof Settings; children: ReactNode }) {
  return (
    <NavLink
      to={to}
      className={({ isActive }) =>
        cn(
          "flex items-center gap-2.5 rounded-md px-3 py-2 text-[0.9375rem] outline-none transition-colors focus-visible:ring-2 focus-visible:ring-ring",
          isActive ? "bg-card font-semibold text-foreground shadow-[0_0_0_1px_hsl(var(--border))]" : "text-muted-foreground hover:bg-card/60 hover:text-foreground",
        )
      }
    >
      <Icon className="h-4 w-4" aria-hidden />
      {children}
    </NavLink>
  );
}

export function ClientBadge({ c, size = 28 }: { c: Client; size?: number }) {
  const color = mainColor(c) ?? "#18201C";
  return (
    <span
      className="cf2-wide inline-flex shrink-0 items-center justify-center rounded-[5px] text-xs font-bold"
      style={{ width: size, height: size, background: color, color: inkOn(color) }}
      aria-hidden
    >
      {initials(c.name)}
    </span>
  );
}

function Switcher() {
  const { clients } = useStore();
  const { clientId } = useParams();
  const current = clients.find((c) => c.id === clientId);
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState("");
  const [creating, setCreating] = useState(false);
  const navigate = useNavigate();
  const shown = clients.filter((c) => c.name.toLowerCase().includes(q.toLowerCase()));

  const go = (to: string) => {
    setOpen(false);
    setQ("");
    navigate(to);
  };

  return (
    <>
      <Popover open={open} onOpenChange={setOpen}>
        <PopoverTrigger asChild>
          <button className="flex min-w-[15rem] items-center gap-2.5 rounded-md border bg-card px-2.5 py-1.5 text-left outline-none hover:border-foreground/30 focus-visible:ring-2 focus-visible:ring-ring">
            {current ? (
              <ClientBadge c={current} />
            ) : (
              <span className="inline-flex h-7 w-7 items-center justify-center rounded-[5px] bg-foreground text-background">
                <Building2 className="h-4 w-4" aria-hidden />
              </span>
            )}
            <span className="min-w-0 flex-1">
              <span className="block truncate text-sm font-semibold">{current ? current.name : "Agency"}</span>
              <span className="block text-xs text-muted-foreground">{current ? "Client" : "All clients and settings"}</span>
            </span>
            <ChevronsUpDown className="h-4 w-4 text-muted-foreground" aria-hidden />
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
              className="h-10 w-full bg-transparent text-sm outline-none placeholder:text-muted-foreground"
            />
          </div>
          <div className="max-h-80 overflow-auto p-1">
            {!q && (
              <button onClick={() => go("/v2/dashboard")} className="flex w-full items-center gap-2.5 rounded px-2 py-2 text-left text-sm hover:bg-accent focus-visible:bg-accent focus-visible:outline-none">
                <span className="inline-flex h-7 w-7 items-center justify-center rounded-[5px] bg-foreground text-background">
                  <Building2 className="h-4 w-4" aria-hidden />
                </span>
                Agency
              </button>
            )}
            {shown.map((c) => (
              <button
                key={c.id}
                onClick={() => go(`/v2/clients/${c.id}/profile/business`)}
                className={cn("flex w-full items-center gap-2.5 rounded px-2 py-2 text-left text-sm hover:bg-accent focus-visible:bg-accent focus-visible:outline-none", c.id === clientId && "font-semibold")}
              >
                <ClientBadge c={c} />
                <span className="flex-1 truncate">{c.name}</span>
                {missingForReady(c).length === 0 ? (
                  <span className="text-xs text-success">Ready</span>
                ) : (
                  <span className="text-xs text-muted-foreground">Not ready</span>
                )}
              </button>
            ))}
            {shown.length === 0 && <p className="px-2 py-3 text-sm text-muted-foreground">No client called "{q}".</p>}
          </div>
          <div className="border-t p-1">
            <button
              onClick={() => {
                setOpen(false);
                setCreating(true);
              }}
              className="flex w-full items-center gap-2 rounded px-2 py-2 text-left text-sm hover:bg-accent focus-visible:bg-accent focus-visible:outline-none"
            >
              <Plus className="h-4 w-4" aria-hidden /> New client
            </button>
          </div>
        </PopoverContent>
      </Popover>
      <NewClientDialog open={creating} onOpenChange={setCreating} />
    </>
  );
}

export function NewClientDialog({ open, onOpenChange }: { open: boolean; onOpenChange: (v: boolean) => void }) {
  const { createClient } = useStore();
  const [name, setName] = useState("");
  const navigate = useNavigate();
  const submit = () => {
    if (!name.trim()) return;
    const id = createClient(name.trim());
    setName("");
    onOpenChange(false);
    navigate(`/v2/clients/${id}/profile/business`);
  };
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-md bg-card">
        <DialogHeader>
          <DialogTitle>New client</DialogTitle>
          <DialogDescription>Only a name is needed now. You add the rest on the client's profile.</DialogDescription>
        </DialogHeader>
        <form
          onSubmit={(e) => {
            e.preventDefault();
            submit();
          }}
          className="space-y-2"
        >
          <Label htmlFor="new-client-name">Client name</Label>
          <Input id="new-client-name" autoFocus value={name} onChange={(e) => setName(e.target.value)} placeholder="Lakeview Plumbing" />
        </form>
        <DialogFooter>
          <Button variant="ghost" onClick={() => onOpenChange(false)}>
            Cancel
          </Button>
          <Button onClick={submit} disabled={!name.trim()}>
            Create client
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

export function Shell({ children }: { children: ReactNode }) {
  const { clientId } = useParams();
  const { clients, members, viewAs } = useStore();
  const current = clients.find((c) => c.id === clientId);
  const me = members.find((m) => m.you);

  return (
    <div className="flex min-h-screen">
      <aside className="sticky top-0 hidden h-[calc(100vh-3rem)] w-60 shrink-0 flex-col border-r bg-[hsl(var(--rail))] px-3 py-4 md:flex">
        <Link to="/v2/dashboard" className="cf2-wide px-3 pb-6 text-lg font-extrabold leading-none tracking-tight outline-none focus-visible:ring-2 focus-visible:ring-ring">
          Campaign Forge
        </Link>
        <nav className="flex flex-col gap-0.5" aria-label="Main">
          {current ? (
            <>
              <p className="truncate px-3 pb-1.5 text-xs text-muted-foreground">{current.name}</p>
              <RailLink to={`/v2/clients/${current.id}/profile`} icon={IdCard}>
                Profile
              </RailLink>
              <RailLink to={`/v2/clients/${current.id}/settings`} icon={Settings}>
                Settings
              </RailLink>
            </>
          ) : (
            <>
              <RailLink to="/v2/dashboard" icon={LayoutGrid}>
                Dashboard
              </RailLink>
              <RailLink to="/v2/clients" icon={Users}>
                Clients
              </RailLink>
              <RailLink to="/v2/settings" icon={Settings}>
                Settings
              </RailLink>
            </>
          )}
        </nav>
        {me && (
          <Link to="/v2/settings/account" className="mt-auto flex items-center gap-2.5 rounded-md px-3 py-2 outline-none hover:bg-card/60 focus-visible:ring-2 focus-visible:ring-ring">
            <span className="inline-flex h-8 w-8 items-center justify-center rounded-full bg-foreground text-xs font-semibold text-background">{initials(me.name)}</span>
            <span className="min-w-0">
              <span className="block truncate text-sm font-medium">{me.name}</span>
              <span className="block truncate text-xs text-muted-foreground">{viewAs === "Not staff" ? me.role : viewAs}</span>
            </span>
          </Link>
        )}
      </aside>
      <div className="flex min-w-0 flex-1 flex-col">
        <header className="flex w-full max-w-[96rem] items-center gap-3 px-5 pt-5 md:px-10">
          <Switcher />
        </header>
        <main className="w-full max-w-[96rem] flex-1 px-5 pb-28 pt-6 md:px-10">{children}</main>
      </div>
      <PrototypeBar />
    </div>
  );
}
