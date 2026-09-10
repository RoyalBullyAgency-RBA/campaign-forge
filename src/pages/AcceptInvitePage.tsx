import { useEffect, useState } from "react";
import { useSearchParams, useNavigate, Link } from "react-router-dom";
import { useAuth } from "@/contexts/AuthContext";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Loader2, CheckCircle2, AlertTriangle, Users, Mail } from "lucide-react";

interface InvitationPreview {
  team_name: string;
  inviter_name: string | null;
  email: string;
  expires_at: string;
  status: string;
}

export default function AcceptInvitePage() {
  const [searchParams] = useSearchParams();
  const token = searchParams.get("token");
  const { isAuthenticated, isLoading: authLoading, refreshProfile } = useAuth();
  const navigate = useNavigate();

  const [preview, setPreview] = useState<InvitationPreview | null>(null);
  const [previewLoading, setPreviewLoading] = useState(true);
  const [previewError, setPreviewError] = useState<string | null>(null);

  const [accepting, setAccepting] = useState(false);
  const [acceptError, setAcceptError] = useState<string | null>(null);
  const [acceptedTeamName, setAcceptedTeamName] = useState<string | null>(null);

  // Fetch preview on mount
  useEffect(() => {
    if (!token) {
      setPreviewLoading(false);
      return;
    }
    (async () => {
      const { data, error } = await supabase.rpc("get_invitation_preview", { p_token: token });
      if (error) {
        setPreviewError(error.message);
      } else if (!data || (data as any[]).length === 0) {
        setPreviewError("Invalid invitation link.");
      } else {
        setPreview((data as any[])[0] as InvitationPreview);
      }
      setPreviewLoading(false);
    })();
  }, [token]);

  // Auto-accept once authenticated
  useEffect(() => {
    if (
      !token || !preview || preview.status !== "pending" ||
      authLoading || !isAuthenticated || accepting || acceptedTeamName || acceptError
    ) return;

    setAccepting(true);
    (async () => {
      const { data, error } = await supabase.functions.invoke("accept-team-invitation", {
        body: { token },
      });
      if (error || (data as any)?.error) {
        setAcceptError((data as any)?.error || error?.message || "Failed to accept invitation");
        setAccepting(false);
        return;
      }
      setAcceptedTeamName((data as any)?.team_name ?? preview.team_name);
      await refreshProfile();
      setAccepting(false);
      setTimeout(() => navigate("/dashboard"), 2000);
    })();
  }, [token, preview, authLoading, isAuthenticated, accepting, acceptedTeamName, acceptError, navigate, refreshProfile]);

  // ------------- Render

  const Shell = ({ children }: { children: React.ReactNode }) => (
    <div className="min-h-screen flex items-center justify-center bg-background px-4">
      <div className="w-full max-w-md glass-panel rounded-xl p-8 space-y-6">
        <div className="flex flex-col items-center gap-2">
          <img src="/anchor-logo.png" alt="Anchor" className="w-auto max-h-10 max-w-[200px] object-contain" />
        </div>
        {children}
      </div>
    </div>
  );

  // No token
  if (!token) {
    return (
      <Shell>
        <div className="text-center space-y-3">
          <AlertTriangle className="h-10 w-10 text-destructive mx-auto" />
          <h1 className="text-lg font-semibold text-foreground">Invalid invitation link</h1>
          <p className="text-sm text-muted-foreground">
            Please request a new invitation from your team owner.
          </p>
        </div>
      </Shell>
    );
  }

  // Loading preview
  if (previewLoading || authLoading) {
    return (
      <Shell>
        <div className="flex flex-col items-center gap-3 py-6">
          <Loader2 className="h-6 w-6 animate-spin text-primary" />
          <p className="text-sm text-muted-foreground">Loading invitation...</p>
        </div>
      </Shell>
    );
  }

  // Preview error or invalid
  if (previewError || !preview) {
    return (
      <Shell>
        <div className="text-center space-y-3">
          <AlertTriangle className="h-10 w-10 text-destructive mx-auto" />
          <h1 className="text-lg font-semibold text-foreground">Invalid invitation link</h1>
          <p className="text-sm text-muted-foreground">{previewError ?? "Please request a new one."}</p>
          <Link to="/login" className="text-sm text-primary hover:underline inline-block">
            Go to sign in
          </Link>
        </div>
      </Shell>
    );
  }

  if (preview.status !== "pending") {
    return (
      <Shell>
        <div className="text-center space-y-3">
          <AlertTriangle className="h-10 w-10 text-warning mx-auto" />
          <h1 className="text-lg font-semibold text-foreground">This invitation is no longer valid.</h1>
          <p className="text-sm text-muted-foreground">
            Status: <span className="capitalize">{preview.status}</span>
          </p>
          <Link to="/login" className="text-sm text-primary hover:underline inline-block">
            Go to sign in
          </Link>
        </div>
      </Shell>
    );
  }

  const expiresFmt = new Date(preview.expires_at).toLocaleDateString(undefined, {
    year: "numeric", month: "short", day: "numeric",
  });

  // Logged in — show accepting state / result
  if (isAuthenticated) {
    if (acceptedTeamName) {
      return (
        <Shell>
          <div className="text-center space-y-3">
            <CheckCircle2 className="h-12 w-12 text-success mx-auto" />
            <h1 className="text-xl font-semibold text-foreground">You've joined {acceptedTeamName}!</h1>
            <p className="text-sm text-muted-foreground">Redirecting to your dashboard...</p>
          </div>
        </Shell>
      );
    }

    if (acceptError) {
      return (
        <Shell>
          <div className="text-center space-y-3">
            <AlertTriangle className="h-10 w-10 text-destructive mx-auto" />
            <h1 className="text-lg font-semibold text-foreground">Couldn't accept invitation</h1>
            <p className="text-sm text-muted-foreground">{acceptError}</p>
            <Button onClick={() => navigate("/dashboard")} className="gradient-primary text-primary-foreground">
              Go to Dashboard
            </Button>
          </div>
        </Shell>
      );
    }

    return (
      <Shell>
        <div className="flex flex-col items-center gap-3 py-6">
          <Loader2 className="h-6 w-6 animate-spin text-primary" />
          <p className="text-sm text-muted-foreground">Joining {preview.team_name}...</p>
        </div>
      </Shell>
    );
  }

  // Not logged in — show sign in / register options
  const redirectPath = `/accept-invite?token=${token}`;
  return (
    <Shell>
      <div className="text-center space-y-2">
        <div className="mx-auto h-12 w-12 rounded-xl gradient-primary flex items-center justify-center">
          <Users className="h-6 w-6 text-primary-foreground" />
        </div>
        <h1 className="text-xl font-semibold text-foreground">
          You've been invited to {preview.team_name}
        </h1>
        {preview.inviter_name && (
          <p className="text-sm text-muted-foreground">Invited by {preview.inviter_name}</p>
        )}
        <p className="text-xs text-muted-foreground">Invitation expires {expiresFmt}</p>
      </div>

      {preview.email && (
        <div className="flex items-start gap-2 rounded-lg border border-primary/30 bg-primary/10 p-3">
          <Mail className="h-4 w-4 text-primary shrink-0 mt-0.5" />
          <p className="text-xs text-foreground">
            Make sure to sign in with: <strong>{preview.email}</strong>
          </p>
        </div>
      )}

      <div className="flex flex-col gap-2">
        <Button
          onClick={() => navigate(`/login?redirect=${encodeURIComponent(redirectPath)}`)}
          className="gradient-primary text-primary-foreground"
        >
          Sign In to Accept
        </Button>
        <Button
          variant="outline"
          onClick={() => navigate(`/register?redirect=${encodeURIComponent(redirectPath)}`)}
        >
          Create Account
        </Button>
      </div>
    </Shell>
  );
}
