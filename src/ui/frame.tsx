// The app's frame around every page a teammate sees: the sidebar with the app's name, its pages and
// who's signed in, and the top bar. One toggle in the top-left corner, or Ctrl+B (⌘B on a Mac),
// hides the sidebar. On a wide screen it slides away and stays as it was left, in a cookie the
// server reads, so the page arrives as it was. Below 768 px it opens over the page instead, and
// closes once a page is picked.
import { Link, useRouter, useRouterState } from "@tanstack/react-router";
import {
  Building2,
  LayoutGrid,
  PanelLeft,
  PanelLeftClose,
  Settings,
  ShieldOff,
  type LucideIcon,
} from "lucide-react";
import { useCallback, useEffect, useState, type ReactNode } from "react";

import { Button } from "@/components/ui/button";
import { Sheet, SheetContent, SheetTitle } from "@/components/ui/sheet";
import { SIDEBAR_COOKIE, TIME_ZONE_COOKIE, type Me } from "@/functions/session";
import { useIsMobile } from "@/hooks/use-mobile";
import { APP_NAME } from "@/lib/app-name";
import { initials, roleName } from "@/lib/people";
import { showError } from "@/lib/show-error";
import { browserTimeZone } from "@/lib/time";
import { cn } from "@/lib/utils";
import type { FileRouteTypes } from "@/routeTree.gen";

import { MeContext, TimeZoneContext } from "./me-context";
import { useSignOut } from "./use-sign-out";

/** How long the browser keeps the frame's cookies, in seconds: the most a browser allows. */
const KEPT = 400 * 24 * 60 * 60;

function RailLink({
  to,
  icon: Icon,
  children,
}: {
  to: FileRouteTypes["to"];
  icon: LucideIcon;
  children: ReactNode;
}) {
  return (
    <Link
      to={to}
      className="flex h-9 items-center gap-2.5 rounded-lg px-2.5 text-sm font-medium outline-none transition-colors focus-visible:ring-2 focus-visible:ring-sidebar-ring"
      activeProps={{ className: "bg-primary text-primary-foreground shadow-sm" }}
      inactiveProps={{
        className:
          "text-sidebar-foreground hover:bg-sidebar-accent hover:text-sidebar-accent-foreground",
      }}
    >
      <Icon className="h-4 w-4 shrink-0" aria-hidden />
      {children}
    </Link>
  );
}

function SidebarContent({ me }: { me: Me }) {
  return (
    <>
      <Link
        to="/dashboard"
        className="flex h-[4.5rem] shrink-0 items-center pl-14 pr-5 outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-sidebar-ring"
      >
        <span className="whitespace-nowrap text-sm font-semibold tracking-tight text-foreground">
          {APP_NAME}
        </span>
      </Link>
      <nav className="flex flex-1 flex-col gap-1 overflow-y-auto px-3 pt-1" aria-label="Main">
        <RailLink to="/dashboard" icon={LayoutGrid}>
          Dashboard
        </RailLink>
        <RailLink to="/settings" icon={Settings}>
          Settings
        </RailLink>
      </nav>
      <Link
        to="/settings/account"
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

/** Who the top bar says the page is for. Clients join it once there are some. */
function Workspace() {
  return (
    <div className="flex min-w-[14rem] max-w-full items-center gap-2.5 rounded-lg border bg-card py-1.5 pl-1.5 pr-3">
      <span
        className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-md bg-primary text-primary-foreground"
        aria-hidden
      >
        <Building2 className="h-4 w-4" />
      </span>
      <span className="min-w-0 flex-1 leading-tight">
        <span className="block truncate text-sm font-semibold">Agency</span>
        <span className="block truncate text-xs text-muted-foreground">
          All clients and settings
        </span>
      </span>
    </div>
  );
}

/**
 * Tells the server the browser's time zone, the first time it's not the one the page was written
 * in, and writes the page again in it.
 */
function useBrowserTimeZone(written: string) {
  const router = useRouter();
  useEffect(() => {
    const zone = browserTimeZone();
    if (zone === written) return;
    document.cookie = `${TIME_ZONE_COOKIE}=${encodeURIComponent(zone)}; path=/; max-age=${KEPT}; samesite=lax`;
    router.invalidate().catch(showError);
  }, [router, written]);
}

export function Frame({
  me,
  sidebarShown,
  timeZone,
  children,
}: {
  me: Me;
  sidebarShown: boolean;
  timeZone: string;
  children: ReactNode;
}) {
  useBrowserTimeZone(timeZone);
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

  // Picking a page closes the sidebar on a phone.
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
      <TimeZoneContext.Provider value={timeZone}>
        <div className="flex min-h-screen">
          <aside
            className={cn(
              "sticky top-0 hidden h-screen shrink-0 overflow-hidden bg-sidebar transition-[width] duration-200 ease-out md:block",
              shown ? "w-60 border-r border-sidebar-border" : "invisible w-0",
            )}
          >
            <div className="flex h-full w-60 flex-col">
              <SidebarContent me={me} />
            </div>
          </aside>
          <Sheet open={phone && openOnPhone} onOpenChange={setOpenOnPhone}>
            <SheetContent
              side="left"
              aria-describedby={undefined}
              className="flex w-72 max-w-[85vw] flex-col gap-0 border-sidebar-border bg-sidebar p-0 [&>button:last-child]:hidden"
            >
              <SheetTitle className="sr-only">Menu</SheetTitle>
              <SidebarToggle
                shown
                className="absolute left-3 top-[1.125rem]"
                onToggle={() => setOpenOnPhone(false)}
              />
              <SidebarContent me={me} />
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
              <Workspace />
            </header>
            <main className="w-full max-w-[90rem] flex-1 px-4 pb-24 pt-6 md:px-8">{children}</main>
          </div>
        </div>
      </TimeZoneContext.Provider>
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
