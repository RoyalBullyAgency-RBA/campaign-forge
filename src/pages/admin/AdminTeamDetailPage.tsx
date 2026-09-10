import { useState, useMemo } from "react";
import { useParams, useNavigate } from "react-router-dom";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/contexts/AuthContext";
import { PageHeader } from "@/components/shared/PageHeader";
import { LoadingState } from "@/components/shared/LoadingState";
import { EmptyState } from "@/components/shared/EmptyState";
import { StatusBadge } from "@/components/shared/StatusBadge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent,
  AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { ProductForm } from "@/components/products/ProductForm";
import type { ProductFormData } from "@/lib/schemas/product";
import {
  ArrowLeft, Users, Megaphone, Package, ListChecks, Activity, Plus,
  LogIn, LogOut, Loader2, ChevronRight, Shield,
} from "lucide-react";
import { format, formatDistanceToNow } from "date-fns";
import { toast } from "sonner";
import { logActivity } from "@/lib/activity";
import { sanitizeIssueText } from "@/lib/jobIssues";

export default function AdminTeamDetailPage() {
  const { teamId } = useParams<{ teamId: string }>();
  const navigate = useNavigate();
  const qc = useQueryClient();
  const { user, refreshProfile } = useAuth();
  const [tab, setTab] = useState("overview");
  const [showCreateProduct, setShowCreateProduct] = useState(false);
  const [leaveOpen, setLeaveOpen] = useState(false);

  const { data: team, isLoading: teamLoading } = useQuery({
    queryKey: ["admin-team", teamId],
    enabled: !!teamId,
    queryFn: async () => {
      const { data, error } = await supabase.from("teams").select("*").eq("id", teamId!).single();
      if (error) throw error;
      return data;
    },
  });

  const { data: members = [] } = useQuery({
    queryKey: ["admin-team-members", teamId],
    enabled: !!teamId,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("team_members")
        .select("id, user_id, status, join_source, joined_at, invited_by")
        .eq("team_id", teamId!);
      if (error) throw error;
      return (data ?? []) as Array<{ id: string; user_id: string; status: string; join_source: string; joined_at: string; invited_by: string | null }>;
    },
  });

  const memberIds = useMemo(() => {
    if (!team) return [];
    const ids = new Set<string>([team.owner_id]);
    members.filter((m) => m.status === "active").forEach((m) => ids.add(m.user_id));
    return Array.from(ids);
  }, [team, members]);

  const { data: profiles = [] } = useQuery({
    queryKey: ["admin-team-profiles", memberIds.join(",")],
    enabled: memberIds.length > 0,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("profiles")
        .select("id, full_name, email, avatar_url, role, created_at")
        .in("id", memberIds);
      if (error) throw error;
      return data ?? [];
    },
  });
  const profileMap = useMemo(() => Object.fromEntries(profiles.map((p) => [p.id, p])), [profiles]);

  const ownerSetIds = useMemo(() => {
    if (!team) return [];
    return [team.owner_id, ...members.filter((m) => m.status === "active" && m.join_source !== "admin_support").map((m) => m.user_id)];
  }, [team, members]);

  const { data: campaigns = [] } = useQuery({
    queryKey: ["admin-team-campaigns", teamId, ownerSetIds.join(",")],
    enabled: ownerSetIds.length > 0,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("campaigns")
        .select("id, name, status, created_at, current_version_number, user_id")
        .in("user_id", ownerSetIds)
        .order("created_at", { ascending: false });
      if (error) throw error;
      return data ?? [];
    },
  });

  const { data: products = [], refetch: refetchProducts } = useQuery({
    queryKey: ["admin-team-products", teamId, team?.owner_id],
    enabled: !!team?.owner_id,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("products")
        .select("id, name, category, created_at")
        .eq("user_id", team!.owner_id)
        .order("created_at", { ascending: false });
      if (error) throw error;
      return data ?? [];
    },
  });

  const { data: jobs = [] } = useQuery({
    queryKey: ["admin-team-jobs", teamId, ownerSetIds.join(",")],
    enabled: ownerSetIds.length > 0,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("automation_jobs")
        .select("id, job_type, status, attempts, max_attempts, run_after, locked_at, last_error, created_at, user_id, campaign_id")
        .in("user_id", ownerSetIds)
        .order("created_at", { ascending: false })
        .limit(100);
      if (error) throw error;
      return data ?? [];
    },
  });

  const campaignIds = useMemo(() => campaigns.map((c: any) => c.id), [campaigns]);

  const { data: logs = [] } = useQuery({
    queryKey: ["admin-team-logs", teamId, campaignIds.join(",")],
    enabled: campaignIds.length > 0,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("generation_logs")
        .select("id, level, event_type, message, created_at, campaign_id, automation_job_id")
        .in("campaign_id", campaignIds)
        .order("created_at", { ascending: false })
        .limit(200);
      if (error) throw error;
      return data ?? [];
    },
  });

  const joined = !!members.find((m) => m.user_id === user?.id && m.status === "active");
  const owner = team ? profileMap[team.owner_id] : null;

  const joinMutation = useMutation({
    mutationFn: async () => {
      const { error } = await (supabase.rpc as any)("admin_join_team", { p_team_id: teamId });
      if (error) throw error;
      if (user) await logActivity({ actorUserId: user.id, entityType: "team", entityId: teamId!, action: "admin_joined_team" });
    },
    onSuccess: async () => {
      toast.success("Joined team");
      await refreshProfile();
      qc.invalidateQueries({ queryKey: ["admin-team-members", teamId] });
      qc.invalidateQueries({ queryKey: ["team"] });
    },
    onError: (e: any) => toast.error(e.message ?? "Failed to join"),
  });

  const leaveMutation = useMutation({
    mutationFn: async () => {
      const { error } = await (supabase.rpc as any)("admin_leave_team", { p_team_id: teamId });
      if (error) throw error;
      if (user) await logActivity({ actorUserId: user.id, entityType: "team", entityId: teamId!, action: "admin_left_team" });
    },
    onSuccess: async () => {
      toast.success("Left team");
      setLeaveOpen(false);
      await refreshProfile();
      qc.invalidateQueries({ queryKey: ["admin-team-members", teamId] });
      qc.invalidateQueries({ queryKey: ["team"] });
    },
    onError: (e: any) => toast.error(e.message ?? "Failed to leave"),
  });

  const createProductMutation = useMutation({
    mutationFn: async (data: ProductFormData) => {
      const payload = {
        name: data.name,
        category: data.category ?? "",
        description: data.description,
        key_features: data.key_features,
        benefits: data.benefits,
        pricing: data.pricing ?? "",
        usp: data.usp ?? "",
        offer_details: data.offer_details ?? "",
        brand_voice: data.brand_voice ?? "",
        call_to_action: data.call_to_action ?? "",
        notes: data.notes ?? "",
      };
      const { error } = await (supabase.rpc as any)("admin_create_team_product", {
        p_team_id: teamId, p_payload: payload,
      });
      if (error) throw error;
    },
    onSuccess: () => {
      toast.success("Product created for team");
      setShowCreateProduct(false);
      refetchProducts();
    },
    onError: (e: any) => toast.error(e.message ?? "Failed to create product"),
  });

  if (teamLoading) return <LoadingState message="Loading team..." />;
  if (!team) return <EmptyState icon={Users} title="Team not found" description="This team no longer exists." />;

  const activeMembers = members.filter((m) => m.status === "active" && m.join_source !== "admin_support");
  const activeJobs = jobs.filter((j: any) => j.status === "queued" || j.status === "running").length;
  const failedJobs = jobs.filter((j: any) => j.status === "failed" || j.status === "dead_letter").length;

  return (
    <div className="space-y-6">
      <Button variant="ghost" size="sm" onClick={() => navigate("/admin/teams")} className="gap-1.5 -ml-2">
        <ArrowLeft className="h-4 w-4" /> All teams
      </Button>

      <PageHeader title={team.name} description={`Team owned by ${owner?.full_name ?? owner?.email ?? team.owner_id.slice(0, 8)}`}>
        <Badge variant={joined ? "default" : "outline"} className="text-xs mr-2">
          {joined ? "Joined" : "Not joined"}
        </Badge>
        {joined ? (
          <Button variant="outline" size="sm" className="gap-1.5 border-border" onClick={() => setLeaveOpen(true)}>
            <LogOut className="h-3.5 w-3.5" /> Leave
          </Button>
        ) : (
          <Button variant="outline" size="sm" className="gap-1.5 border-border" onClick={() => joinMutation.mutate()} disabled={joinMutation.isPending}>
            {joinMutation.isPending ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <LogIn className="h-3.5 w-3.5" />} Join
          </Button>
        )}
      </PageHeader>

      <Tabs value={tab} onValueChange={setTab}>
        <TabsList>
          <TabsTrigger value="overview">Overview</TabsTrigger>
          <TabsTrigger value="members">Members</TabsTrigger>
          <TabsTrigger value="campaigns">Campaigns</TabsTrigger>
          <TabsTrigger value="products">Products</TabsTrigger>
          <TabsTrigger value="jobs">Jobs</TabsTrigger>
          <TabsTrigger value="logs">Logs</TabsTrigger>
        </TabsList>

        <TabsContent value="overview" className="mt-6 space-y-4">
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3">
            <StatCard icon={Users} label="Members" value={activeMembers.length + 1} />
            <StatCard icon={Megaphone} label="Campaigns" value={campaigns.length} />
            <StatCard icon={Package} label="Products" value={products.length} />
            <StatCard icon={ListChecks} label="Active jobs" value={activeJobs} />
            <StatCard icon={Activity} label="Failed jobs" value={failedJobs} />
          </div>
          <Card className="bg-card border-border">
            <CardHeader><CardTitle className="text-sm">Team info</CardTitle></CardHeader>
            <CardContent className="text-sm space-y-2">
              <Row label="Team name" value={team.name} />
              <Row label="Created" value={format(new Date(team.created_at), "PPP")} />
              <Row label="Owner" value={owner?.full_name ?? owner?.email ?? team.owner_id} />
              <Row label="Max members" value={String(team.max_members ?? "—")} />
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="members" className="mt-6">
          <Card className="bg-card border-border overflow-hidden">
            <Table>
              <TableHeader>
                <TableRow className="border-border hover:bg-transparent">
                  <TableHead>Member</TableHead>
                  <TableHead>Role</TableHead>
                  <TableHead>Source</TableHead>
                  <TableHead>Joined</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                <TableRow className="border-border">
                  <TableCell>
                    <p className="text-sm font-medium text-foreground">{owner?.full_name ?? "—"}</p>
                    <p className="text-xs text-muted-foreground">{owner?.email ?? team.owner_id.slice(0, 8)}</p>
                  </TableCell>
                  <TableCell><Badge className="text-xs"><Shield className="h-3 w-3 mr-1" /> Owner</Badge></TableCell>
                  <TableCell><span className="text-xs text-muted-foreground">—</span></TableCell>
                  <TableCell className="text-xs text-muted-foreground">{format(new Date(team.created_at), "MMM d, yyyy")}</TableCell>
                </TableRow>
                {members.filter((m) => m.status === "active").map((m) => {
                  const p = profileMap[m.user_id];
                  return (
                    <TableRow key={m.id} className="border-border">
                      <TableCell>
                        <p className="text-sm text-foreground">{p?.full_name ?? "—"}</p>
                        <p className="text-xs text-muted-foreground">{p?.email ?? m.user_id.slice(0, 8)}</p>
                      </TableCell>
                      <TableCell><Badge variant="outline" className="text-xs">{p?.role ?? "user"}</Badge></TableCell>
                      <TableCell>
                        <Badge variant="outline" className="text-xs">
                          {m.join_source === "admin_support" ? "Admin support" : "Invite"}
                        </Badge>
                      </TableCell>
                      <TableCell className="text-xs text-muted-foreground">{format(new Date(m.joined_at), "MMM d, yyyy")}</TableCell>
                    </TableRow>
                  );
                })}
              </TableBody>
            </Table>
          </Card>
        </TabsContent>

        <TabsContent value="campaigns" className="mt-6">
          {campaigns.length === 0 ? (
            <EmptyState icon={Megaphone} title="No campaigns" description="This team has not created any campaigns yet." />
          ) : (
            <Card className="bg-card border-border overflow-hidden">
              <Table>
                <TableHeader>
                  <TableRow className="border-border hover:bg-transparent">
                    <TableHead>Campaign</TableHead>
                    <TableHead>Status</TableHead>
                    <TableHead>Created by</TableHead>
                    <TableHead>Version</TableHead>
                    <TableHead>Created</TableHead>
                    <TableHead className="w-10" />
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {campaigns.map((c: any) => {
                    const creator = profileMap[c.user_id];
                    return (
                      <TableRow key={c.id} className="border-border hover:bg-muted/50 cursor-pointer" onClick={() => navigate(`/campaigns/${c.id}`)}>
                        <TableCell className="text-sm font-medium text-foreground">{c.name}</TableCell>
                        <TableCell><StatusBadge status={c.status} /></TableCell>
                        <TableCell className="text-xs text-muted-foreground">{creator?.full_name ?? creator?.email ?? c.user_id.slice(0, 8)}</TableCell>
                        <TableCell className="text-xs text-muted-foreground">v{c.current_version_number}</TableCell>
                        <TableCell className="text-xs text-muted-foreground">{format(new Date(c.created_at), "MMM d, yyyy")}</TableCell>
                        <TableCell><ChevronRight className="h-4 w-4 text-muted-foreground" /></TableCell>
                      </TableRow>
                    );
                  })}
                </TableBody>
              </Table>
            </Card>
          )}
        </TabsContent>

        <TabsContent value="products" className="mt-6 space-y-4">
          <div className="flex justify-end">
            <Button
              className="gradient-primary text-primary-foreground gap-2"
              onClick={() => setShowCreateProduct(true)}
              disabled={!joined}
              title={!joined ? "Join this team to create products" : undefined}
            >
              <Plus className="h-4 w-4" /> Create Product
            </Button>
          </div>
          {!joined && (
            <p className="text-xs text-muted-foreground">Join this team to add products for them.</p>
          )}
          {products.length === 0 ? (
            <EmptyState icon={Package} title="No products" description="This team has no products yet." />
          ) : (
            <Card className="bg-card border-border overflow-hidden">
              <Table>
                <TableHeader>
                  <TableRow className="border-border hover:bg-transparent">
                    <TableHead>Name</TableHead>
                    <TableHead>Category</TableHead>
                    <TableHead>Created</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {products.map((p: any) => (
                    <TableRow key={p.id} className="border-border">
                      <TableCell className="text-sm font-medium text-foreground">{p.name}</TableCell>
                      <TableCell className="text-xs text-muted-foreground">{p.category ?? "—"}</TableCell>
                      <TableCell className="text-xs text-muted-foreground">{format(new Date(p.created_at), "MMM d, yyyy")}</TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </Card>
          )}
        </TabsContent>

        <TabsContent value="jobs" className="mt-6">
          {jobs.length === 0 ? (
            <EmptyState icon={ListChecks} title="No jobs" description="No automation jobs for this team." />
          ) : (
            <Card className="bg-card border-border overflow-hidden">
              <Table>
                <TableHeader>
                  <TableRow className="border-border hover:bg-transparent">
                    <TableHead>Type</TableHead>
                    <TableHead>Status</TableHead>
                    <TableHead>Attempts</TableHead>
                    <TableHead>Run after</TableHead>
                    <TableHead>Locked</TableHead>
                    <TableHead>Last error</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {jobs.map((j: any) => (
                    <TableRow key={j.id} className="border-border">
                      <TableCell className="text-xs font-mono text-foreground">{j.job_type}</TableCell>
                      <TableCell><StatusBadge status={j.status} /></TableCell>
                      <TableCell className="text-xs text-muted-foreground">{j.attempts}/{j.max_attempts}</TableCell>
                      <TableCell className="text-xs text-muted-foreground">{formatDistanceToNow(new Date(j.run_after), { addSuffix: true })}</TableCell>
                      <TableCell className="text-xs text-muted-foreground">{j.locked_at ? formatDistanceToNow(new Date(j.locked_at), { addSuffix: true }) : "—"}</TableCell>
                      <TableCell className="text-xs text-destructive max-w-xs truncate">{j.last_error ? sanitizeIssueText(j.last_error) : "—"}</TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </Card>
          )}
        </TabsContent>

        <TabsContent value="logs" className="mt-6">
          {logs.length === 0 ? (
            <EmptyState icon={Activity} title="No logs" description="No generation logs for this team yet." />
          ) : (
            <Card className="bg-card border-border overflow-hidden">
              <Table>
                <TableHeader>
                  <TableRow className="border-border hover:bg-transparent">
                    <TableHead>Time</TableHead>
                    <TableHead>Level</TableHead>
                    <TableHead>Event</TableHead>
                    <TableHead>Message</TableHead>
                    <TableHead>Campaign</TableHead>
                    <TableHead>Job</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {logs.map((l: any) => (
                    <TableRow key={l.id} className="border-border">
                      <TableCell className="text-xs text-muted-foreground whitespace-nowrap">{format(new Date(l.created_at), "MMM d HH:mm:ss")}</TableCell>
                      <TableCell>
                        <Badge variant={l.level === "error" ? "destructive" : "outline"} className="text-[10px] uppercase">{l.level}</Badge>
                      </TableCell>
                      <TableCell className="text-xs font-mono text-foreground">{l.event_type}</TableCell>
                      <TableCell className="text-xs text-muted-foreground max-w-md truncate">{l.message}</TableCell>
                      <TableCell className="text-[10px] font-mono text-muted-foreground">{l.campaign_id ? l.campaign_id.slice(0, 8) : "—"}</TableCell>
                      <TableCell className="text-[10px] font-mono text-muted-foreground">{l.automation_job_id ? l.automation_job_id.slice(0, 8) : "—"}</TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </Card>
          )}
        </TabsContent>
      </Tabs>

      <Dialog open={showCreateProduct} onOpenChange={setShowCreateProduct}>
        <DialogContent className="max-w-2xl max-h-[90vh] overflow-y-auto">
          <DialogHeader><DialogTitle>Create product for {team.name}</DialogTitle></DialogHeader>
          <ProductForm
            onSubmit={async (data) => { await createProductMutation.mutateAsync(data); }}
            onCancel={() => setShowCreateProduct(false)}
            isSubmitting={createProductMutation.isPending}
            submitLabel="Create Product"
          />
        </DialogContent>
      </Dialog>

      <AlertDialog open={leaveOpen} onOpenChange={setLeaveOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Leave this team?</AlertDialogTitle>
            <AlertDialogDescription>You'll lose admin support access. The team is not affected.</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction onClick={() => leaveMutation.mutate()} disabled={leaveMutation.isPending}>
              {leaveMutation.isPending ? "Leaving..." : "Leave"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}

function StatCard({ icon: Icon, label, value }: { icon: any; label: string; value: number | string }) {
  return (
    <Card className="bg-card border-border">
      <CardContent className="p-4 flex items-center gap-3">
        <Icon className="h-5 w-5 text-primary" />
        <div>
          <p className="text-2xl font-bold text-foreground">{value}</p>
          <p className="text-xs text-muted-foreground">{label}</p>
        </div>
      </CardContent>
    </Card>
  );
}

function Row({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex justify-between border-b border-border/50 pb-1.5">
      <span className="text-muted-foreground">{label}</span>
      <span className="text-foreground">{value}</span>
    </div>
  );
}
