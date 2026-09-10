import { useState } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { PageHeader } from "@/components/shared/PageHeader";
import { EmptyState } from "@/components/shared/EmptyState";
import { LoadingState } from "@/components/shared/LoadingState";
import { StatusBadge } from "@/components/shared/StatusBadge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Sheet, SheetContent, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { getVisibleJobError, sanitizeIssueText } from "@/lib/jobIssues";
import { ListChecks, Search, RefreshCw, Clock, AlertTriangle, Skull, ChevronRight, CheckCircle } from "lucide-react";
import { Trash2 } from "lucide-react";
import { toast } from "sonner";
import { format, formatDistanceToNow } from "date-fns";

type Job = {
  id: string;
  job_type: string;
  status: string;
  campaign_id: string | null;
  user_id: string;
  attempts: number;
  max_attempts: number;
  last_error: string | null;
  created_at: string;
  updated_at: string;
  run_after: string;
  payload: Record<string, unknown>;
  idempotency_key: string;
  locked_by: string | null;
  locked_at: string | null;
};

type GenLog = {
  id: string;
  event_type: string;
  level: string;
  message: string;
  metadata: Record<string, unknown>;
  created_at: string;
  campaign_id: string | null;
  automation_job_id: string | null;
  user_id: string;
};

const JOB_TYPES = [
  "campaign_generate_full", "campaign_generate_asset", "campaign_regenerate_asset",
  "campaign_regenerate_full", "campaign_build_zip", "email_notification",
];
const STATUS_FILTERS = ["queued", "running", "succeeded", "failed", "dead_letter"];

