import { Outlet } from "react-router-dom";
import { AppSidebar } from "./AppSidebar";
import { TopBar } from "./TopBar";
import { AiChatPanelProvider } from "@/contexts/AiChatPanelContext";
import { AiChatPanel } from "@/components/aichat/AiChatPanel";
import { useAuth } from "@/contexts/AuthContext";

export function AppLayout() {
  const { activeTeamId } = useAuth();

  return (
    // The chat provider wraps the shell so the panel keeps its conversation
    // and any in-flight generation while the user navigates between routes.
    <AiChatPanelProvider>
      <div className="flex min-h-screen w-full bg-background">
        <AppSidebar />
        <div className="flex-1 flex flex-col min-w-0">
          <TopBar />
          <main key={activeTeamId ?? "personal"} className="flex-1 p-4 lg:p-6">
            <Outlet />
          </main>
        </div>
        <AiChatPanel />
      </div>
    </AiChatPanelProvider>
  );
}
