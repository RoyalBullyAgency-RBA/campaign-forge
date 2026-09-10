import { Navigate } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { useAuth } from "@/contexts/AuthContext";
import { supabase } from "@/integrations/supabase/client";
import { LoadingState } from "@/components/shared/LoadingState";
import { Button } from "@/components/ui/button";
import { AlertTriangle } from "lucide-react";

export function ProtectedRoute({ children }: { children: React.ReactNode }) {
  const { isAuthenticated, isLoading, role, signOut } = useAuth();

  const { data: maintenanceMode = false, isLoading: maintenanceLoading } = useQuery({
    queryKey: ["maintenance-mode"],
    queryFn: async () => {
      const { data } = await supabase.rpc("get_public_app_setting", { p_key: "maintenance_mode" });
      return data === true || (data as any)?.enabled === true;
    },
    staleTime: 30_000,
    refetchOnWindowFocus: true,
    enabled: isAuthenticated,
  });

  if (isLoading || (isAuthenticated && maintenanceLoading)) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-background">
        <LoadingState message="Checking authentication..." />
      </div>
    );
  }

  if (!isAuthenticated) {
    return <Navigate to="/login" replace />;
  }

  // Maintenance mode blocks all non-admins on every protected route.
  // Admins still pass so they can manage the app (including toggling it off).
  if (maintenanceMode && role !== "admin") {
    return (
      <div className="min-h-screen flex items-center justify-center bg-background px-4">
        <div className="max-w-md w-full text-center space-y-4 rounded-xl border border-border bg-card p-6">
          <AlertTriangle className="h-8 w-8 text-warning mx-auto" />
          <h1 className="text-lg font-semibold text-foreground">Maintenance Mode</h1>
          <p className="text-sm text-muted-foreground">
            The app is temporarily offline for maintenance. Please try again shortly.
          </p>
          <Button variant="outline" className="border-border" onClick={() => signOut()}>
            Sign out
          </Button>
        </div>
      </div>
    );
  }

  return <>{children}</>;
}
