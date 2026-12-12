// The app's frame around every page a teammate sees: the sidebar with the app's name, its pages and
// who's signed in, and the top bar with the switcher between the agency and each client. On a
// client's pages the sidebar holds that client's pages instead of the agency's. One toggle in the top-left corner, or Ctrl+B (⌘B on a Mac),
// hides the sidebar. On a wide screen it slides away and stays as it was left, in a cookie the
// server reads, so the page arrives as it was. Below 768 px it opens over the page instead, and
// closes once a page is picked, even the page already open.
import { Link, useMatch, useRouterState } from "@tanstack/react-router";
import {
  IdCard,
  LayoutGrid,
  PanelLeft,
  PanelLeftClose,
  Settings,
  ShieldOff,
  Users,
  type LucideIcon,
} from "lucide-react";
import { useCallback, useEffect, useState, useSyncExternalStore, type ReactNode } from "react";

import { Button } from "@/components/ui/button";
import { Sheet, SheetContent, SheetTitle } from "@/components/ui/sheet";
import type { ClientList, ClientSummary } from "@/functions/clients";
import { SIDEBAR_COOKIE, TIME_ZONE_COOKIE, type Me } from "@/functions/session";
import { useIsMobile } from "@/hooks/use-mobile";
import { APP_NAME } from "@/lib/app-name";
import { initials, roleName } from "@/lib/people";
import { browserTimeZone } from "@/lib/time";
import { cn } from "@/lib/utils";
import type { FileRouteTypes } from "@/routeTree.gen";

import { ClientsContext } from "./clients-context";
import { MeContext, TimeZoneContext } from "./me-context";
import { Switcher } from "./switcher";
import { useSignOut } from "./use-sign-out";

/** How long the browser keeps the frame's cookies, in seconds: the most a browser allows. */
const KEPT = 400 * 24 * 60 * 60;

/** How a page's link in the sidebar looks, and how it looks while that page is open. */
const RAIL = {
  className:
    "flex h-9 items-center gap-2.5 rounded-lg px-2.5 text-sm font-medium outline-none transition-colors focus-visible:ring-2 focus-visible:ring-sidebar-ring",
  activeProps: { className: "bg-primary text-primary-foreground shadow-sm" },
  inactiveProps: {
    className:
      "text-sidebar-foreground hover:bg-sidebar-accent hover:text-sidebar-accent-foreground",
  },
};

/** What the sidebar does once someone picks one of its links: on a phone, it closes. */
type OnPick = (() => void) | undefined;

function RailLink({
  to,
  icon: Icon,
  onPick,
  children,
}: {
  to: FileRouteTypes["to"];
  icon: LucideIcon;
  onPick: OnPick;
  children: ReactNode;
}) {
  return (
    <Link to={to} onClick={onPick} {...RAIL}>
      <Icon className="h-4 w-4 shrink-0" aria-hidden />
      {children}
    </Link>
  );
}

/** The agency's pages, or the pages of the client the page is for. */
function Pages({ client, onPick }: { client: ClientSummary | null; onPick: OnPick }) {
  if (!client) {
    return (
      <>
        <RailLink to="/dashboard" icon={LayoutGrid} onPick={onPick}>
          Dashboard
        </RailLink>
        <RailLink to="/clients" icon={Users} onPick={onPick}>
          Clients
        </RailLink>
        <RailLink to="/settings" icon={Settings} onPick={onPick}>
          Settings
        </RailLink>
      </>
    );
  }
  return (
    <>
      <p className="truncate px-2.5 pb-1 pt-2 text-xs font-medium text-sidebar-foreground">
        {client.name}
      </p>
      <Link to="/clients/$client/profile" params={{ client: client.id }} onClick={onPick} {...RAIL}>
        <IdCard className="h-4 w-4 shrink-0" aria-hidden />
        Profile
      </Link>
      <Link
        to="/clients/$client/settings"
        params={{ client: client.id }}
        onClick={onPick}
        {...RAIL}
      >
        <Settings className="h-4 w-4 shrink-0" aria-hidden />
        Settings
      </Link>
    </>
  );
}

