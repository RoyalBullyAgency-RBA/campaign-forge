import { useState } from "react";
import { useAuth } from "@/contexts/AuthContext";
import { useNavigate } from "react-router-dom";
import { Menu, LogOut, Shield, User, Sparkles } from "lucide-react";
import { Button } from "@/components/ui/button";
import { MobileNav } from "./MobileNav";
import { NotificationBell } from "./NotificationBell";
import { useAiChatPanel } from "@/contexts/AiChatPanelContext";
import { toast } from "sonner";

export function TopBar() {
  const [mobileOpen, setMobileOpen] = useState(false);
  const { role, profile, signOut } = useAuth();
  const { isOpen: isChatOpen, toggle: toggleChat } = useAiChatPanel();
  const navigate = useNavigate();


  const handleSignOut = async () => {
    await signOut();
    toast.success("Signed out");
    navigate("/login");
  };

  return (
    <>
      <header className="sticky top-0 z-40 h-16 border-b border-border bg-background/80 backdrop-blur-xl flex items-center justify-between px-4 lg:px-6">
        <div className="flex items-center gap-3">
          <Button
            variant="ghost"
            size="icon"
            className="md:hidden text-muted-foreground"
            onClick={() => setMobileOpen(true)}
          >
            <Menu className="h-5 w-5" />
          </Button>
          <img src="/anchor-logo.png" alt="Anchor" className="w-auto max-h-7 max-w-[150px] object-contain object-left md:hidden" />
        </div>

        <div className="flex items-center gap-2">
          {/* Role badge */}
          <span className="text-xs text-muted-foreground flex items-center gap-1.5 px-2 py-1 rounded-md bg-muted">
            {role === "admin" ? <Shield className="h-3.5 w-3.5" /> : <User className="h-3.5 w-3.5" />}
            {role}
          </span>

          {profile?.full_name && (
            <span className="text-sm text-muted-foreground hidden sm:block">
              {profile.full_name}
            </span>
          )}

          <NotificationBell />

          <Button
            variant="ghost"
            size="icon"
            className="text-muted-foreground hover:text-primary"
            aria-label="Open AI Chat"
            aria-haspopup="dialog"
            aria-expanded={isChatOpen}
            onClick={(e) => toggleChat(e.currentTarget)}
          >
            <Sparkles className="h-4 w-4" />
          </Button>

          <Button
            variant="ghost"
            size="icon"
            className="text-muted-foreground"
            aria-label="Sign out"
            onClick={handleSignOut}
          >
            <LogOut className="h-4 w-4" />
          </Button>

        </div>
      </header>

      <MobileNav open={mobileOpen} onClose={() => setMobileOpen(false)} />
    </>
  );
}