export default function AdminJobsPage() {
  const queryClient = useQueryClient();
  const [tab, setTab] = useState("all");
  const [statusFilter, setStatusFilter] = useState("all");
  const [typeFilter, setTypeFilter] = useState("all");
  const [search, setSearch] = useState("");
  const [selectedJob, setSelectedJob] = useState<Job | null>(null);

  const { data: profiles = [] } = useQuery({
    queryKey: ["admin-profiles-map"],
    queryFn: async () => {
      const { data, error } = await supabase.from("profiles").select("id, full_name, email");
      if (error) throw error;
      return data ?? [];
    },
  });

  const profileMap = Object.fromEntries(
    profiles.map((p) => [p.id, p.full_name || p.email || p.id.slice(0, 8)])
  );

  const { data: jobs = [], isLoading } = useQuery({
    queryKey: ["admin-jobs", statusFilter, typeFilter],
    queryFn: async () => {
      let q = supabase
        .from("automation_jobs")
        .select("*")
        .order("created_at", { ascending: false })
        .limit(200);
      if (statusFilter !== "all") q = q.eq("status", statusFilter);
      if (typeFilter !== "all") q = q.eq("job_type", typeFilter);
      const { data, error } = await q;
      if (error) throw error;
      return (data ?? []) as unknown as Job[];
    },
  });

  const { data: jobLogs = [] } = useQuery({
    queryKey: ["admin-job-logs", selectedJob?.id],
    queryFn: async () => {
      if (!selectedJob) return [];
      const { data, error } = await supabase
        .from("generation_logs")
        .select("*")
        .eq("automation_job_id", selectedJob.id)
        .order("created_at", { ascending: true });
      if (error) throw error;
      return (data ?? []) as unknown as GenLog[];
    },
    enabled: !!selectedJob,
  });

  const retryMutation = useMutation({
    mutationFn: async (jobId: string) => {
      const { error } = await supabase
        .from("automation_jobs")
        .update({ status: "queued", run_after: new Date().toISOString(), last_error: null, attempts: 0 })
        .eq("id", jobId);
      if (error) throw error;
    },
    onSuccess: () => {
      toast.success("Job re-queued");
      queryClient.invalidateQueries({ queryKey: ["admin-jobs"] });
      setSelectedJob(null);
    },
    onError: (err: any) => toast.error(`Failed to re-queue job: ${err.message}`),
  });

  const bulkRetryMutation = useMutation({
    mutationFn: async () => {
      const { error } = await supabase
        .from("automation_jobs")
        .update({ status: "queued", run_after: new Date().toISOString(), last_error: null, attempts: 0 })
        .in("status", ["failed", "dead_letter"]);
      if (error) throw error;
    },
    onSuccess: () => {
      toast.success("All failed jobs re-queued");
      queryClient.invalidateQueries({ queryKey: ["admin-jobs"] });
    },
    onError: (err: Error) => toast.error(`Failed to re-queue jobs: ${err.message}`),
  });

  const clearJobsMutation = useMutation({
    mutationFn: async () => {
      // Delete related generation logs first, then jobs
      const { error: logErr } = await supabase
        .from("generation_logs")
        .delete()
        .not("id", "is", null);
      if (logErr) throw logErr;
      const { error } = await supabase
        .from("automation_jobs")
        .delete()
        .not("id", "is", null);
      if (error) throw error;
    },
    onSuccess: () => {
      toast.success("All jobs and related logs cleared");
      queryClient.invalidateQueries({ queryKey: ["admin-jobs"] });
      queryClient.invalidateQueries({ queryKey: ["admin-job-logs"] });
      setSelectedJob(null);
    },
    onError: (err: Error) => toast.error(err.message),
  });

  const formatJobType = (t: string) => t.replace(/_/g, " ").replace(/\b\w/g, (c) => c.toUpperCase());
  const levelColor = (l: string) =>
    l === "error" ? "text-destructive" : l === "warn" ? "text-warning" : "text-muted-foreground";

  const tabJobs =
    tab === "dead" ? jobs.filter((j) => j.status === "dead_letter") :
    tab === "failed" ? jobs.filter((j) => j.status === "failed") :
    tab === "running" ? jobs.filter((j) => j.status === "running") :
    jobs;

  const filtered = tabJobs.filter((j) => {
    if (!search) return true;
    const s = search.toLowerCase();
    return (
      j.job_type.toLowerCase().includes(s) ||
      j.user_id.toLowerCase().includes(s) ||
      j.idempotency_key.toLowerCase().includes(s) ||
      (j.last_error && j.last_error.toLowerCase().includes(s))
    );
  });

  const deadCount = jobs.filter((j) => j.status === "dead_letter").length;
  const failedCount = jobs.filter((j) => j.status === "failed").length;
  const runningCount = jobs.filter((j) => j.status === "running").length;

  if (isLoading) return <LoadingState message="Loading jobs..." />;

  return (
    <div className="space-y-6">
      <PageHeader title="Job Monitoring" description="Monitor all generation jobs across the system">
        <div className="flex gap-2">
          {(failedCount > 0 || deadCount > 0) && (
            <Button variant="outline" size="sm" onClick={() => bulkRetryMutation.mutate()} disabled={bulkRetryMutation.isPending}>
              <RefreshCw className="h-4 w-4 mr-1" /> Retry All Failed
            </Button>
          )}
          {jobs.length > 0 && (
            <Button variant="destructive" size="sm" onClick={() => clearJobsMutation.mutate()} disabled={clearJobsMutation.isPending}>
              <Trash2 className="h-4 w-4 mr-1" /> Clear All Jobs
            </Button>
          )}
        </div>
      </PageHeader>

      {/* Stats */}
      <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
        {[
          { label: "Total", count: jobs.length, icon: ListChecks, color: "text-foreground" },
          { label: "Running", count: runningCount, icon: RefreshCw, color: "text-info" },
          { label: "Queued", count: jobs.filter((j) => j.status === "queued").length, icon: Clock, color: "text-warning" },
          { label: "Failed", count: failedCount, icon: AlertTriangle, color: "text-destructive" },
          { label: "Dead Letter", count: deadCount, icon: Skull, color: "text-destructive" },
        ].map(({ label, count, icon: Icon, color }) => (
          <Card key={label} className="bg-card border-border">
            <CardContent className="p-4 flex items-center gap-3">
              <Icon className={`h-5 w-5 ${color} ${label === "Running" && count > 0 ? "animate-spin" : ""}`} />
              <div>
                <p className="text-2xl font-bold text-foreground">{count}</p>
                <p className="text-xs text-muted-foreground">{label}</p>
              </div>
            </CardContent>
          </Card>
        ))}
      </div>

      {/* Filters */}
      <div className="flex flex-col sm:flex-row gap-3">
        <div className="relative flex-1">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
          <Input placeholder="Search by user, type, error..." value={search} onChange={(e) => setSearch(e.target.value)} className="pl-9 bg-card border-border" />
        </div>
        <Select value={statusFilter} onValueChange={setStatusFilter}>
          <SelectTrigger className="w-full sm:w-40 bg-card border-border"><SelectValue placeholder="Status" /></SelectTrigger>
          <SelectContent>
            <SelectItem value="all">All Status</SelectItem>
            {STATUS_FILTERS.map((s) => <SelectItem key={s} value={s}>{formatJobType(s)}</SelectItem>)}
          </SelectContent>
        </Select>
        <Select value={typeFilter} onValueChange={setTypeFilter}>
          <SelectTrigger className="w-full sm:w-52 bg-card border-border"><SelectValue placeholder="Job Type" /></SelectTrigger>
          <SelectContent>
            <SelectItem value="all">All Types</SelectItem>
            {JOB_TYPES.map((t) => <SelectItem key={t} value={t}>{formatJobType(t)}</SelectItem>)}
          </SelectContent>
        </Select>
      </div>

      {/* Tabs */}
      <Tabs value={tab} onValueChange={setTab}>
        <TabsList className="bg-muted/50">
          <TabsTrigger value="all">All ({jobs.length})</TabsTrigger>
          <TabsTrigger value="running">Running ({runningCount})</TabsTrigger>
          <TabsTrigger value="failed">Failed ({failedCount})</TabsTrigger>
          <TabsTrigger value="dead">Dead Letter ({deadCount})</TabsTrigger>
        </TabsList>

        <TabsContent value={tab} className="mt-4">
          {filtered.length === 0 ? (
            <EmptyState icon={CheckCircle} title="No jobs" description="No jobs match the current filters." />
          ) : (
            <Card className="bg-card border-border overflow-hidden">
              <Table>
                <TableHeader>
                  <TableRow className="border-border hover:bg-transparent">
                    <TableHead>Type</TableHead>
                    <TableHead>Status</TableHead>
                    <TableHead className="hidden sm:table-cell">User</TableHead>
                    <TableHead className="hidden sm:table-cell">Attempts</TableHead>
                    <TableHead className="hidden md:table-cell">Created</TableHead>
                    <TableHead className="hidden lg:table-cell">Error</TableHead>
                    <TableHead className="w-10" />
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {filtered.map((job) => {
                    const visibleError = sanitizeIssueText(job.last_error);
                    return (
                      <TableRow key={job.id} className="border-border cursor-pointer hover:bg-muted/50" onClick={() => setSelectedJob(job)}>
                        <TableCell className="font-mono text-xs">{formatJobType(job.job_type)}</TableCell>
                        <TableCell><StatusBadge status={job.status} /></TableCell>
                        <TableCell className="hidden sm:table-cell text-xs text-muted-foreground truncate max-w-[120px]">{profileMap[job.user_id] ?? job.user_id.slice(0, 8) + "…"}</TableCell>
                        <TableCell className="hidden sm:table-cell text-muted-foreground text-xs">{job.attempts}/{job.max_attempts}</TableCell>
                        <TableCell className="hidden md:table-cell text-muted-foreground text-xs">{formatDistanceToNow(new Date(job.created_at), { addSuffix: true })}</TableCell>
                        <TableCell className="hidden lg:table-cell text-xs max-w-[200px] truncate">
                          <span className={visibleError ? "text-destructive" : "text-muted-foreground"}>{visibleError ?? "—"}</span>
                        </TableCell>
                        <TableCell><ChevronRight className="h-4 w-4 text-muted-foreground" /></TableCell>
                      </TableRow>
                    );
                  })}
                </TableBody>
              </Table>
            </Card>
          )}
        </TabsContent>
      </Tabs>

      {/* Detail Drawer */}
      <Sheet open={!!selectedJob} onOpenChange={(o) => !o && setSelectedJob(null)}>
        <SheetContent className="w-full sm:max-w-lg bg-background border-border overflow-hidden flex flex-col">
          <SheetHeader><SheetTitle className="text-foreground">Job Detail</SheetTitle></SheetHeader>
          {selectedJob && (
            <ScrollArea className="flex-1 -mx-6 px-6">
              <div className="space-y-6 pb-6">
                <div className="space-y-3">
                  {[
                    ["Status", <StatusBadge key="s" status={selectedJob.status} />],
                    ["Type", <span key="t" className="text-sm font-mono text-foreground">{formatJobType(selectedJob.job_type)}</span>],
                    ["User", <span key="u" className="text-sm text-foreground">{profileMap[selectedJob.user_id] ?? selectedJob.user_id.slice(0, 8) + "…"}</span>],
                    ["Attempts", <span key="a" className="text-sm text-foreground">{selectedJob.attempts}/{selectedJob.max_attempts}</span>],
                    ["Created", <span key="c" className="text-sm text-foreground">{format(new Date(selectedJob.created_at), "PPpp")}</span>],
                    ["Locked By", <span key="l" className="text-sm font-mono text-foreground">{selectedJob.locked_by ?? "—"}</span>],
                  ].map(([label, val]) => (
                    <div key={label as string} className="flex items-center justify-between">
                      <span className="text-sm text-muted-foreground">{label}</span>
                      {val}
                    </div>
                  ))}
                </div>

                {getVisibleJobError(selectedJob) && (
                  <Card className="bg-destructive/10 border-destructive/20">
                    <CardHeader className="pb-2 pt-4 px-4"><CardTitle className="text-sm text-destructive">Last Error</CardTitle></CardHeader>
                    <CardContent className="px-4 pb-4">
                      <pre className="text-xs text-destructive whitespace-pre-wrap font-mono">{getVisibleJobError(selectedJob)}</pre>
                    </CardContent>
                  </Card>
                )}

                {(selectedJob.status === "failed" || selectedJob.status === "dead_letter") && (
                  <Button variant="outline" className="w-full" onClick={() => retryMutation.mutate(selectedJob.id)} disabled={retryMutation.isPending}>
                    <RefreshCw className="h-4 w-4 mr-2" /> Re-queue Job
                  </Button>
                )}

                <div>
                  <div className="flex items-center justify-between mb-3">
                    <h4 className="text-sm font-medium text-foreground">Generation Logs</h4>
                    {jobLogs.length > 0 && (
                      <Button variant="ghost" size="sm" className="h-7 text-xs text-muted-foreground gap-1"
                        onClick={async () => {
                          const ids = jobLogs.map((l) => l.id);
                          const { error } = await supabase.from("generation_logs").delete().in("id", ids);
                          if (error) toast.error(error.message);
                          else { toast.success("Logs cleared"); queryClient.invalidateQueries({ queryKey: ["admin-job-logs", selectedJob?.id] }); }
                        }}>
                        <Trash2 className="h-3 w-3" /> Clear
                      </Button>
                    )}
                  </div>
                  {jobLogs.length === 0 ? (
                    <p className="text-xs text-muted-foreground">No logs.</p>
                  ) : (
                    <div className="space-y-0 border-l-2 border-border ml-2">
                      {jobLogs.map((log) => (
                        <div key={log.id} className="pl-4 pb-4 relative">
                          <div className="absolute -left-[5px] top-1.5 h-2 w-2 rounded-full bg-border" />
                          <div className="flex items-center gap-2 mb-0.5">
                            <span className={`text-xs font-mono font-semibold ${levelColor(log.level)}`}>[{log.level.toUpperCase()}]</span>
                            <span className="text-xs text-muted-foreground">{format(new Date(log.created_at), "HH:mm:ss")}</span>
                          </div>
                          <p className="text-xs text-foreground">{sanitizeIssueText(log.message) ?? log.message}</p>
                          <span className="text-[10px] text-muted-foreground font-mono">{log.event_type}</span>
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                <div>
                  <h4 className="text-sm font-medium text-foreground mb-2">Payload</h4>
                  <pre className="text-xs bg-muted/50 rounded-md p-3 overflow-x-auto font-mono text-muted-foreground">{JSON.stringify(selectedJob.payload, null, 2)}</pre>
                </div>
              </div>
            </ScrollArea>
          )}
        </SheetContent>
      </Sheet>
    </div>
  );
}
