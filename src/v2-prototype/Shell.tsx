// PROTOTYPE, throwaway. v2 layout: header switcher (Global or one client) and a sidebar that follows it.
import { useState, type ReactNode } from "react";
import { NavLink, useNavigate, useParams } from "react-router-dom";
import {
  Building2, Check, ChevronsUpDown, ClipboardList, FileText, Globe, LayoutDashboard, Plus, Settings,
} from "lucide-react";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Input } from "@/components/ui/input";
import { Wordmark } from "@/components/shared/Wordmark";
import { cn } from "@/lib/utils";
import { useStore } from "./store";
import { NewClientDialog } from "./NewClientDialog";
import { PrototypeBar } from "./PrototypeBar";

export function initials(name: string) {
  const w = name.replace(/[^A-Za-z0-9 ]/g, " ").split(" ").filter(Boolean);
  return ((w[0]?.[0] ?? "?") + (w[1]?.[0] ?? "")).toUpperCase();
}

export function ClientBadge({ name, global, size = "md" }: { name: string; global?: boolean; size?: "sm" | "md" }) {
  return (
    <span
      aria-hidden
      className={cn(
        "flex shrink-0 items-center justify-center rounded-md font-semibold",
        size === "md" ? "h-8 w-8 text-xs" : "h-6 w-6 text-[10px]",
        global ? "bg-primary text-primary-foreground" : "bg-secondary text-secondary-foreground",
      )}
    >
      {global ? <Globe className={size === "md" ? "h-4 w-4" : "h-3 w-3"} /> : initials(name)}
    </span>
  );
}

function Switcher({ clientId }: { clientId?: string }) {
  const { clients } = useStore();
  const navigate = useNavigate();
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState("");
  const [creating, setCreating] = useState(false);
  const current = clientId ? clients.find((c) => c.id === clientId) : undefined;
  const label = current ? current.name : "Global";
  const match = (s: string) => s.toLowerCase().includes(q.trim().toLowerCase());
  const shown = clients.filter((c) => match(c.name));
  const show = (next: boolean) => {
    setOpen(next);
    if (!next) setQ("");
  };
  const go = (id?: string) => {
    show(false);
    navigate(id ? `/v2/clients/${id}/overview` : "/v2/dashboard");
  };

  return (
    <>
      <Popover open={open} onOpenChange={show}>
        <PopoverTrigger
          aria-label={`Switch (now ${label})`}
          className="flex min-w-0 max-w-full items-center gap-2.5 rounded-lg border border-border bg-card py-1.5 pl-1.5 pr-3 text-left hover:bg-accent data-[state=open]:bg-accent"
        >
          <ClientBadge name={label} global={!current} />
          <span className="min-w-0 leading-tight">
            <span className="block truncate text-sm font-semibold">{label}</span>
            <span className="block text-xs text-muted-foreground">{current ? "Client" : "All clients and settings"}</span>
          </span>
          <ChevronsUpDown className="ml-1 h-4 w-4 shrink-0 text-muted-foreground" />
        </PopoverTrigger>
        <PopoverContent align="start" className="w-72 p-0">
          <div className="border-b border-border p-2">
            <Input autoFocus placeholder="Type a client's name…" value={q} onChange={(e) => setQ(e.target.value)} className="h-8" />
          </div>
          <div className="max-h-[60vh] overflow-y-auto p-1">
            {match("Global") && (
              <SwitchItem onClick={() => go()} active={!current}>
                <ClientBadge name="Global" global size="sm" />
                <span className="flex-1">Global</span>
              </SwitchItem>
            )}
            {shown.length > 0 && <p className="px-2 pb-1 pt-2 text-xs font-medium text-muted-foreground">Clients</p>}
            {shown.map((c) => (
              <SwitchItem key={c.id} onClick={() => go(c.id)} active={c.id === clientId}>
                <ClientBadge name={c.name} size="sm" />
                <span className="min-w-0 flex-1 truncate">{c.name}</span>
              </SwitchItem>
            ))}
            {shown.length === 0 && !match("Global") && <p className="px-2 py-3 text-sm text-muted-foreground">No client by that name.</p>}
          </div>
          <div className="border-t border-border p-1">
            <button
              onClick={() => {
                show(false);
                setCreating(true);
              }}
              className="flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-sm text-muted-foreground hover:bg-accent hover:text-foreground"
            >
              <Plus className="h-4 w-4" /> New client
            </button>
          </div>
        </PopoverContent>
      </Popover>
      <NewClientDialog open={creating} onOpenChange={setCreating} />
    </>
  );
}

