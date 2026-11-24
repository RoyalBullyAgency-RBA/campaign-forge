import { useEffect } from "react";
import { matchPath, NavLink, Outlet, useLocation, useNavigationType } from "react-router-dom";
import { CircleUser, LayoutDashboard, ListChecks, LogOut, PanelsTopLeft, Settings, Users } from "lucide-react";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { cn } from "@/lib/utils";
import { useClient, useCurrentPerson } from "@/v2/data";
import { LeaveGuardProvider } from "@/v2/leave-guard/LeaveGuardProvider";
import { useGuardedSignOut } from "@/v2/leave-guard/useLeaveGuard";
import { Switcher } from "./Switcher";

const AGENCY_PAGES = [
  { to: "/v2", label: "Dashboard", icon: LayoutDashboard, end: true },
  { to: "/v2/clients", label: "Clients", icon: Users, end: false },
  { to: "/v2/settings", label: "Settings", icon: Settings, end: false },
];

const clientPages = (id: string) => [
  { to: `/v2/clients/${id}`, label: "Overview", icon: PanelsTopLeft, end: true },
  { to: `/v2/clients/${id}/details`, label: "Details", icon: ListChecks, end: false },
];

export function V2Layout() {
  return (
    <LeaveGuardProvider>
      <Shell />
    </LeaveGuardProvider>
  );
}

function Shell() {
  const { pathname } = useLocation();
  const how = useNavigationType();
  const match = matchPath("/v2/clients/:id/*", pathname);
  const id = match && match.params.id !== "new" ? match.params.id : "";
  const client = useClient(id).data ?? null;
  const pages = client ? clientPages(client.id) : AGENCY_PAGES;

  // A new page starts at its top; going back keeps the browser's place.
  useEffect(() => {
    if (how === "PUSH") window.scrollTo(0, 0);
  }, [pathname, how]);

  return (
    <div className="flex min-h-screen flex-col bg-background">
      <a
        href="#v2-content"
        onClick={(event) => {
          // Moves there without adding an address to the browser's history.
          event.preventDefault();
          document.getElementById("v2-content")?.focus();
        }}
        className="sr-only focus:not-sr-only focus:absolute focus:left-3 focus:top-3 focus:z-50 focus:flex focus:min-h-10 focus:items-center focus:rounded-md focus:bg-primary focus:px-3 focus:py-2 focus:text-sm focus:font-medium focus:text-primary-foreground"
      >
        Skip to content
      </a>

      <header className="sticky top-0 z-30 border-b bg-background">
        <div className="flex h-16 items-center justify-between gap-3 px-2 md:px-3">
          <Switcher client={client} />
          <AccountMenu />
        </div>
        <Pages pages={pages} className="flex gap-1 px-2 pb-2 md:hidden" />
      </header>

      <p role="note" className="border-b px-4 py-2 text-sm text-muted-foreground md:px-5">
        <span className="font-medium text-foreground">Preview.</span> Nothing is saved to the shared
        database. Clients are kept in this browser only.
      </p>

      <div className="flex flex-1">
        <div className="hidden w-52 shrink-0 border-r md:block">
          <Pages pages={pages} className="sticky top-16 flex flex-col gap-1 p-3" />
        </div>
        <main
          id="v2-content"
          tabIndex={-1}
          className="min-w-0 flex-1 px-4 py-6 outline-none md:px-10 md:py-9"
        >
          <div className="max-w-5xl">
            <Outlet />
          </div>
        </main>
      </div>
    </div>
  );
}

// Shown once at a time: across the top on a phone, down the side on a wider screen.
function Pages({ pages, className }: { pages: typeof AGENCY_PAGES; className: string }) {
  return (
    <nav aria-label="Pages" className={className}>
      {pages.map(({ to, label, icon: Icon, end }) => (
        <NavLink
          key={to}
          to={to}
          end={end}
          className={({ isActive }) =>
            cn(
              "flex h-10 items-center gap-2.5 rounded-md px-2.5 text-sm transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring motion-reduce:transition-none",
              isActive
                ? "bg-secondary font-medium text-foreground"
                : "text-muted-foreground hover:bg-accent hover:text-foreground",
            )
          }
        >
          <Icon aria-hidden className="h-4 w-4 shrink-0" />
          {label}
        </NavLink>
      ))}
    </nav>
  );
}

function AccountMenu() {
  const person = useCurrentPerson().data;
  const signOut = useGuardedSignOut();
  const name = person?.name || person?.email || "";

  return (
    <DropdownMenu modal={false}>
      <DropdownMenuTrigger
        aria-label={`Account: ${name}`}
        className="flex h-11 shrink-0 items-center gap-2.5 rounded-md px-2.5 text-sm text-muted-foreground transition-colors hover:bg-accent hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring motion-reduce:transition-none"
      >
        <span className="hidden max-w-48 truncate sm:block">{name}</span>
        <CircleUser aria-hidden className="h-5 w-5 shrink-0" />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-60 motion-reduce:!animate-none">
        <DropdownMenuLabel className="font-normal">
          <span className="block truncate font-medium">{person?.name}</span>
          <span className="block truncate text-muted-foreground">{person?.email}</span>
        </DropdownMenuLabel>
        <DropdownMenuSeparator />
        <DropdownMenuItem onSelect={() => void signOut()} className="min-h-10 gap-2.5">
          <LogOut aria-hidden className="h-4 w-4" />
          Sign out
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
