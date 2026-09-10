import { useState } from "react";
import { useAuth } from "@/contexts/AuthContext";
import {
  LayoutDashboard, Users, Megaphone, Package, UserCircle,
  Contact, ListChecks, Settings, Activity, HardDrive, ChevronLeft, ChevronRight, Brain, Palette, CalendarClock,
  Sparkles,
} from "lucide-react";
import { SidebarNavItem } from "./SidebarNavItem";
import { TeamSwitcher } from "@/components/team/TeamSwitcher";
import { cn } from "@/lib/utils";

const userNav = [
  { to: "/dashboard", icon: LayoutDashboard, label: "Dashboard" },
  { to: "/avatars", icon: UserCircle, label: "Avatars" },
  { to: "/people-profiles", icon: Contact, label: "People Profiles" },
  { to: "/products", icon: Package, label: "Products" },
  { to: "/brand-kit", icon: Palette, label: "Brand Kit" },
  { to: "/campaigns", icon: Megaphone, label: "Campaigns" },
  { to: "/assets", icon: Sparkles, label: "Assets" },
  { to: "/jobs", icon: ListChecks, label: "Generation Queue" },
  { to: "/publishing", icon: CalendarClock, label: "Publishing" },
  { to: "/team", icon: Users, label: "Team" },
  { to: "/settings", icon: Settings, label: "Settings" },
];


const adminNav = [
  { to: "/admin", icon: LayoutDashboard, label: "Dashboard" },
  { to: "/admin/users", icon: Users, label: "Users" },
  { to: "/admin/teams", icon: Users, label: "Teams" },
  { to: "/admin/campaigns", icon: Megaphone, label: "Campaigns" },
  { to: "/admin/jobs", icon: ListChecks, label: "Jobs" },
  { to: "/admin/activity", icon: Activity, label: "Activity Logs" },
  { to: "/admin/storage", icon: HardDrive, label: "Storage/Exports" },
  { to: "/admin/prompts", icon: Brain, label: "AI Prompts" },
  { to: "/admin/settings", icon: Settings, label: "Settings" },
];

export function AppSidebar() {
  const [collapsed, setCollapsed] = useState(false);
  const { role } = useAuth();

  const isAdmin = role === "admin";

  return (
    <aside
      className={cn(
        "hidden md:flex flex-col h-screen bg-sidebar border-r border-sidebar-border transition-all duration-300 sticky top-0",
        collapsed ? "w-16" : "w-60"
      )}
    >
      {/* Brand */}
      <div className="flex items-center gap-2.5 px-4 h-16 border-b border-sidebar-border shrink-0 overflow-hidden">
        {collapsed ? (
          <img
            src="/anchor-logo.png"
            alt="Anchor"
            className="w-auto max-h-8 max-w-[40px] object-contain object-left shrink-0"
            onError={(e) => { (e.target as HTMLImageElement).style.display = 'none'; }}
          />
        ) : (
          <img
            src="/anchor-logo.png"
            alt="Anchor"
            className="w-auto max-h-9 max-w-[180px] object-contain object-left shrink-0"
            onError={(e) => { (e.target as HTMLImageElement).style.display = 'none'; }}
          />
        )}
      </div>

      {/* Team Switcher */}
      {!collapsed && (
        <div className="px-4 py-3 border-b border-white/10">
          <TeamSwitcher />
        </div>
      )}

      {/* Navigation */}
      <nav className="flex-1 overflow-y-auto px-3 py-4 space-y-1">
        {userNav.map((item) => (
          <SidebarNavItem key={item.to} {...item} collapsed={collapsed} />
        ))}

        {isAdmin && (
          <>
            <div className="my-3 mx-1">
              <div className={cn("border-t border-sidebar-border", collapsed ? "" : "")}>
                {!collapsed && (
                  <span className="text-[10px] uppercase tracking-wider text-sidebar-foreground/50 font-semibold px-2 mt-2 block">
                    Admin
                  </span>
                )}
              </div>
            </div>
            {adminNav.map((item) => (
              <SidebarNavItem key={item.to} {...item} collapsed={collapsed} />
            ))}
          </>
        )}
      </nav>

      {/* Collapse toggle */}
      <div className="px-3 py-3 border-t border-sidebar-border">
        <button
          onClick={() => setCollapsed(!collapsed)}
          className="flex items-center justify-center w-full rounded-lg py-2 text-sidebar-foreground hover:bg-sidebar-accent hover:text-sidebar-accent-foreground transition-colors"
        >
          {collapsed ? <ChevronRight className="h-4 w-4" /> : <ChevronLeft className="h-4 w-4" />}
        </button>
      </div>
    </aside>
  );
}