function SwitchItem({ children, active, onClick }: { children: ReactNode; active: boolean; onClick: () => void }) {
  return (
    <button
      onClick={onClick}
      className={cn("flex w-full items-center gap-2.5 rounded-md px-2 py-1.5 text-left text-sm hover:bg-accent", active && "font-medium")}
    >
      {children}
      {active && <Check className="h-4 w-4 shrink-0" aria-label="Open now" />}
    </button>
  );
}

function SideLink({ to, icon: Icon, label }: { to: string; icon: typeof LayoutDashboard; label: string }) {
  return (
    <NavLink
      to={to}
      className={({ isActive }) =>
        cn(
          "flex items-center gap-2.5 rounded-lg px-2.5 py-2 text-sm font-medium transition-colors",
          isActive ? "bg-sidebar-accent text-sidebar-accent-foreground" : "text-sidebar-foreground hover:bg-sidebar-accent/60 hover:text-sidebar-accent-foreground",
        )
      }
    >
      <Icon className="h-4 w-4 shrink-0" />
      {label}
    </NavLink>
  );
}

export function Shell({ title, subtitle, actions, children }: { title: ReactNode; subtitle?: ReactNode; actions?: ReactNode; children: ReactNode }) {
  const { clientId } = useParams();
  const { clients, members } = useStore();
  const client = clientId ? clients.find((c) => c.id === clientId) : undefined;
  const you = members.find((m) => m.you);

  const links = client
    ? [
        { to: `/v2/clients/${client.id}/overview`, icon: ClipboardList, label: "Overview" },
        { to: `/v2/clients/${client.id}/details`, icon: FileText, label: "Details" },
        { to: `/v2/clients/${client.id}/settings`, icon: Settings, label: "Settings" },
      ]
    : [
        { to: "/v2/dashboard", icon: LayoutDashboard, label: "Dashboard" },
        { to: "/v2/clients", icon: Building2, label: "Clients" },
        { to: "/v2/settings", icon: Settings, label: "Settings" },
      ];

  return (
    <div className="flex h-screen bg-background text-foreground">
      <nav className="hidden w-60 shrink-0 flex-col border-r border-sidebar-border bg-sidebar md:flex">
        <div className="flex items-center gap-2 px-5 py-5">
          <Wordmark size="sm" />
          <span className="rounded bg-secondary px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-muted-foreground">v2</span>
        </div>
        <div className="flex-1 space-y-0.5 overflow-y-auto px-3">
          {client && <p className="px-2.5 pb-1 text-xs font-medium text-muted-foreground">{client.name}</p>}
          {links.map((l) => (
            <SideLink key={l.to} {...l} />
          ))}
        </div>
        <div className="flex items-center gap-3 border-t border-sidebar-border p-4">
          <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-primary text-xs font-semibold text-primary-foreground">
            {you?.name.slice(0, 1) ?? "?"}
          </span>
          <div className="min-w-0 flex-1">
            <p className="truncate text-sm font-medium">{you?.name}</p>
            <p className="truncate text-xs text-muted-foreground">{you?.email}</p>
          </div>
        </div>
      </nav>

      <section className="flex min-w-0 flex-1 flex-col">
        <header className="border-b border-border bg-card/40 px-4 py-4 md:px-8">
          <Switcher clientId={client?.id} />
          <div className="mt-4 flex flex-wrap items-end justify-between gap-3">
            <div className="min-w-0">
              <h1 className="text-xl font-semibold tracking-tight">{title}</h1>
              {subtitle && <div className="text-sm text-muted-foreground">{subtitle}</div>}
            </div>
            {actions}
          </div>
          <div className="mt-4 flex gap-1 overflow-x-auto md:hidden">
            {links.map((l) => (
              <SideLink key={l.to} {...l} />
            ))}
          </div>
        </header>
        <div className="flex-1 overflow-y-auto px-4 pb-28 pt-8 md:px-8">{children}</div>
      </section>
      <PrototypeBar />
    </div>
  );
}