function SidebarContent({
  me,
  client,
  onPick,
}: {
  me: Me;
  client: ClientSummary | null;
  onPick?: OnPick;
}) {
  return (
    <>
      <Link
        to="/dashboard"
        onClick={onPick}
        className="flex h-[4.5rem] shrink-0 items-center pl-14 pr-5 outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-sidebar-ring"
      >
        <span className="whitespace-nowrap text-sm font-semibold tracking-tight text-foreground">
          {APP_NAME}
        </span>
      </Link>
      <nav className="flex flex-1 flex-col gap-1 overflow-y-auto px-3 pt-1" aria-label="Main">
        <Pages client={client} onPick={onPick} />
      </nav>
      <Link
        to="/settings/account"
        onClick={onPick}
        className="flex shrink-0 items-center gap-3 border-t border-sidebar-border p-4 outline-none hover:bg-sidebar-accent/60 focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-sidebar-ring"
      >
        <span
          className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-primary text-xs font-semibold text-primary-foreground"
          aria-hidden
        >
          {initials(me.name)}
        </span>
        <span className="min-w-0 flex-1">
          <span className="block truncate text-sm font-medium text-foreground">{me.name}</span>
          <span className="block truncate text-xs text-sidebar-foreground">
            {roleName(me.role)}
          </span>
        </span>
      </Link>
    </>
  );
}

function SidebarToggle({
  shown,
  onToggle,
  className,
}: {
  shown: boolean;
  onToggle: () => void;
  className?: string;
}) {
  return (
    <Button
      size="icon"
      variant="ghost"
      className={cn("h-9 w-9 text-muted-foreground hover:text-foreground", className)}
      aria-pressed={shown}
      aria-label="Toggle sidebar"
      title="Toggle sidebar (Ctrl+B)"
      onClick={onToggle}
    >
      {shown ? <PanelLeftClose aria-hidden /> : <PanelLeft aria-hidden />}
    </Button>
  );
}

/** The client the page is for, from its address, or null on the agency's pages. */
function useClientOnPage(clients: ClientSummary[]): ClientSummary | null {
  const match = useMatch({ from: "/_team/clients/$client", shouldThrow: false });
  const id = match?.params.client;
  return clients.find((client) => client.id === id) ?? null;
}

/** The browser's time zone never changes while a page is open, so nothing is told it did. */
const zoneNeverChanges = () => () => {};

/**
 * The time zone the page writes its times in: the one the server wrote it in until the browser
 * has rendered, then the browser's own. Only how times are written depends on it, so a zone that
 * differs is a render, not a read: the page's data is the same in every zone, and reading it again
 * would move the page while the person reads it. The server is told the zone, so the next page it
 * writes is in it from the start.
 */
function useBrowserTimeZone(written: string): string {
  const zone = useSyncExternalStore(zoneNeverChanges, browserTimeZone, () => written);
  useEffect(() => {
    if (zone === written) return;
    document.cookie = `${TIME_ZONE_COOKIE}=${encodeURIComponent(zone)}; path=/; max-age=${KEPT}; samesite=lax`;
  }, [zone, written]);
  return zone;
}

