import { useState, useEffect } from "react";
import { useAuth } from "@/contexts/AuthContext";
import { supabase } from "@/integrations/supabase/client";
import { useQuery } from "@tanstack/react-query";
import { useNavigate } from "react-router-dom";
import {
  UserCircle, Package, Megaphone, CheckCircle2, Loader2 as LoaderIcon,
  Plus, ArrowRight, Zap, Download, Clock, FileText, X, Sparkles
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { StatusBadge } from "@/components/shared/StatusBadge";
import { EmptyState } from "@/components/shared/EmptyState";
import { LoadingState } from "@/components/shared/LoadingState";
import { formatDistanceToNow } from "date-fns";
import { toast } from "sonner";

const ONBOARDING_KEY = "anchor_onboarding_dismissed";

async function handleDownloadZip(zipPath: string | null) {
  if (!zipPath) {
    toast.error("No ZIP file available yet. Please wait for generation to complete.");
    return;
  }
  try {
    const { data, error } = await supabase.storage.from("campaign-zips").createSignedUrl(zipPath, 60);
    if (error || !data?.signedUrl) throw new Error(error?.message ?? "Could not generate download link");
    window.open(data.signedUrl, "_blank");
  } catch (err: any) {
    toast.error("Download failed: " + (err.message ?? "Unknown error"));
  }
}

export default function DashboardPage() {
  const { profile, user, activeTeamId } = useAuth();
  const navigate = useNavigate();
  const userId = user?.id;

  // Queries
  const { data: avatarCount = 0, isLoading: loadingAvatars } = useQuery({
    queryKey: ["dashboard-avatar-count", activeTeamId, userId],
    queryFn: async () => {
      const { count } = await supabase.from("avatars").select("*", { count: "exact", head: true }).eq("user_id", userId!);
      return count ?? 0;
    },
    enabled: !!userId,
  });

  const { data: productCount = 0, isLoading: loadingProducts } = useQuery({
    queryKey: ["dashboard-product-count", activeTeamId, userId],
    queryFn: async () => {
      const { count } = await supabase.from("products").select("*", { count: "exact", head: true }).eq("user_id", userId!);
      return count ?? 0;
    },
    enabled: !!userId,
  });

  const { data: campaignStats = { total: 0, completed: 0 }, isLoading: loadingCampaigns } = useQuery({
    queryKey: ["dashboard-campaign-stats", activeTeamId, userId],
    queryFn: async () => {
      const { count: total } = await supabase.from("campaigns").select("*", { count: "exact", head: true }).eq("user_id", userId!);
      const { count: completed } = await supabase.from("campaigns").select("*", { count: "exact", head: true }).eq("user_id", userId!).eq("status", "completed");
      return { total: total ?? 0, completed: completed ?? 0 };
    },
    enabled: !!userId,
  });

  const { data: activeJobCount = 0 } = useQuery({
    queryKey: ["dashboard-active-jobs", userId],
    queryFn: async () => {
      const { count } = await supabase
        .from("automation_jobs")
        .select("*", { count: "exact", head: true })
        .eq("user_id", userId!)
        .in("status", ["queued", "running"]);
      return count ?? 0;
    },
    enabled: !!userId,
  });

  const { data: recentCampaigns = [], isLoading: loadingRecent } = useQuery({
    queryKey: ["dashboard-recent-campaigns", activeTeamId, userId],
    queryFn: async () => {
      const { data } = await supabase
        .from("campaigns")
        .select("id, name, status, created_at, latest_zip_status")
        .eq("user_id", userId!)
        .order("created_at", { ascending: false })
        .limit(5);
      return data ?? [];
    },
    enabled: !!userId,
  });

  const { data: recentJobs = [] } = useQuery({
    queryKey: ["dashboard-recent-jobs", userId],
    queryFn: async () => {
      const { data } = await supabase
        .from("automation_jobs")
        .select("id, job_type, status, created_at, campaign_id")
        .eq("user_id", userId!)
        .order("created_at", { ascending: false })
        .limit(5);
      return data ?? [];
    },
    enabled: !!userId,
  });

  const { data: recentExports = [] } = useQuery({
    queryKey: ["dashboard-recent-exports", userId],
    queryFn: async () => {
      const { data } = await supabase
        .from("campaigns")
        .select("id, name, latest_zip_path, latest_zip_status, updated_at")
        .eq("user_id", userId!)
        .eq("latest_zip_status", "ready")
        .order("updated_at", { ascending: false })
        .limit(5);
      return data ?? [];
    },
    enabled: !!userId,
  });

  const isLoading = loadingAvatars || loadingProducts || loadingCampaigns;

  const firstName = profile?.full_name?.split(" ")[0] || "there";

  const kpiCards = [
    { label: "Avatars", value: avatarCount, icon: UserCircle, color: "text-primary", bgColor: "bg-primary/10" },
    { label: "Products", value: productCount, icon: Package, color: "text-info", bgColor: "bg-info/10" },
    { label: "Campaigns", value: campaignStats.total, icon: Megaphone, color: "text-success", bgColor: "bg-success/10" },
    { label: "Completed", value: campaignStats.completed, icon: CheckCircle2, color: "text-success", bgColor: "bg-success/10" },
    { label: "Active Jobs", value: activeJobCount, icon: LoaderIcon, color: "text-warning", bgColor: "bg-warning/10" },
  ];

  // Workflow steps
  const workflowSteps = [
    {
      step: 1,
      title: "Create Avatar",
      description: "Define your ideal customer persona",
      icon: UserCircle,
      done: avatarCount > 0,
      action: () => navigate("/avatars"),
      color: "text-primary",
    },
    {
      step: 2,
      title: "Add Product",
      description: "Describe what you're marketing",
      icon: Package,
      done: productCount > 0,
      action: () => navigate("/products"),
      color: "text-info",
    },
    {
      step: 3,
      title: "Launch Campaign",
      description: "Generate all campaign assets",
      icon: Megaphone,
      done: campaignStats.total > 0,
      action: () => navigate("/campaigns"),
      color: "text-success",
    },
  ];

  // Onboarding banner state — only shown to brand-new users with zero data
  const [onboardingDismissed, setOnboardingDismissed] = useState<boolean>(true);
  useEffect(() => {
    if (typeof window === "undefined") return;
    setOnboardingDismissed(localStorage.getItem(ONBOARDING_KEY) === "true");
  }, []);

  const dismissOnboarding = () => {
    try { localStorage.setItem(ONBOARDING_KEY, "true"); } catch { /* ignore */ }
    setOnboardingDismissed(true);
  };

  if (isLoading) {
    return <LoadingState message="Loading dashboard..." />;
  }

  const isBrandNewUser = avatarCount === 0 && productCount === 0 && campaignStats.total === 0;
  const showOnboarding = isBrandNewUser && !onboardingDismissed;

  return (
    <div className="space-y-8">
      {showOnboarding && (
        <div className="relative overflow-hidden rounded-xl border border-primary/30 bg-gradient-to-r from-primary/15 via-primary/10 to-info/15 p-6 sm:p-8">
          <button
            type="button"
            onClick={dismissOnboarding}
            aria-label="Dismiss onboarding"
            className="absolute top-3 right-3 rounded-md p-1.5 text-muted-foreground hover:text-foreground hover:bg-background/40 transition-colors"
          >
            <X className="h-4 w-4" />
          </button>
          <div className="flex items-start gap-4">
            <div className="rounded-lg bg-primary/20 p-2.5 shrink-0">
              <Sparkles className="h-5 w-5 text-primary" />
            </div>
            <div className="flex-1 min-w-0">
              <span className="inline-block text-[10px] font-semibold uppercase tracking-wider text-primary bg-primary/10 px-2 py-0.5 rounded">
                Getting Started
              </span>
              <h2 className="mt-2 text-xl sm:text-2xl font-bold text-foreground">
                Welcome to Anchor Campaign Generator!
              </h2>
              <p className="mt-1.5 text-sm text-muted-foreground max-w-2xl">
                You're just 3 steps away from generating your first full marketing campaign. Start by creating a customer avatar.
              </p>
              <Button
                onClick={() => navigate("/avatars")}
                className="mt-4 gradient-primary text-primary-foreground gap-2"
              >
                Create Your First Avatar <ArrowRight className="h-4 w-4" />
              </Button>
            </div>
          </div>
        </div>
      )}
      {/* Branding */}
      <div className="flex flex-col items-center text-center">
        <img
          src="/anchor-logo.png"
          alt="Anchor"
          className="w-auto max-h-12 max-w-[260px] object-contain mb-3"
          onError={(e) => { (e.target as HTMLImageElement).style.display = 'none'; }}
        />
        <h2 className="text-xl font-bold text-foreground">Anchor Campaign Generator</h2>
      </div>

      {/* Welcome */}
      <div>
        <h1 className="text-2xl sm:text-3xl font-bold text-foreground">
          Welcome back, <span className="text-gradient">{firstName}</span>
        </h1>
        <p className="text-sm text-muted-foreground mt-1">
          Here's your campaign command center
        </p>
      </div>

      {/* KPI Cards */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3">
        {kpiCards.map((card) => (
          <div key={card.label} className="glass-panel rounded-xl p-4 space-y-2">
            <div className="flex items-center justify-between">
              <span className="text-xs text-muted-foreground font-medium">{card.label}</span>
              <div className={`rounded-lg p-1.5 ${card.bgColor}`}>
                <card.icon className={`h-3.5 w-3.5 ${card.color}`} />
              </div>
            </div>
            <p className="text-2xl font-bold text-foreground">{card.value}</p>
          </div>
        ))}
      </div>

      {/* Workflow Guide */}
      <div className="glass-panel rounded-xl p-5 sm:p-6">
        <div className="flex items-center gap-2 mb-5">
          <Zap className="h-5 w-5 text-primary" />
          <h2 className="text-lg font-semibold text-foreground">Campaign Workflow</h2>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          {workflowSteps.map((step, i) => (
            <button
              key={step.step}
              onClick={step.action}
              className="group relative flex flex-col items-start gap-3 rounded-xl border border-border p-4 text-left transition-all hover:border-primary/50 hover:bg-muted/50"
            >
              <div className="flex items-center gap-3 w-full">
                <div className={`rounded-lg p-2 ${step.done ? "bg-success/10" : "bg-muted"}`}>
                  {step.done ? (
                    <CheckCircle2 className="h-5 w-5 text-success" />
                  ) : (
                    <step.icon className={`h-5 w-5 ${step.color}`} />
                  )}
                </div>
                <div className="flex-1 min-w-0">
                  <div className="flex items-center gap-2">
                    <span className="text-xs text-muted-foreground font-mono">Step {step.step}</span>
                    {i < workflowSteps.length - 1 && (
                      <ArrowRight className="h-3 w-3 text-muted-foreground hidden sm:block" />
                    )}
                  </div>
                  <p className="text-sm font-semibold text-foreground">{step.title}</p>
                </div>
              </div>
              <p className="text-xs text-muted-foreground">{step.description}</p>
              {step.done && (
                <span className="text-[10px] text-success font-medium">✓ Done</span>
              )}
            </button>
          ))}
        </div>
      </div>

      {/* Quick Actions */}
      <div className="flex flex-wrap gap-3">
        <Button onClick={() => navigate("/avatars")} className="gradient-primary text-primary-foreground gap-2">
          <Plus className="h-4 w-4" /> New Avatar
        </Button>
        <Button onClick={() => navigate("/products")} variant="outline" className="border-border gap-2">
          <Plus className="h-4 w-4" /> New Product
        </Button>
        <Button onClick={() => navigate("/campaigns")} variant="outline" className="border-border gap-2">
          <Plus className="h-4 w-4" /> New Campaign
        </Button>
      </div>

      {/* Recent Campaigns & Jobs */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Recent Campaigns */}
        <div className="glass-panel rounded-xl p-5">
          <div className="flex items-center justify-between mb-4">
            <h2 className="text-sm font-semibold text-foreground">Recent Campaigns</h2>
            {recentCampaigns.length > 0 && (
              <Button variant="ghost" size="sm" onClick={() => navigate("/campaigns")} className="text-xs text-muted-foreground">
                View all
              </Button>
            )}
          </div>
          {recentCampaigns.length === 0 ? (
            <EmptyState
              icon={Megaphone}
              title="No campaigns yet"
              description="Create an avatar and product first, then launch your first campaign."
            />
          ) : (
            <div className="space-y-2">
              {recentCampaigns.map((c: any) => (
                <button
                  key={c.id}
                  onClick={() => navigate(`/campaigns/${c.id}`)}
                  className="w-full flex items-center justify-between rounded-lg border border-border p-3 text-left hover:bg-muted/50 transition-colors"
                >
                  <div className="min-w-0 flex-1">
                    <p className="text-sm font-medium text-foreground truncate">{c.name}</p>
                    <p className="text-xs text-muted-foreground">
                      {formatDistanceToNow(new Date(c.created_at), { addSuffix: true })}
                    </p>
                  </div>
                  <StatusBadge status={c.status} />
                </button>
              ))}
            </div>
          )}
        </div>

        {/* Recent Jobs */}
        <div className="glass-panel rounded-xl p-5">
          <div className="flex items-center justify-between mb-4">
            <h2 className="text-sm font-semibold text-foreground">Recent Jobs</h2>
            <Button variant="ghost" size="sm" onClick={() => navigate("/jobs")} className="text-xs text-muted-foreground">
              View all
            </Button>
          </div>
          {recentJobs.length === 0 ? (
            <EmptyState
              icon={Clock}
              title="No jobs yet"
              description="Jobs appear here when you generate campaign assets."
            />
          ) : (
            <div className="space-y-2">
              {recentJobs.map((j: any) => (
                <button
                  key={j.id}
                  onClick={() => navigate("/jobs")}
                  className="w-full flex items-center justify-between rounded-lg border border-border p-3 hover:bg-muted/50 transition-colors cursor-pointer text-left"
                >
                  <div className="min-w-0 flex-1">
                    <p className="text-sm font-medium text-foreground truncate">
                      {j.job_type.replace(/_/g, " ").replace(/\b\w/g, (c: string) => c.toUpperCase())}
                    </p>
                    <p className="text-xs text-muted-foreground">
                      {formatDistanceToNow(new Date(j.created_at), { addSuffix: true })}
                    </p>
                  </div>
                  <StatusBadge status={j.status} />
                </button>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Recent Exports */}
      <div className="glass-panel rounded-xl p-5">
        <div className="flex items-center justify-between mb-4">
          <h2 className="text-sm font-semibold text-foreground">Recent Exports</h2>
        </div>
        {recentExports.length === 0 ? (
          <EmptyState
            icon={Download}
            title="No exports yet"
            description="ZIP exports will appear here when your campaigns complete generation."
          />
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
            {recentExports.map((e: any) => (
              <button
                key={e.id}
                className="flex items-center gap-3 rounded-lg border border-border p-3 hover:bg-muted/50 transition-colors text-left"
                onClick={() => handleDownloadZip(e.latest_zip_path)}
              >
                <div className="rounded-lg bg-success/10 p-2">
                  <FileText className="h-4 w-4 text-success" />
                </div>
                <div className="min-w-0 flex-1">
                  <p className="text-sm font-medium text-foreground truncate">{e.name}</p>
                  <p className="text-xs text-muted-foreground">
                    {formatDistanceToNow(new Date(e.updated_at), { addSuffix: true })}
                  </p>
                </div>
                <Download className="h-4 w-4 text-muted-foreground shrink-0" />
              </button>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
