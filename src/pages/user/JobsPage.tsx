import { useState } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/contexts/AuthContext";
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
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from "@/components/ui/alert-dialog";
import { getVisibleJobError, hasUnresolvedJobIssue, sanitizeIssueText } from "@/lib/jobIssues";
import { ListChecks, Search, RefreshCw, Clock, AlertTriangle, ChevronRight } from "lucide-react";
import { Trash2 } from "lucide-react";
import { toast } from "sonner";
import { format, formatDistanceToNow } from "date-fns";
import { PaginationBar } from "@/components/shared/PaginationBar";

const PAGE_SIZE = 12;

type Job = {
  id: string;
  job_type: string;
  status: string;
  campaign_id: string | null;
  attempts: number;
  max_attempts: number;
  last_error: string | null;
  created_at: string;
  updated_at: string;
  run_after: string;
  payload: Record<string, unknown>;
  idempotency_key: string;
};

type GenerationLog = {
  id: string;
  event_type: string;
  level: string;
  message: string;
  metadata: Record<string, unknown>;
  created_at: string;
  campaign_id: string | null;
  automation_job_id: string | null;
};

const JOB_TYPES = [
  "campaign_generate_full",
  "campaign_generate_asset",
  "campaign_regenerate_asset",
  "campaign_regenerate_full",
  "campaign_regenerate_image",
  "campaign_generate_images",
  "campaign_build_zip",
  "custom_asset_image",
  "email_notification",
];

const STATUS_FILTERS = ["queued", "running", "succeeded", "failed", "dead_letter", "issues_only"];

