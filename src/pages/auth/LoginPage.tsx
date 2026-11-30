import { useState } from "react";
import { useNavigate, Link, Navigate } from "react-router-dom";
import { useAuth } from "@/contexts/AuthContext";
import { supabase } from "@/integrations/supabase/client";
import { useQuery } from "@tanstack/react-query";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Mail, Lock, Loader2, AlertTriangle } from "lucide-react";
import { toast } from "sonner";
import { LegalFooter } from "@/components/legal/LegalFooter";
import { Wordmark } from "@/components/shared/Wordmark";
import { APP_NAME } from "@/lib/brand";

export default function LoginPage() {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [loading, setLoading] = useState(false);
  const { isAuthenticated, isLoading } = useAuth();
  const navigate = useNavigate();

  const { data: maintenanceMode = false } = useQuery({
    queryKey: ["maintenance-mode"],
    queryFn: async () => {
      const { data } = await supabase.rpc("get_public_app_setting", { p_key: "maintenance_mode" });
      return data === true || (data as any)?.enabled === true;
    },
    staleTime: 30000,
  });

  const redirectTo = new URLSearchParams(window.location.search).get("redirect");

  if (!isLoading && isAuthenticated) {
    return <Navigate to={redirectTo || "/dashboard"} replace />;
  }

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);

    const { error } = await supabase.auth.signInWithPassword({ email, password });

    if (error) {
      toast.error(error.message);
      setLoading(false);
      return;
    }

    toast.success("Signed in successfully");
    navigate(redirectTo || "/dashboard");
  };

  return (
    <div className="min-h-screen flex items-center justify-center bg-background px-4">
      <div className="w-full max-w-sm space-y-8">
        <div className="flex flex-col items-center gap-3">
          <Wordmark size="lg" />
          <h1 className="text-2xl font-bold text-foreground">Welcome back</h1>
          <p className="text-sm text-muted-foreground">Sign in to {APP_NAME}</p>
        </div>

        <form onSubmit={handleLogin} className="space-y-4">
          {maintenanceMode && (
            <div className="flex items-center gap-2 rounded-lg border border-warning bg-warning/10 p-3">
              <AlertTriangle className="h-4 w-4 text-warning shrink-0" />
              <p className="text-sm text-warning">The app is temporarily offline for maintenance. Please try again shortly.</p>
            </div>
          )}
          <div className="space-y-2">
            <Label htmlFor="email" className="text-sm text-foreground">Email</Label>
            <div className="relative">
              <Mail className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
              <Input
                id="email"
                type="email"
                placeholder="you@example.com"
                value={email}
                onChange={(e) => { setEmail(e.target.value); }}
                className="pl-10 bg-card border-border"
                required
              />
            </div>
          </div>
          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <Label htmlFor="password" className="text-sm text-foreground">Password</Label>
              <Link to="/forgot-password" className="text-xs text-primary hover:underline">
                Forgot password?
              </Link>
            </div>
            <div className="relative">
              <Lock className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
              <Input
                id="password"
                type="password"
                placeholder="••••••••"
                value={password}
                onChange={(e) => { setPassword(e.target.value); }}
                className="pl-10 bg-card border-border"
                required
              />
            </div>
          </div>
          <Button
            type="submit"
            disabled={loading || maintenanceMode}
            className="w-full gradient-primary text-primary-foreground font-semibold"
          >
            {loading ? <Loader2 className="h-4 w-4 animate-spin" /> : "Sign in"}
          </Button>
        </form>

        <p className="text-center text-sm text-muted-foreground">
          Don't have an account?{" "}
          <Link to="/register" className="text-primary hover:underline">Sign up</Link>
        </p>

        <LegalFooter className="pt-4 border-t border-border" />
      </div>
    </div>
  );
}
