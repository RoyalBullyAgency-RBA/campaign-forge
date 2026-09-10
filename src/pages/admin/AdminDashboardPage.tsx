import { useState, useMemo } from "react";
import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { PageHeader } from "@/components/shared/PageHeader";
import { LoadingState } from "@/components/shared/LoadingState";
import { StatusBadge } from "@/components/shared/StatusBadge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Button } from "@/components/ui/button";
import { sanitizeIssueText } from "@/lib/jobIssues";
import {
  Users, Megaphone, ListChecks, Activity, AlertTriangle, Skull,
  CheckCircle, Clock, Download, ChevronRight, BarChart3
} from "lucide-react";
import { useNavigate } from "react-router-dom";
import { formatDistanceToNow } from "date-fns";
import { BarChart, Bar, XAxis, YAxis, ResponsiveContainer, Tooltip as RechartsTooltip } from "recharts";
import { cn } from "@/lib/utils";

type TimePeriod = "today" | "week" | "month" | "all";

function getDateRange(period: TimePeriod): { from: string | null; label: string } {
  const now = new Date();
  if (period === "today") {
    const start = new Date(now);
    start.setHours(0, 0, 0, 0);
    return { from: start.toISOString(), label: "Today" };
  }
  if (period === "week") {
    const start = new Date(now);
    start.setDate(now.getDate() - 6);
    start.setHours(0, 0, 0, 0);
    return { from: start.toISOString(), label: "Last 7 Days" };
  }
  if (period === "month") {
    const start = new Date(now);
    start.setDate(now.getDate() - 29);
    start.setHours(0, 0, 0, 0);
    return { from: start.toISOString(), label: "Last 30 Days" };
  }
  return { from: null, label: "All Time" };
}

