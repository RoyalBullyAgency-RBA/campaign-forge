import { useAuth } from "@/contexts/AuthContext";
import { LoadingState } from "@/components/shared/LoadingState";
import AccessDeniedPage from "@/pages/auth/AccessDeniedPage";
import { Navigate } from "react-router-dom";

export function AdminRoute({ children }: { children: React.ReactNode }) {
  const { isAuthenticated, isLoading, role } = useAuth();

  if (isLoading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-background">
        <LoadingState message="Checking permissions..." />
      </div>
    );
  }

  if (!isAuthenticated) {
    return <Navigate to="/login" replace />;
  }

  if (role !== "admin") {
    return <AccessDeniedPage />;
  }

  return <>{children}</>;
}
