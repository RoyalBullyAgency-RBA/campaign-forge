// PROTOTYPE, throwaway. Campaign Forge v2 mock: layout + clients + settings, with fake data and no backend.
// It is loaded instead of the real app for any /v2 path (see src/main.tsx), so Supabase never loads here.
import { useEffect, type ReactNode } from "react";
import { BrowserRouter, Navigate, Route, Routes, useLocation, useParams } from "react-router-dom";
import { ShieldOff } from "lucide-react";
import { Toaster } from "@/components/ui/sonner";
import { TooltipProvider } from "@/components/ui/tooltip";
import { ClientSettingsPage, DetailsPage, OverviewPage } from "./ClientPages";
import { ClientsPage, DashboardPage } from "./GlobalPages";
import { PrototypeBar } from "./PrototypeBar";
import { SettingsPage } from "./SettingsPage";
import { StoreProvider, useStore } from "./store";

function NotStaff() {
  return (
    <div className="flex h-screen items-center justify-center bg-background p-6 text-center">
      <div className="max-w-sm">
        <ShieldOff className="mx-auto h-8 w-8 text-muted-foreground" />
        <h1 className="mt-3 text-lg font-semibold">Nothing to see here</h1>
        <p className="mt-1 text-sm text-muted-foreground">v2 is for agency staff only. A signed-in account that isn't staff sees no clients and no settings.</p>
        <a href="/" className="mt-4 inline-block text-sm underline underline-offset-4">
          Back to Campaign Forge
        </a>
      </div>
      <PrototypeBar />
    </div>
  );
}

function StaffOnly({ children }: { children: ReactNode }) {
  const { viewAs } = useStore();
  return viewAs === "Not staff" ? <NotStaff /> : <>{children}</>;
}

// Remount client pages when the client changes, so their local form state starts fresh.
function PerClient({ children }: { children: ReactNode }) {
  const { clientId } = useParams();
  return <div key={clientId} className="contents">{children}</div>;
}

function ScrollToHash() {
  const { hash, pathname } = useLocation();
  useEffect(() => {
    if (hash) setTimeout(() => document.getElementById(hash.slice(1))?.scrollIntoView({ behavior: "smooth" }), 50);
  }, [hash, pathname]);
  return null;
}

export function PrototypeApp() {
  return (
    <StoreProvider>
      <BrowserRouter>
        <TooltipProvider>
          <Toaster />
          <ScrollToHash />
          <StaffOnly>
            <Routes>
              <Route path="/v2" element={<Navigate to="/v2/dashboard" replace />} />
              <Route path="/v2/dashboard" element={<DashboardPage />} />
              <Route path="/v2/clients" element={<ClientsPage />} />
              <Route path="/v2/settings" element={<SettingsPage />} />
              <Route path="/v2/settings/:tab" element={<SettingsPage />} />
              <Route path="/v2/clients/:clientId" element={<Navigate to="overview" replace />} />
              <Route path="/v2/clients/:clientId/overview" element={<PerClient><OverviewPage /></PerClient>} />
              <Route path="/v2/clients/:clientId/details" element={<PerClient><DetailsPage /></PerClient>} />
              <Route path="/v2/clients/:clientId/settings" element={<PerClient><ClientSettingsPage /></PerClient>} />
              <Route path="*" element={<Navigate to="/v2/dashboard" replace />} />
            </Routes>
          </StaffOnly>
        </TooltipProvider>
      </BrowserRouter>
    </StoreProvider>
  );
}