export default function AdminDashboardPage() {
  const navigate = useNavigate();

  const [selectedPeriod, setSelectedPeriod] = useState<TimePeriod>("week");
  const { from: periodFrom, label: periodLabel } = getDateRange(selectedPeriod);

  const { data: totalUsers = 0, isLoading: loadingProfiles } = useQuery({
    queryKey: ["admin-stats-users"],
    queryFn: async () => {
      const { count } = await supabase.from("profiles").select("*", { count: "exact", head: true });
      return count ?? 0;
    },
  });

  const { data: campaignCounts = { total: 0, completed: 0, readyExports: 0 }, isLoading: loadingCampaigns } = useQuery({
    queryKey: ["admin-stats-campaign-counts"],
    queryFn: async () => {
      const [total, completed, withZip] = await Promise.all([
        supabase.from("campaigns").select("*", { count: "exact", head: true }),
        supabase.from("campaigns").select("*", { count: "exact", head: true }).eq("status", "completed"),
        supabase.from("campaigns").select("*", { count: "exact", head: true }).eq("latest_zip_status", "ready"),
      ]);
      return {
        total: total.count ?? 0,
        completed: completed.count ?? 0,
        readyExports: withZip.count ?? 0,
      };
    },
  });

  const { data: recentCampaigns = [] } = useQuery({
    queryKey: ["admin-stats-recent-campaigns"],
    queryFn: async () => {
      const { data } = await supabase
        .from("campaigns")
        .select("id, name, status, user_id, created_at")
        .order("created_at", { ascending: false })
        .limit(5);
      return data ?? [];
    },
  });

  const { data: jobCounts = { total: 0, failed: 0, dead_letter: 0, running: 0, queued: 0 }, isLoading: loadingJobs } = useQuery({
    queryKey: ["admin-stats-job-counts"],
    queryFn: async () => {
      const [total, failed, dead_letter, running, queued] = await Promise.all([
        supabase.from("automation_jobs").select("*", { count: "exact", head: true }),
        supabase.from("automation_jobs").select("*", { count: "exact", head: true }).eq("status", "failed"),
        supabase.from("automation_jobs").select("*", { count: "exact", head: true }).eq("status", "dead_letter"),
        supabase.from("automation_jobs").select("*", { count: "exact", head: true }).eq("status", "running"),
        supabase.from("automation_jobs").select("*", { count: "exact", head: true }).eq("status", "queued"),
      ]);
      return {
        total: total.count ?? 0,
        failed: failed.count ?? 0,
        dead_letter: dead_letter.count ?? 0,
        running: running.count ?? 0,
        queued: queued.count ?? 0,
      };
    },
  });

  // Fetch problem jobs for the table
  const { data: problemJobs = [] } = useQuery({
    queryKey: ["admin-stats-problem-jobs"],
    queryFn: async () => {
      const { data } = await supabase.from("automation_jobs").select("id, status, job_type, last_error").in("status", ["failed", "dead_letter"]).order("created_at", { ascending: false }).limit(5);
      return data ?? [];
    },
  });

  const { data: recentActivity = [], isLoading: loadingActivity } = useQuery({
    queryKey: ["admin-stats-activity"],
    queryFn: async () => {
      const { data } = await supabase.from("activity_logs").select("id, action, entity_type, actor_user_id, created_at").order("created_at", { ascending: false }).limit(10);
      return data ?? [];
    },
  });

  // ── User Analytics queries ─────────────────────────────────
  const { data: analyticsCampaigns } = useQuery({
    queryKey: ["admin-analytics-campaigns", selectedPeriod],
    queryFn: async () => {
      let q = supabase.from("campaigns").select("user_id, created_at");
      if (periodFrom) q = q.gte("created_at", periodFrom);
      const { data, error } = await q;
      if (error) throw error;
      const counts: Record<string, number> = {};
      (data || []).forEach((r: any) => { counts[r.user_id] = (counts[r.user_id] || 0) + 1; });
      return counts;
    },
  });

  const { data: analyticsAvatars } = useQuery({
    queryKey: ["admin-analytics-avatars", selectedPeriod],
    queryFn: async () => {
      let q = supabase.from("avatars").select("user_id, created_at");
      if (periodFrom) q = q.gte("created_at", periodFrom);
      const { data, error } = await q;
      if (error) throw error;
      const counts: Record<string, number> = {};
      (data || []).forEach((r: any) => { counts[r.user_id] = (counts[r.user_id] || 0) + 1; });
      return counts;
    },
  });

  const { data: analyticsProducts } = useQuery({
    queryKey: ["admin-analytics-products", selectedPeriod],
    queryFn: async () => {
      let q = supabase.from("products").select("user_id, created_at");
      if (periodFrom) q = q.gte("created_at", periodFrom);
      const { data, error } = await q;
      if (error) throw error;
      const counts: Record<string, number> = {};
      (data || []).forEach((r: any) => { counts[r.user_id] = (counts[r.user_id] || 0) + 1; });
      return counts;
    },
  });

  const { data: analyticsActivity } = useQuery({
    queryKey: ["admin-analytics-activity", selectedPeriod],
    queryFn: async () => {
      let q = supabase
        .from("activity_logs")
        .select("actor_user_id, created_at, action")
        .order("created_at", { ascending: true });
      if (periodFrom) q = q.gte("created_at", periodFrom);
      const { data, error } = await q;
      if (error) throw error;
      return data || [];
    },
  });

  const { data: analyticsProfiles } = useQuery({
    queryKey: ["admin-analytics-profiles"],
    queryFn: async () => {
      const { data, error } = await supabase.from("profiles").select("id, full_name, email");
      if (error) throw error;
      const map: Record<string, { name: string; email: string }> = {};
      (data || []).forEach((p: any) => {
        map[p.id] = { name: p.full_name || p.email || p.id, email: p.email || "" };
      });
      return map;
    },
  });

  const leaderboardRows = useMemo(() => {
    if (!analyticsCampaigns && !analyticsAvatars && !analyticsProducts && !analyticsActivity) return [];
    const allUserIds = new Set<string>([
      ...Object.keys(analyticsCampaigns || {}),
      ...Object.keys(analyticsAvatars || {}),
      ...Object.keys(analyticsProducts || {}),
      ...(analyticsActivity || []).map((a: any) => a.actor_user_id).filter(Boolean),
    ]);
    const activityCounts: Record<string, number> = {};
    (analyticsActivity || []).forEach((r: any) => {
      if (!r.actor_user_id) return;
      activityCounts[r.actor_user_id] = (activityCounts[r.actor_user_id] || 0) + 1;
    });
    return Array.from(allUserIds).map((userId) => ({
      userId,
      name: analyticsProfiles?.[userId]?.name ?? "Unknown User",
      email: analyticsProfiles?.[userId]?.email ?? "",
      campaigns: analyticsCampaigns?.[userId] ?? 0,
      avatars: analyticsAvatars?.[userId] ?? 0,
      products: analyticsProducts?.[userId] ?? 0,
      activity: activityCounts[userId] ?? 0,
      total:
        (analyticsCampaigns?.[userId] ?? 0) +
        (analyticsAvatars?.[userId] ?? 0) +
        (analyticsProducts?.[userId] ?? 0) +
        (activityCounts[userId] ?? 0),
    })).sort((a, b) => b.total - a.total);
  }, [analyticsCampaigns, analyticsAvatars, analyticsProducts, analyticsActivity, analyticsProfiles]);

  const dailyChartData = useMemo(() => {
    if (!analyticsActivity || analyticsActivity.length === 0) return [];
    const buckets: Record<string, number> = {};
    analyticsActivity.forEach((r: any) => {
      const day = (r.created_at as string).slice(0, 10);
      buckets[day] = (buckets[day] || 0) + 1;
    });
    return Object.entries(buckets)
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([date, count]) => ({ date, count }));
  }, [analyticsActivity]);

  const totalCampaigns = campaignCounts.total;
  const completedCampaigns = campaignCounts.completed;
  const failedJobs = jobCounts.failed;
  const deadLetterJobs = jobCounts.dead_letter;
  const runningJobs = jobCounts.running;
  const queuedJobs = jobCounts.queued;
  const readyExports = campaignCounts.readyExports;

  const stats = [
    { label: "Total Users", value: totalUsers, icon: Users, color: "text-primary", path: "/admin/users" },
    { label: "Total Campaigns", value: totalCampaigns, icon: Megaphone, color: "text-success", path: "/admin/campaigns" },
    { label: "Completed", value: completedCampaigns, icon: CheckCircle, color: "text-success", path: "/admin/campaigns" },
    { label: "Running Jobs", value: runningJobs, icon: Clock, color: "text-info", path: "/admin/jobs" },
    { label: "Queued Jobs", value: queuedJobs, icon: ListChecks, color: "text-warning", path: "/admin/jobs" },
    { label: "Failed Jobs", value: failedJobs, icon: AlertTriangle, color: "text-destructive", path: "/admin/jobs" },
    { label: "Dead Letter", value: deadLetterJobs, icon: Skull, color: "text-destructive", path: "/admin/jobs" },
    { label: "Ready Exports", value: readyExports, icon: Download, color: "text-success", path: "/admin/storage" },
  ];

  const isLoading = loadingProfiles || loadingCampaigns || loadingJobs || loadingActivity;

  if (isLoading) return <LoadingState message="Loading admin dashboard..." />;

  return (
    <div className="space-y-6">
      <PageHeader title="Admin Dashboard" description="System-wide overview and metrics" />

      {/* Stats Grid */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        {stats.map((stat) => (
          <Card
            key={stat.label}
            className="bg-card border-border cursor-pointer hover:border-primary/30 transition-colors"
            onClick={() => navigate(stat.path)}
          >
            <CardContent className="p-4">
              <div className="flex items-center justify-between mb-2">
                <span className="text-xs text-muted-foreground">{stat.label}</span>
                <stat.icon className={`h-4 w-4 ${stat.color}`} />
              </div>
              <p className="text-2xl font-bold text-foreground">{stat.value}</p>
            </CardContent>
          </Card>
        ))}
      </div>

      {/* ── User Analytics ─────────────────────────────────────────── */}
      <Card className="bg-card border-border">
        <CardHeader className="pb-3">
          <div className="flex items-center justify-between gap-4 flex-wrap">
            <div className="flex items-center gap-2">
              <BarChart3 className="h-4 w-4 text-muted-foreground" />
              <div>
                <CardTitle className="text-sm text-foreground">User Analytics</CardTitle>
                <p className="text-xs text-muted-foreground mt-0.5">
                  Content creation activity — {periodLabel}
                </p>
              </div>
            </div>
            <div className="inline-flex items-center gap-1 rounded-lg bg-muted p-1">
              {(["today", "week", "month", "all"] as TimePeriod[]).map((p) => (
                <button
                  key={p}
                  type="button"
                  onClick={() => setSelectedPeriod(p)}
                  className={cn(
                    "rounded-md px-3 py-1.5 text-xs font-medium transition-colors",
                    selectedPeriod === p
                      ? "bg-background text-foreground shadow-sm"
                      : "text-muted-foreground hover:text-foreground"
                  )}
                >
                  {p === "today" ? "Today" : p === "week" ? "7 Days" : p === "month" ? "30 Days" : "All Time"}
                </button>
              ))}
            </div>
          </div>
        </CardHeader>
        <CardContent className="space-y-6">
          {dailyChartData.length > 0 && (
            <div>
              <p className="text-xs text-muted-foreground mb-2">Daily Activity Events</p>
              <div className="h-48 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={dailyChartData}>
                    <XAxis
                      dataKey="date"
                      tickFormatter={(v: string) => {
                        const d = new Date(v);
                        return `${d.getMonth() + 1}/${d.getDate()}`;
                      }}
                      axisLine={false}
                      tickLine={false}
                      tick={{ fontSize: 11, fill: "hsl(var(--muted-foreground))" }}
                    />
                    <YAxis
                      axisLine={false}
                      tickLine={false}
                      tick={{ fontSize: 11, fill: "hsl(var(--muted-foreground))" }}
                      allowDecimals={false}
                    />
                    <RechartsTooltip
                      contentStyle={{
                        backgroundColor: "hsl(var(--card))",
                        border: "1px solid hsl(var(--border))",
                        borderRadius: 8,
                        fontSize: 12,
                      }}
                    />
                    <Bar dataKey="count" fill="hsl(var(--primary))" radius={[4, 4, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </div>
          )}

          <div className="rounded-lg border border-border overflow-hidden">
            <Table>
              <TableHeader>
                <TableRow className="border-border hover:bg-transparent">
                  <TableHead className="text-xs w-12">#</TableHead>
                  <TableHead className="text-xs">User</TableHead>
                  <TableHead className="text-xs text-right">Campaigns</TableHead>
                  <TableHead className="text-xs text-right">Avatars</TableHead>
                  <TableHead className="text-xs text-right">Products</TableHead>
                  <TableHead className="text-xs text-right">Events</TableHead>
                  <TableHead className="text-xs text-right">Score</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {leaderboardRows.length === 0 ? (
                  <TableRow className="border-border">
                    <TableCell colSpan={7} className="text-center text-xs text-muted-foreground py-6">
                      No activity found for this period.
                    </TableCell>
                  </TableRow>
                ) : (
                  leaderboardRows.map((row, idx) => (
                    <TableRow key={row.userId} className="border-border">
                      <TableCell className="text-xs font-medium">
                        {idx === 0 ? "🥇" : idx === 1 ? "🥈" : idx === 2 ? "🥉" : idx + 1}
                      </TableCell>
                      <TableCell>
                        <p className="text-xs font-medium text-foreground">{row.name}</p>
                        {row.email && <p className="text-xs text-muted-foreground">{row.email}</p>}
                      </TableCell>
                      <TableCell className={cn("text-xs text-right tabular-nums", row.campaigns > 0 ? "text-foreground" : "text-muted-foreground/50")}>
                        {row.campaigns}
                      </TableCell>
                      <TableCell className={cn("text-xs text-right tabular-nums", row.avatars > 0 ? "text-foreground" : "text-muted-foreground/50")}>
                        {row.avatars}
                      </TableCell>
                      <TableCell className={cn("text-xs text-right tabular-nums", row.products > 0 ? "text-foreground" : "text-muted-foreground/50")}>
                        {row.products}
                      </TableCell>
                      <TableCell className={cn("text-xs text-right tabular-nums", row.activity > 0 ? "text-foreground" : "text-muted-foreground/50")}>
                        {row.activity}
                      </TableCell>
                      <TableCell className="text-xs text-right">
                        <span className="font-semibold text-primary tabular-nums">{row.total}</span>
                      </TableCell>
                    </TableRow>
                  ))
                )}
              </TableBody>
            </Table>
          </div>
        </CardContent>
      </Card>
      {/* ── End User Analytics ──────────────────────────────────────── */}

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Problem Jobs */}
        {(failedJobs > 0 || deadLetterJobs > 0) && (
          <Card className="bg-card border-destructive/30">
            <CardHeader className="pb-3">
              <div className="flex items-center justify-between">
                <CardTitle className="text-sm text-destructive flex items-center gap-2">
                  <AlertTriangle className="h-4 w-4" /> Problem Jobs
                </CardTitle>
                <Button variant="ghost" size="sm" onClick={() => navigate("/admin/jobs")}>
                  View All <ChevronRight className="h-4 w-4 ml-1" />
                </Button>
              </div>
            </CardHeader>
            <CardContent>
              <Table>
                <TableHeader>
                  <TableRow className="border-border hover:bg-transparent">
                    <TableHead className="text-xs">Type</TableHead>
                    <TableHead className="text-xs">Status</TableHead>
                    <TableHead className="text-xs hidden sm:table-cell">Error</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {problemJobs.map((j) => {
                      const visibleError = sanitizeIssueText(j.last_error);
                      return (
                        <TableRow key={j.id} className="border-border">
                          <TableCell className="text-xs font-mono">{j.job_type.replace(/_/g, " ")}</TableCell>
                          <TableCell><StatusBadge status={j.status} /></TableCell>
                          <TableCell className="text-xs truncate max-w-[200px] hidden sm:table-cell">
                            <span className={visibleError ? "text-destructive" : "text-muted-foreground"}>{visibleError ?? "—"}</span>
                          </TableCell>
                        </TableRow>
                      );
                    })}
                </TableBody>
              </Table>
            </CardContent>
          </Card>
        )}

        {/* Recent Activity */}
        <Card className="bg-card border-border">
          <CardHeader className="pb-3">
            <div className="flex items-center justify-between">
              <CardTitle className="text-sm text-foreground flex items-center gap-2">
                <Activity className="h-4 w-4 text-muted-foreground" /> Recent Activity
              </CardTitle>
              <Button variant="ghost" size="sm" onClick={() => navigate("/admin/activity")}>
                View All <ChevronRight className="h-4 w-4 ml-1" />
              </Button>
            </div>
          </CardHeader>
          <CardContent>
            <div className="space-y-3">
              {recentActivity.map((a) => (
                <div key={a.id} className="flex items-center justify-between text-xs">
                  <div className="flex items-center gap-2">
                    <span className="font-mono text-muted-foreground">{a.actor_user_id.slice(0, 8)}…</span>
                    <span className="text-foreground">{a.action.replace(/_/g, " ")}</span>
                    <span className="text-muted-foreground">{a.entity_type}</span>
                  </div>
                  <span className="text-muted-foreground">{formatDistanceToNow(new Date(a.created_at), { addSuffix: true })}</span>
                </div>
              ))}
              {recentActivity.length === 0 && (
                <p className="text-xs text-muted-foreground">No recent activity.</p>
              )}
            </div>
          </CardContent>
        </Card>

        {/* Recent Campaigns */}
        <Card className="bg-card border-border">
          <CardHeader className="pb-3">
            <div className="flex items-center justify-between">
              <CardTitle className="text-sm text-foreground flex items-center gap-2">
                <Megaphone className="h-4 w-4 text-muted-foreground" /> Recent Campaigns
              </CardTitle>
              <Button variant="ghost" size="sm" onClick={() => navigate("/admin/campaigns")}>
                View All <ChevronRight className="h-4 w-4 ml-1" />
              </Button>
            </div>
          </CardHeader>
          <CardContent>
            <div className="space-y-3">
              {recentCampaigns.map((c) => (
                <div key={c.id} className="flex items-center justify-between text-xs">
                  <div className="flex items-center gap-2">
                    <span className="text-foreground font-medium">{c.name}</span>
                    <StatusBadge status={c.status} />
                  </div>
                  <span className="text-muted-foreground">{formatDistanceToNow(new Date(c.created_at), { addSuffix: true })}</span>
                </div>
              ))}
              {recentCampaigns.length === 0 && <p className="text-xs text-muted-foreground">No campaigns yet.</p>}
            </div>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
