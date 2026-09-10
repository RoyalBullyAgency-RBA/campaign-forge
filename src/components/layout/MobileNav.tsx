import { useAuth } from "@/contexts/AuthContext";
import {
  LayoutDashboard, Users, Megaphone, Package, UserCircle,
  Contact, ListChecks, Settings, Activity, HardDrive, X, Brain, CalendarClock, Sparkles
} from "lucide-react";
import { NavLink } from "react-router-dom";
import { cn } from "@/lib/utils";

interface MobileNavProps {
  open: boolean;
  onClose: () => void;
}

const userNav = [
  { to: "/dashboard", icon: LayoutDashboard, label: "Dashboard" },
  { to: "/avatars", icon: UserCircle, label: "Avatars" },
  { to: "/people-profiles", icon: Contact, label: "People Profiles" },
  { to: "/products", icon: Package, label: "Products" },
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
  { to: "/admin/campaigns", icon: Megaphone, label: "Campaigns" },
  { to: "/admin/jobs", icon: ListChecks, label: "Jobs" },
  { to: "/admin/activity", icon: Activity, label: "Activity Logs" },
  { to: "/admin/storage", icon: HardDrive, label: "Storage/Exports" },
  { to: "/admin/prompts", icon: Brain, label: "AI Prompts" },
  { to: "/admin/settings", icon: Settings, label: "Settings" },
];

export function MobileNav({ open, onClose }: MobileNavProps) {
  const { role } = useAuth();
  const isAdmin = role === "admin";

  if (!open) return null;

  return (
    <div className="fixed inset-0 z-50 md:hidden">
      <div className="absolute inset-0 bg-background/80 backdrop-blur-sm" onClick={onClose} />
      <nav className="absolute left-0 top-0 bottom-0 w-72 bg-sidebar border-r border-sidebar-border p-4 flex flex-col">
        <div className="flex items-center justify-between mb-6">
          <div className="flex items-center gap-2.5">
            <img src="/anchor-logo.png" alt="Anchor" className="w-auto max-h-9 max-w-[180px] object-contain object-left shrink-0" />
          </div>
          <button onClick={onClose} className="text-muted-foreground hover:text-foreground">
            <X className="h-5 w-5" />
          </button>
        </div>
        <div className="space-y-1">
          {userNav.map((item) => (
            <NavLink
              key={item.to}
              to={item.to}
              end
              onClick={onClose}
              className={({ isActive }) =>
                cn(
                  "flex items-center gap-3 rounded-lg px-3 py-2.5 text-sm font-medium transition-colors",
                  "hover:bg-sidebar-accent hover:text-sidebar-accent-foreground",
                  isActive ? "bg-sidebar-accent text-primary" : "text-sidebar-foreground"
                )
              }
            >
              <item.icon className="h-4.5 w-4.5" />
              <span>{item.label}</span>
            </NavLink>
          ))}

          {isAdmin && (
            <>
              <div className="my-3 border-t border-sidebar-border">
                <span className="text-[10px] uppercase tracking-wider text-sidebar-foreground/50 font-semibold px-3 mt-2 block">
                  Admin
                </span>
              </div>
              {adminNav.map((item) => (
                <NavLink
                  key={item.to}
                  to={item.to}
                  end
                  onClick={onClose}
                  className={({ isActive }) =>
                    cn(
                      "flex items-center gap-3 rounded-lg px-3 py-2.5 text-sm font-medium transition-colors",
                      "hover:bg-sidebar-accent hover:text-sidebar-accent-foreground",
                      isActive ? "bg-sidebar-accent text-primary" : "text-sidebar-foreground"
                    )
                  }
                >
                  <item.icon className="h-4.5 w-4.5" />
                  <span>{item.label}</span>
                </NavLink>
              ))}
            </>
          )}
        </div>
      </nav>
    </div>
  );
}
