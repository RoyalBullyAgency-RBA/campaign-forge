// PROTOTYPE, throwaway. App frame: sidebar with the logo and navigation, a top bar with the Agency/client switcher.
import { useCallback, useEffect, useState, type CSSProperties, type ReactNode } from "react";
import { Link, NavLink, useLocation, useNavigate, useParams } from "react-router-dom";
import { Building2, ChevronsUpDown, Clapperboard, IdCard, LayoutGrid, PanelLeft, PanelLeftClose, Plus, Search, Settings, Users } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Sheet, SheetContent, SheetTitle } from "@/components/ui/sheet";
import { APP_NAME } from "@/lib/brand";
import { cn } from "@/lib/utils";
import { missingForReady, type Client, type Member } from "./data";
import { PrototypeBar } from "./PrototypeBar";
import { useStore } from "./store";
import { initials } from "./ui";

function RailLink({ to, icon: Icon, children }: { to: string; icon: typeof Settings; children: ReactNode }) {
  return (
    <NavLink
      to={to}
      className={({ isActive }) =>
        cn(
          "flex h-9 items-center gap-2.5 rounded-lg px-2.5 text-sm font-medium outline-none transition-colors focus-visible:ring-2 focus-visible:ring-sidebar-ring",
          isActive ? "bg-primary text-primary-foreground shadow-sm" : "text-sidebar-foreground hover:bg-sidebar-accent hover:text-sidebar-accent-foreground",
        )
      }
    >
      <Icon className="h-4 w-4 shrink-0" aria-hidden />
      {children}
    </NavLink>
  );
}

// A plain neutral monogram. Never the client's brand color.
export function ClientBadge({ c, size = "sm" }: { c: Client; size?: "sm" | "md" | "lg" }) {
  return (
    <span
      className={cn(
        "inline-flex shrink-0 items-center justify-center rounded-md border bg-muted font-medium text-muted-foreground",
        size === "lg" ? "h-10 w-10 text-sm" : size === "md" ? "h-8 w-8 text-xs font-semibold text-foreground" : "h-6 w-6 text-xs",
      )}
      aria-hidden
    >
      {initials(c.name)}
    </span>
  );
}