export function Frame({
  me,
  clients,
  sidebarShown,
  timeZone,
  children,
}: {
  me: Me;
  clients: ClientList;
  sidebarShown: boolean;
  timeZone: string;
  children: ReactNode;
}) {
  const zone = useBrowserTimeZone(timeZone);
  const client = useClientOnPage(clients.clients);
  const phone = useIsMobile();
  const [shown, setShown] = useState(sidebarShown);
  const [openOnPhone, setOpenOnPhone] = useState(false);
  const path = useRouterState({ select: (state) => state.location.pathname });

  const toggle = useCallback(() => {
    if (phone) {
      setOpenOnPhone((open) => !open);
      return;
    }
    setShown((was) => {
      document.cookie = `${SIDEBAR_COOKIE}=${was ? "hidden" : "shown"}; path=/; max-age=${KEPT}; samesite=lax`;
      return !was;
    });
  }, [phone]);

  // On a phone, picking a link closes the sidebar, even a link to the page already open, and so
  // does any other way of going to another page, such as the browser's Back.
  const closeOnPhone = useCallback(() => setOpenOnPhone(false), []);
  useEffect(() => setOpenOnPhone(false), [path]);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.defaultPrevented || event.altKey || event.shiftKey) return;
      if (event.key.toLowerCase() !== "b" || !(event.metaKey || event.ctrlKey)) return;
      event.preventDefault();
      toggle();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [toggle]);

  const wide = shown && !phone;
  return (
    <MeContext.Provider value={me}>
      <ClientsContext.Provider value={clients}>
        <TimeZoneContext.Provider value={zone}>
          <div className="flex min-h-screen">
            <aside
              className={cn(
                "sticky top-0 hidden h-screen shrink-0 overflow-hidden bg-sidebar transition-[width] duration-200 ease-out md:block",
                shown ? "w-60 border-r border-sidebar-border" : "invisible w-0",
              )}
            >
              <div className="flex h-full w-60 flex-col">
                <SidebarContent me={me} client={client} />
              </div>
            </aside>
            <Sheet open={phone && openOnPhone} onOpenChange={setOpenOnPhone}>
              <SheetContent
                side="left"
                aria-describedby={undefined}
                closeButton={false}
                className="flex w-72 max-w-[85vw] flex-col gap-0 border-sidebar-border bg-sidebar p-0"
              >
                <SheetTitle className="sr-only">Menu</SheetTitle>
                <SidebarToggle
                  shown
                  className="absolute left-3 top-[1.125rem]"
                  onToggle={closeOnPhone}
                />
                <SidebarContent me={me} client={client} onPick={closeOnPhone} />
              </SheetContent>
            </Sheet>
            {!(phone && openOnPhone) && (
              <SidebarToggle
                shown={phone ? openOnPhone : shown}
                onToggle={toggle}
                className="fixed left-3 top-[1.125rem] z-50"
              />
            )}
            <div className="flex min-w-0 flex-1 flex-col">
              <header
                className={cn(
                  "sticky top-0 z-40 flex h-[4.5rem] w-full shrink-0 items-center gap-3 border-b bg-background px-4 md:px-8",
                  !wide && "pl-14 md:pl-16",
                )}
              >
                <Switcher clients={clients.clients} current={client} />
              </header>
              <main className="w-full max-w-[90rem] flex-1 px-4 pb-24 pt-6 md:px-8">
                {children}
              </main>
            </div>
          </div>
        </TimeZoneContext.Provider>
      </ClientsContext.Provider>
    </MeContext.Provider>
  );
}

/** All an account that isn't on the team sees, on any page of the app. */
export function NotOnTeam() {
  const signOutAndLeave = useSignOut();
  return (
    <div className="flex min-h-screen items-center justify-center bg-background p-6 pb-20 text-center">
      <div className="max-w-sm">
        <ShieldOff className="mx-auto h-8 w-8 text-muted-foreground" aria-hidden />
        <h1 className="mt-4 text-xl font-semibold">This account isn&apos;t on the team</h1>
        <p className="mt-2 text-[0.8125rem] leading-5 text-muted-foreground">
          {APP_NAME} is for agency staff. Ask an owner or admin for an invite link, then open it
          while signed in.
        </p>
        <Button
          variant="link"
          className="mt-3 text-foreground underline underline-offset-4"
          onClick={signOutAndLeave}
        >
          Sign out
        </Button>
      </div>
    </div>
  );
}
