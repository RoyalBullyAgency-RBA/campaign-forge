// PROTOTYPE, throwaway. Campaign Forge v2 mock: agency pages and client pages, with fake data and no backend.
// It is loaded instead of the real app for any /v2 path (see src/main.tsx), so Supabase never loads here.
import { type ReactNode } from "react";
import { BrowserRouter, Navigate, Route, Routes, useLocation, useParams } from "react-router-dom";
import { ShieldOff } from "lucide-react";
import { Toaster } from "@/components/ui/sonner";
import { TooltipProvider } from "@/components/ui/tooltip";
import { ClientsPage, DashboardPage, SettingsPage } from "./AgencyPages";
import { ClientSettingsPage, ProfilePage } from "./ClientPages";
import { ReelPage, ReelsPage } from "./Reels";
import { PrototypeBar } from "./PrototypeBar";
import { Shell } from "./Shell";
import { StoreProvider, useStore } from "./store";
import "./prototype.css";

// The v2 tokens are scoped to html.cf2; set it before the first render so nothing flashes in the old theme.
// Dark only, like the app; the "dark" class keeps any dark: variants in step.
document.documentElement.classList.add("cf2", "dark");

function NotStaff() {
  return (
    <div className="flex h-screen items-center justify-center bg-background p-6 pb-20 text-center">
      <div className="max-w-sm">
        <ShieldOff className="mx-auto h-8 w-8 text-muted-foreground" aria-hidden />
        <h1 className="mt-4 text-xl font-semibold">This account isn't on the team</h1>
        <p className="mt-2 text-[0.8125rem] leading-5 text-muted-foreground">Campaign Forge is for agency staff. Ask an owner or admin for an invite link, then open it while signed in.</p>
        <button type="button" className="mt-5 text-sm font-medium underline underline-offset-4 outline-none focus-visible:ring-2 focus-visible:ring-ring">
          Sign out
        </button>
      </div>
      <PrototypeBar />
    </div>
  );
}

function StaffOnly({ children }: { children: ReactNode }) {
  const { viewAs } = useStore();
  return viewAs === "Not staff" ? <NotStaff /> : <>{children}</>;
}

// Remount client pages when the client changes, so their local state starts fresh.
function PerClient({ children }: { children: ReactNode }) {
  const { clientId } = useParams();
  return (
    <Shell>
      <div key={clientId} className="contents">
        {children}
      </div>
    </Shell>
  );
}

// Old links to /profile/:section land on the one-page profile, scrolled to that section.
function ProfileSectionLink() {
  const { clientId, section } = useParams();
  const { search } = useLocation();
  return <Navigate to={`/v2/clients/${clientId ?? ""}/profile${search}#${section ?? "business"}`} replace />;
}

export function PrototypeApp() {
  return (
    <StoreProvider>
      <BrowserRouter future={{ v7_startTransition: true, v7_relativeSplatPath: true }}>
        <TooltipProvider>
          <Toaster position="top-right" />
          <StaffOnly>
            <Routes>
              <Route path="/v2" element={<Navigate to="/v2/dashboard" replace />} />
              <Route path="/v2/dashboard" element={<Shell><DashboardPage /></Shell>} />
              <Route path="/v2/clients" element={<Shell><ClientsPage /></Shell>} />
              <Route path="/v2/settings" element={<Shell><SettingsPage /></Shell>} />
              <Route path="/v2/settings/:tab" element={<Shell><SettingsPage /></Shell>} />
              <Route path="/v2/clients/:clientId" element={<Navigate to="profile" replace />} />
              <Route path="/v2/clients/:clientId/profile" element={<PerClient><ProfilePage /></PerClient>} />
              <Route path="/v2/clients/:clientId/profile/:section" element={<ProfileSectionLink />} />
              <Route path="/v2/clients/:clientId/reels" element={<PerClient><ReelsPage /></PerClient>} />
              <Route path="/v2/clients/:clientId/reels/:reelId" element={<PerClient><ReelPage /></PerClient>} />
              <Route path="/v2/clients/:clientId/settings" element={<PerClient><ClientSettingsPage /></PerClient>} />
              <Route path="*" element={<Navigate to="/v2/dashboard" replace />} />
            </Routes>
          </StaffOnly>
        </TooltipProvider>
      </BrowserRouter>
    </StoreProvider>
  );
}