function AgencyMark({ size = "sm" }: { size?: "sm" | "md" }) {
  return (
    <span
      className={cn("inline-flex shrink-0 items-center justify-center rounded-md bg-primary text-primary-foreground", size === "md" ? "h-8 w-8" : "h-6 w-6")}
      aria-hidden
    >
      <Building2 className={size === "md" ? "h-4 w-4" : "h-3.5 w-3.5"} />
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
          <button
            aria-label={`Switch (now ${current ? current.name : "Agency"})`}
            className="flex min-w-[14rem] max-w-full items-center gap-2.5 rounded-lg border bg-card py-1.5 pl-1.5 pr-3 text-left outline-none hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring data-[state=open]:bg-accent"
          >
            {current ? <ClientBadge c={current} size="md" /> : <AgencyMark size="md" />}
            <span className="min-w-0 flex-1 leading-tight">
              <span className="block truncate text-sm font-semibold">{current ? current.name : "Agency"}</span>
              <span className="block truncate text-xs text-muted-foreground">{current ? "Client" : "All clients and settings"}</span>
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
              className="h-10 w-full bg-transparent text-sm outline-none placeholder:text-muted-foreground"
            />
          </div>
          <div className="max-h-80 overflow-auto p-1">
            {!q && (
              <button onClick={() => go("/v2/dashboard")} className="flex w-full items-center gap-2 rounded px-2 py-1.5 text-left text-sm hover:bg-accent focus-visible:bg-accent focus-visible:outline-none">
                <AgencyMark />
                Agency
              </button>
            )}
            {shown.map((c) => (
              <button
                key={c.id}
                onClick={() => go(`/v2/clients/${c.id}/profile`)}
                className={cn("flex w-full items-center gap-2 rounded px-2 py-1.5 text-left text-sm hover:bg-accent focus-visible:bg-accent focus-visible:outline-none", c.id === clientId && "font-medium")}
              >
                <ClientBadge c={c} />
                <span className="flex-1 truncate">{c.name}</span>
                {missingForReady(c).length === 0 ? (
                  <span className="text-xs text-muted-foreground">Ready</span>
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
              className="flex w-full items-center gap-2 rounded px-2 py-1.5 text-left text-sm hover:bg-accent focus-visible:bg-accent focus-visible:outline-none"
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
    navigate(`/v2/clients/${id}/profile#business`);
  };
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-md">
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

// The sidebar, as T3 Code does it: one toggle in the top-left corner (Ctrl+B or ⌘B too). On a wide screen the sidebar
// slides away and the page takes the width; it stays as you left it. Below 768 px it opens over the page instead and
// closes once you pick a page.
const SIDEBAR_KEY = "v2-sidebar-open";
const PHONE = "(max-width: 767px)";
function usePhone() {
  const [phone, setPhone] = useState(() => window.matchMedia(PHONE).matches);
  useEffect(() => {
    const mq = window.matchMedia(PHONE);
    const on = () => setPhone(mq.matches);
    mq.addEventListener("change", on);
    return () => mq.removeEventListener("change", on);
  }, []);
  return phone;
}

function SidebarToggle({ open, onToggle, className }: { open: boolean; onToggle: () => void; className?: string }) {
  const keys = /Mac|iPhone|iPad/.test(navigator.userAgent) ? "⌘B" : "Ctrl+B";
  return (
    <Button size="icon" variant="ghost" className={cn("h-9 w-9 text-muted-foreground hover:text-foreground", className)} aria-pressed={open} aria-label="Toggle sidebar" title={`Toggle sidebar (${keys})`} onClick={onToggle}>
      {open ? <PanelLeftClose className="h-4 w-4" aria-hidden /> : <PanelLeft className="h-4 w-4" aria-hidden />}
    </Button>
  );
}

function SidebarContent({ current, me, viewAs }: { current: Client | undefined; me: Member | undefined; viewAs: string }) {
  return (
    <>
      <Link to="/v2/dashboard" className="flex h-[4.5rem] shrink-0 items-center gap-2 pl-14 pr-5 outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-sidebar-ring">
        <span className="whitespace-nowrap text-sm font-semibold tracking-tight text-foreground">{APP_NAME}</span>
      </Link>
      <nav className="flex flex-1 flex-col gap-1 overflow-y-auto px-3 pt-1" aria-label="Main">
        {current ? (
          <>
            <p className="truncate px-2.5 pb-1 text-xs font-medium text-muted-foreground">{current.name}</p>
            <RailLink to={`/v2/clients/${current.id}/profile`} icon={IdCard}>
              Profile
            </RailLink>
            <RailLink to={`/v2/clients/${current.id}/reels`} icon={Clapperboard}>
              Reels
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
        <Link
          to="/v2/settings/account"
          className="flex shrink-0 items-center gap-3 border-t border-sidebar-border p-4 outline-none hover:bg-sidebar-accent/60 focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-sidebar-ring"
        >
          <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-primary text-xs font-semibold text-primary-foreground">{initials(me.name)}</span>
          <span className="min-w-0 flex-1">
            <span className="block truncate text-sm font-medium">{me.name}</span>
            <span className="block truncate text-xs text-muted-foreground">{viewAs === "Not staff" ? me.role : viewAs}</span>
          </span>
        </Link>
      )}
    </>
  );
}

export function Shell({ children }: { children: ReactNode }) {
  const { clientId } = useParams();
  const { clients, members, viewAs } = useStore();
  const current = clients.find((c) => c.id === clientId);
  const me = members.find((m) => m.you);
  // A client's Profile holds the frame still and scrolls only its sections, in their own area (see ProfilePage).
  const path = useLocation().pathname;
  const still = /^\/v2\/clients\/[^/]+\/profile\/?$/.test(path);
  // A reel being edited uses the whole width on a big screen: its clips spread into columns.
  const wide = /^\/v2\/clients\/[^/]+\/reels\/[^/]+\/?$/.test(path);
  const phone = usePhone();
  const [open, setOpen] = useState(() => localStorage.getItem(SIDEBAR_KEY) !== "closed");
  const [openPhone, setOpenPhone] = useState(false);
  const shown = phone ? openPhone : open;
  const toggle = useCallback(() => {
    if (window.matchMedia(PHONE).matches) setOpenPhone((v) => !v);
    else
      setOpen((v) => {
        localStorage.setItem(SIDEBAR_KEY, v ? "closed" : "open");
        return !v;
      });
  }, []);
  // Picking a page closes the sidebar on a phone.
  useEffect(() => setOpenPhone(false), [path]);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.defaultPrevented || e.key.toLowerCase() !== "b" || !(e.metaKey || e.ctrlKey) || e.altKey || e.shiftKey) return;
      e.preventDefault();
      toggle();
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, [toggle]);

  return (
    <div className={cn("flex", still ? "h-[calc(100vh-3rem)] overflow-hidden" : "min-h-screen")}>
      <aside
        className={cn("sticky top-0 hidden h-[calc(100vh-3rem)] shrink-0 overflow-hidden bg-sidebar transition-[width] duration-200 ease-out md:block", open ? "w-60 border-r border-sidebar-border" : "invisible w-0")}
      >
        <div className="flex h-full w-60 flex-col">
          <SidebarContent current={current} me={me} viewAs={viewAs} />
        </div>
      </aside>
      <Sheet open={phone && openPhone} onOpenChange={setOpenPhone}>
        <SheetContent side="left" aria-describedby={undefined} className="flex w-72 max-w-[85vw] flex-col gap-0 border-sidebar-border bg-sidebar p-0 [&>button:last-child]:hidden">
          <SheetTitle className="sr-only">Menu</SheetTitle>
          <SidebarToggle open className="absolute left-3 top-[1.125rem]" onToggle={() => setOpenPhone(false)} />
          <SidebarContent current={current} me={me} viewAs={viewAs} />
        </SheetContent>
      </Sheet>
      {!(phone && openPhone) && <SidebarToggle open={shown} onToggle={toggle} className="fixed left-3 top-[1.125rem] z-50" />}
      <div className={cn("flex min-w-0 flex-1 flex-col", still && "min-h-0")}>
        <header className={cn("sticky top-0 z-40 flex h-[4.5rem] w-full shrink-0 items-center gap-3 border-b bg-background px-4 md:px-8", !(open && !phone) && "pl-14 md:pl-16")}>
          <Switcher />
        </header>
        {/* The top bar stays put while the page scrolls under it, so anything else that sticks sits below it (--sticky-top). */}
        <main style={{ "--sticky-top": still ? "0px" : "4.5rem" } as CSSProperties} className={cn("w-full flex-1 px-4 pt-6 md:px-8", still ? "flex min-h-0 flex-col" : wide ? "pb-24" : "max-w-[90rem] pb-24")}>{children}</main>
      </div>
      <PrototypeBar />
    </div>
  );
}