export default function JobsPage() {
  const { user } = useAuth();
  const queryClient = useQueryClient();
  const [statusFilter, setStatusFilter] = useState<string>("all");
  const [typeFilter, setTypeFilter] = useState<string>("all");
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(1);
  const [selectedJob, setSelectedJob] = useState<Job | null>(null);
  const [confirmClearOpen, setConfirmClearOpen] = useState(false);
  const [confirmDeleteJobOpen, setConfirmDeleteJobOpen] = useState(false);

  const { data: totalCount = 0 } = useQuery({
    queryKey: ["user-jobs-count", statusFilter, typeFilter],
    queryFn: async () => {
      let q = supabase
        .from("automation_jobs")
        .select("*", { count: "exact", head: true })
        .eq("user_id", user!.id);
      if (statusFilter !== "all" && statusFilter !== "issues_only") q = q.eq("status", statusFilter);
      if (typeFilter !== "all") q = q.eq("job_type", typeFilter);
      const { count } = await q;
      return count ?? 0;
    },
    enabled: !!user,
  });

  const { data: allJobs = [] } = useQuery({
    queryKey: ["user-jobs-all"],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("automation_jobs")
        .select("status, last_error")
        .eq("user_id", user!.id)
        .limit(500);
      if (error) throw error;
      return (data ?? []) as { status: string; last_error: string | null }[];
    },
    enabled: !!user,
  });

  const { data: jobs = [], isLoading } = useQuery({
    queryKey: ["user-jobs", statusFilter, typeFilter, page],
    queryFn: async () => {
      let q = supabase
        .from("automation_jobs")
        .select("*")
        .eq("user_id", user!.id)
        .order("created_at", { ascending: false })
        .range((page - 1) * PAGE_SIZE, page * PAGE_SIZE - 1);
      if (statusFilter !== "all" && statusFilter !== "issues_only") q = q.eq("status", statusFilter);
      if (typeFilter !== "all") q = q.eq("job_type", typeFilter);
      const { data, error } = await q;
      if (error) throw error;
      const rows = (data ?? []) as unknown as Job[];
      return statusFilter === "issues_only" ? rows.filter(hasUnresolvedJobIssue) : rows;
    },
    enabled: !!user,
  });

  const { data: jobLogs = [] } = useQuery({
    queryKey: ["job-logs", selectedJob?.id],
    queryFn: async () => {
      if (!selectedJob) return [];
      const { data, error } = await supabase
        .from("generation_logs")
        .select("*")
        .eq("automation_job_id", selectedJob.id)
        .order("created_at", { ascending: true });
      if (error) throw error;
      return (data ?? []) as unknown as GenerationLog[];
    },
    enabled: !!selectedJob,
  });

  const retryMutation = useMutation({
    mutationFn: async (jobId: string) => {
      const { error } = await supabase.rpc("retry_user_job", { p_job_id: jobId });
      if (error) throw error;
    },
    onSuccess: () => {
      toast.success("Job re-queued");
      queryClient.invalidateQueries({ queryKey: ["user-jobs"] });
      setSelectedJob(null);
    },
    onError: (err: any) => toast.error(`Failed to re-queue job: ${err.message}`),
  });

  const succeededCount = allJobs.filter((j) => j.status === "succeeded").length;

  const clearCompletedMutation = useMutation({
    mutationFn: async () => {
      const { error } = await supabase.rpc("clear_user_succeeded_jobs");
      if (error) throw error;
    },
    onSuccess: () => {
      toast.success("Completed jobs cleared");
      setConfirmClearOpen(false);
      queryClient.invalidateQueries({ queryKey: ["user-jobs"] });
      queryClient.invalidateQueries({ queryKey: ["user-jobs-all"] });
      queryClient.invalidateQueries({ queryKey: ["user-jobs-count"] });
    },
    onError: (err: any) => toast.error(`Failed to clear: ${err.message}`),
  });

  const deleteJobMutation = useMutation({
    mutationFn: async (jobId: string) => {
      const { error } = await supabase.rpc("delete_user_job", { p_job_id: jobId });
      if (error) throw error;
    },
    onSuccess: () => {
      toast.success("Job deleted");
      setConfirmDeleteJobOpen(false);
      setSelectedJob(null);
      queryClient.invalidateQueries({ queryKey: ["user-jobs"] });
      queryClient.invalidateQueries({ queryKey: ["user-jobs-all"] });
      queryClient.invalidateQueries({ queryKey: ["user-jobs-count"] });
    },
    onError: (err: any) => toast.error(`Failed to delete: ${err.message}`),
  });

  const filtered = jobs.filter((j) => {
    if (!search) return true;
    const s = search.toLowerCase();
    return (
      j.job_type.toLowerCase().includes(s) ||
      j.idempotency_key.toLowerCase().includes(s) ||
      (j.last_error && j.last_error.toLowerCase().includes(s))
    );
  });

  const formatJobType = (t: string) => t.replace(/_/g, " ").replace(/\b\w/g, (c) => c.toUpperCase());
  const levelColor = (l: string) =>
    l === "error" ? "text-destructive" : l === "warn" ? "text-warning" : "text-muted-foreground";

  if (isLoading) return <LoadingState message="Loading jobs..." />;

  return (
    <div className="space-y-6">
      <PageHeader title="Generation Queue" description="Track your AI generation tasks and their status">
        {succeededCount > 0 && (
          <Button
            variant="outline"
            size="sm"
            className="border-border gap-1.5"
            onClick={() => setConfirmClearOpen(true)}
          >
            <Trash2 className="h-3.5 w-3.5" /> Clear Completed ({succeededCount})
          </Button>
        )}
      </PageHeader>

      <div className="flex flex-col sm:flex-row gap-3">
        <div className="relative flex-1">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
          <Input
            placeholder="Search jobs..."
            value={search}
            onChange={(e) => { setSearch(e.target.value); setPage(1); }}
            className="pl-9 bg-card border-border"
          />
        </div>
        <Select value={statusFilter} onValueChange={(v) => { setStatusFilter(v); setPage(1); }}>
          <SelectTrigger className="w-full sm:w-40 bg-card border-border">
            <SelectValue placeholder="Status" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">All Status</SelectItem>
            {STATUS_FILTERS.map((s) => (
              <SelectItem key={s} value={s}>
                {s.replace(/_/g, " ").replace(/\b\w/g, (c) => c.toUpperCase())}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        <Select value={typeFilter} onValueChange={(v) => { setTypeFilter(v); setPage(1); }}>
          <SelectTrigger className="w-full sm:w-52 bg-card border-border">
            <SelectValue placeholder="Job Type" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">All Types</SelectItem>
            {JOB_TYPES.map((t) => (
              <SelectItem key={t} value={t}>{formatJobType(t)}</SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>

      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        {[
          { label: "Queued", status: "queued", icon: Clock },
          { label: "Running", status: "running", icon: RefreshCw },
          { label: "Failed", status: "failed", icon: AlertTriangle },
          { label: "Issues", status: "issues_only", icon: AlertTriangle },
        ].map(({ label, status, icon: Icon }) => {
          const count = status === "issues_only"
            ? allJobs.filter(hasUnresolvedJobIssue).length
            : allJobs.filter((j) => j.status === status).length;
          return (
            <Card key={status} className="bg-card border-border">
              <CardContent className="p-4 flex items-center gap-3">
                <Icon className={`h-5 w-5 ${status === "running" ? (count > 0 ? "text-info animate-spin" : "text-info") : status === "issues_only" || status.includes("fail") || status === "dead_letter" ? "text-destructive" : "text-muted-foreground"}`} />
                <div>
                  <p className="text-2xl font-bold text-foreground">{count}</p>
                  <p className="text-xs text-muted-foreground">{label}</p>
                </div>
              </CardContent>
            </Card>
          );
        })}
      </div>

      {filtered.length === 0 ? (
        <EmptyState icon={ListChecks} title="No jobs found" description="Jobs will appear here when you generate campaign assets." />
      ) : (
        <>
          <Card className="bg-card border-border overflow-hidden">
            <Table>
              <TableHeader>
                <TableRow className="border-border hover:bg-transparent">
                  <TableHead>Type</TableHead>
                  <TableHead>Status</TableHead>
                  <TableHead className="hidden sm:table-cell">Attempts</TableHead>
                  <TableHead className="hidden md:table-cell">Created</TableHead>
                  <TableHead className="hidden lg:table-cell">Error</TableHead>
                  <TableHead className="w-10" />
                </TableRow>
              </TableHeader>
              <TableBody>
                {filtered.map((job) => {
                  const visibleError = getVisibleJobError(job);
                  return (
                    <TableRow
                      key={job.id}
                      className="border-border cursor-pointer hover:bg-muted/50"
                      onClick={() => setSelectedJob(job)}
                    >
                      <TableCell className="font-mono text-xs">{formatJobType(job.job_type)}</TableCell>
                      <TableCell>
                        <StatusBadge status={hasUnresolvedJobIssue(job) ? "failed" : job.status} />
                      </TableCell>
                      <TableCell className="hidden sm:table-cell text-muted-foreground text-xs">
                        {job.attempts}/{job.max_attempts}
                      </TableCell>
                      <TableCell className="hidden md:table-cell text-muted-foreground text-xs">
                        {formatDistanceToNow(new Date(job.created_at), { addSuffix: true })}
                      </TableCell>
                      <TableCell className="hidden lg:table-cell text-xs max-w-[200px] truncate">
                        <span className={visibleError ? "text-destructive" : "text-muted-foreground"}>{visibleError ?? "—"}</span>
                      </TableCell>
                      <TableCell>
                        <ChevronRight className="h-4 w-4 text-muted-foreground" />
                      </TableCell>
                    </TableRow>
                  );
                })}
              </TableBody>
            </Table>
          </Card>
          <PaginationBar page={page} pageSize={PAGE_SIZE} total={totalCount} onPageChange={setPage} />
        </>
      )}

      <Sheet open={!!selectedJob} onOpenChange={(o) => !o && setSelectedJob(null)}>
        <SheetContent className="w-full sm:max-w-lg bg-background border-border overflow-hidden flex flex-col">
          <SheetHeader>
            <SheetTitle className="text-foreground">Job Detail</SheetTitle>
          </SheetHeader>
          {selectedJob && (
            <ScrollArea className="flex-1 -mx-6 px-6">
              <div className="space-y-6 pb-6">
                <div className="space-y-3">
                  <div className="flex items-center justify-between">
                    <span className="text-sm text-muted-foreground">Status</span>
                    <StatusBadge status={hasUnresolvedJobIssue(selectedJob) ? "failed" : selectedJob.status} />
                  </div>
                  <div className="flex items-center justify-between">
                    <span className="text-sm text-muted-foreground">Type</span>
                    <span className="text-sm font-mono text-foreground">{formatJobType(selectedJob.job_type)}</span>
                  </div>
                  <div className="flex items-center justify-between">
                    <span className="text-sm text-muted-foreground">Attempts</span>
                    <span className="text-sm text-foreground">{selectedJob.attempts}/{selectedJob.max_attempts}</span>
                  </div>
                  <div className="flex items-center justify-between">
                    <span className="text-sm text-muted-foreground">Created</span>
                    <span className="text-sm text-foreground">{format(new Date(selectedJob.created_at), "PPpp")}</span>
                  </div>
                  <div className="flex items-center justify-between">
                    <span className="text-sm text-muted-foreground">Run After</span>
                    <span className="text-sm text-foreground">{format(new Date(selectedJob.run_after), "PPpp")}</span>
                  </div>
                </div>

                {getVisibleJobError(selectedJob) && (
                  <Card className="bg-destructive/10 border-destructive/20">
                    <CardHeader className="pb-2 pt-4 px-4">
                      <CardTitle className="text-sm text-destructive">Current Error</CardTitle>
                    </CardHeader>
                    <CardContent className="px-4 pb-4">
                      <pre className="text-xs text-destructive whitespace-pre-wrap font-mono">{getVisibleJobError(selectedJob)}</pre>
                    </CardContent>
                  </Card>
                )}

                {(selectedJob.status === "failed" || selectedJob.status === "dead_letter") && (
                  <Button
                    variant="outline"
                    className="w-full"
                    onClick={() => retryMutation.mutate(selectedJob.id)}
                    disabled={retryMutation.isPending}
                  >
                    <RefreshCw className="h-4 w-4 mr-2" />
                    Re-queue Job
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
                          else { toast.success("Logs cleared"); queryClient.invalidateQueries({ queryKey: ["job-logs", selectedJob?.id] }); }
                        }}>
                        <Trash2 className="h-3 w-3" /> Clear
                      </Button>
                    )}
                  </div>
                  {jobLogs.length === 0 ? (
                    <p className="text-xs text-muted-foreground">No logs recorded.</p>
                  ) : (
                    <div className="space-y-0 border-l-2 border-border ml-2">
                      {jobLogs.map((log) => (
                        <div key={log.id} className="pl-4 pb-4 relative">
                          <div className="absolute -left-[5px] top-1.5 h-2 w-2 rounded-full bg-border" />
                          <div className="flex items-center gap-2 mb-0.5">
                            <span className={`text-xs font-mono font-semibold ${levelColor(log.level)}`}>
                              [{log.level.toUpperCase()}]
                            </span>
                            <span className="text-xs text-muted-foreground">
                              {format(new Date(log.created_at), "HH:mm:ss")}
                            </span>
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
                  <pre className="text-xs bg-muted/50 rounded-md p-3 overflow-x-auto font-mono text-muted-foreground">
                    {JSON.stringify(selectedJob.payload, null, 2)}
                  </pre>
                </div>

                {(selectedJob.status === "succeeded" || selectedJob.status === "failed" || selectedJob.status === "dead_letter") && (
                  <Button
                    variant="outline"
                    className="w-full border-destructive/40 text-destructive hover:bg-destructive/10 hover:text-destructive"
                    onClick={() => setConfirmDeleteJobOpen(true)}
                    disabled={deleteJobMutation.isPending}
                  >
                    <Trash2 className="h-4 w-4 mr-2" />
                    Delete Job
                  </Button>
                )}
              </div>
            </ScrollArea>
          )}
        </SheetContent>
      </Sheet>

      {/* Clear all completed confirm */}
      <AlertDialog open={confirmClearOpen} onOpenChange={setConfirmClearOpen}>
        <AlertDialogContent className="bg-background border-border">
          <AlertDialogHeader>
            <AlertDialogTitle className="text-foreground">Clear {succeededCount} completed job{succeededCount === 1 ? "" : "s"}?</AlertDialogTitle>
            <AlertDialogDescription className="text-muted-foreground">
              This removes all succeeded jobs from your view. Running and failed jobs are not affected.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel className="border-border">Cancel</AlertDialogCancel>
            <AlertDialogAction
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
              onClick={() => clearCompletedMutation.mutate()}
              disabled={clearCompletedMutation.isPending}
            >
              Clear Completed
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      {/* Single job delete confirm */}
      <AlertDialog open={confirmDeleteJobOpen} onOpenChange={setConfirmDeleteJobOpen}>
        <AlertDialogContent className="bg-background border-border">
          <AlertDialogHeader>
            <AlertDialogTitle className="text-foreground">Delete this job?</AlertDialogTitle>
            <AlertDialogDescription className="text-muted-foreground">
              This removes it from your history permanently.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel className="border-border">Cancel</AlertDialogCancel>
            <AlertDialogAction
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
              onClick={() => selectedJob && deleteJobMutation.mutate(selectedJob.id)}
              disabled={deleteJobMutation.isPending}
            >
              Delete Job
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
