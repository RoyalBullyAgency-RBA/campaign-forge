import { useParams, useNavigate } from "react-router-dom";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/contexts/AuthContext";
import { PageHeader } from "@/components/shared/PageHeader";
import { LoadingState } from "@/components/shared/LoadingState";
import { StatusBadge } from "@/components/shared/StatusBadge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { ScrollArea } from "@/components/ui/scroll-area";
import {
  ArrowLeft, Shield, User, Megaphone, Package, UserCircle, ListChecks,
  Activity, ChevronRight
} from "lucide-react";
import { format, formatDistanceToNow } from "date-fns";
import { toast } from "sonner";
import { logActivity } from "@/lib/activity";
import { sanitizeIssueText } from "@/lib/jobIssues";

export default function AdminUserDetailPage() {
  const { userId } = useParams<{ userId: string }>();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const { user: currentUser } = useAuth();

  const { data: profile, isLoading } = useQuery({
    queryKey: ["admin-user-profile", userId],
    queryFn: async () => {
      const { data, error } = await supabase.from("profiles").select("*").eq("id", userId!).single();
      if (error) throw error;
      return data;
    },
    enabled: !!userId,
  });

  const { data: avatars = [] } = useQuery({
    queryKey: ["admin-user-avatars", userId],
    queryFn: async () => {
      const { data } = await supabase.from("avatars").select("id, name, created_at").eq("user_id", userId!).order("created_at", { ascending: false });
      return data ?? [];
    },
    enabled: !!userId,
  });

  const { data: products = [] } = useQuery({
    queryKey: ["admin-user-products", userId],
    queryFn: async () => {
      const { data } = await supabase.from("products").select("id, name, category, created_at").eq("user_id", userId!).order("created_at", { ascending: false });
      return data ?? [];
    },
    enabled: !!userId,
  });

  const { data: campaigns = [] } = useQuery({
    queryKey: ["admin-user-campaigns", userId],
    queryFn: async () => {
      const { data } = await supabase.from("campaigns").select("id, name, status, created_at, latest_zip_status").eq("user_id", userId!).order("created_at", { ascending: false });
      return data ?? [];
    },
    enabled: !!userId,
  });

  const { data: jobs = [] } = useQuery({
    queryKey: ["admin-user-jobs", userId],
    queryFn: async () => {
      const { data } = await supabase.from("automation_jobs").select("id, job_type, status, attempts, max_attempts, created_at, last_error").eq("user_id", userId!).order("created_at", { ascending: false }).limit(50);
      return data ?? [];
    },
    enabled: !!userId,
  });

  const { data: activity = [] } = useQuery({
    queryKey: ["admin-user-activity", userId],
    queryFn: async () => {
      const { data } = await supabase.from("activity_logs").select("id, action, entity_type, created_at, metadata").eq("actor_user_id", userId!).order("created_at", { ascending: false }).limit(50);
      return data ?? [];
    },
    enabled: !!userId,
  });

  const toggleRoleMutation = useMutation({
    mutationFn: async (newRole: string) => {
      const { error } = await supabase.from("profiles").update({ role: newRole }).eq("id", userId!);
      if (error) throw error;
      if (currentUser) {
        await logActivity({
          actorUserId: currentUser.id,
          entityType: "user",
          entityId: userId!,
          action: newRole === "admin" ? "promote_to_admin" : "demote_to_user",
          subjectUserId: userId!,
        });
      }
    },
    onSuccess: () => {
      toast.success("Role updated");
      queryClient.invalidateQueries({ queryKey: ["admin-user-profile", userId] });
    },
  });

  if (isLoading || !profile) return <LoadingState message="Loading user..." />;

  return (
    <div className="space-y-6">
      <Button variant="ghost" size="sm" onClick={() => navigate("/admin/users")}>
        <ArrowLeft className="h-4 w-4 mr-1" /> Back to Users
      </Button>

      {/* Profile Header */}
      <Card className="bg-card border-border">
        <CardContent className="p-6">
          <div className="flex flex-col sm:flex-row sm:items-center gap-4">
            <div className="h-16 w-16 rounded-full bg-muted flex items-center justify-center shrink-0">
              {profile.avatar_url ? (
                <img src={profile.avatar_url} alt="" className="h-16 w-16 rounded-full object-cover" />
              ) : (
                <User className="h-8 w-8 text-muted-foreground" />
              )}
            </div>
            <div className="flex-1">
              <div className="flex items-center gap-2 mb-1">
                <h2 className="text-xl font-bold text-foreground">{profile.full_name || "No name"}</h2>
                <Badge variant={profile.role === "admin" ? "default" : "outline"} className="text-xs">
                  {profile.role === "admin" && <Shield className="h-3 w-3 mr-1" />}
                  {profile.role}
                </Badge>
              </div>
              <p className="text-sm text-muted-foreground">{profile.email}</p>
              <p className="text-xs text-muted-foreground mt-1">Joined {format(new Date(profile.created_at), "MMMM d, yyyy")}</p>
            </div>
            {userId !== currentUser?.id && (
              <Button
                variant="outline"
                size="sm"
                onClick={() => toggleRoleMutation.mutate(profile.role === "admin" ? "user" : "admin")}
                disabled={toggleRoleMutation.isPending}
              >
                {profile.role === "admin" ? "Demote to User" : "Promote to Admin"}
              </Button>
            )}
          </div>

          {/* Quick stats */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 mt-6">
            {[
              { label: "Avatars", count: avatars.length, icon: UserCircle },
              { label: "Products", count: products.length, icon: Package },
              { label: "Campaigns", count: campaigns.length, icon: Megaphone },
              { label: "Jobs", count: jobs.length, icon: ListChecks },
            ].map(({ label, count, icon: Icon }) => (
              <div key={label} className="bg-muted/30 rounded-lg p-3 text-center">
                <Icon className="h-4 w-4 text-muted-foreground mx-auto mb-1" />
                <p className="text-lg font-bold text-foreground">{count}</p>
                <p className="text-xs text-muted-foreground">{label}</p>
              </div>
            ))}
          </div>
        </CardContent>
      </Card>

      {/* Tabs */}
      <Tabs defaultValue="campaigns">
        <TabsList className="bg-muted/50">
          <TabsTrigger value="campaigns">Campaigns</TabsTrigger>
          <TabsTrigger value="assets">Avatars & Products</TabsTrigger>
          <TabsTrigger value="jobs">Jobs</TabsTrigger>
          <TabsTrigger value="activity">Activity</TabsTrigger>
        </TabsList>

        <TabsContent value="campaigns" className="mt-4">
          {campaigns.length === 0 ? (
            <p className="text-sm text-muted-foreground">No campaigns.</p>
          ) : (
            <Card className="bg-card border-border overflow-hidden">
              <Table>
                <TableHeader>
                  <TableRow className="border-border hover:bg-transparent">
                    <TableHead>Name</TableHead>
                    <TableHead>Status</TableHead>
                    <TableHead className="hidden sm:table-cell">Export</TableHead>
                    <TableHead className="hidden md:table-cell">Created</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {campaigns.map((c) => (
                    <TableRow key={c.id} className="border-border">
                      <TableCell className="font-medium text-foreground">{c.name}</TableCell>
                      <TableCell><StatusBadge status={c.status} /></TableCell>
                      <TableCell className="hidden sm:table-cell"><StatusBadge status={c.latest_zip_status} /></TableCell>
                      <TableCell className="hidden md:table-cell text-xs text-muted-foreground">{format(new Date(c.created_at), "MMM d, yyyy")}</TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </Card>
          )}
        </TabsContent>

        <TabsContent value="assets" className="mt-4">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <Card className="bg-card border-border">
              <CardHeader className="pb-3">
                <CardTitle className="text-sm flex items-center gap-2"><UserCircle className="h-4 w-4" /> Avatars ({avatars.length})</CardTitle>
              </CardHeader>
              <CardContent>
                <div className="space-y-2">
                  {avatars.map((a) => (
                    <div key={a.id} className="flex justify-between text-sm">
                      <span className="text-foreground">{a.name}</span>
                      <span className="text-xs text-muted-foreground">{format(new Date(a.created_at), "MMM d")}</span>
                    </div>
                  ))}
                  {avatars.length === 0 && <p className="text-xs text-muted-foreground">None</p>}
                </div>
              </CardContent>
            </Card>
            <Card className="bg-card border-border">
              <CardHeader className="pb-3">
                <CardTitle className="text-sm flex items-center gap-2"><Package className="h-4 w-4" /> Products ({products.length})</CardTitle>
              </CardHeader>
              <CardContent>
                <div className="space-y-2">
                  {products.map((p) => (
                    <div key={p.id} className="flex justify-between text-sm">
                      <span className="text-foreground">{p.name}</span>
                      <span className="text-xs text-muted-foreground">{p.category ?? "—"}</span>
                    </div>
                  ))}
                  {products.length === 0 && <p className="text-xs text-muted-foreground">None</p>}
                </div>
              </CardContent>
            </Card>
          </div>
        </TabsContent>

        <TabsContent value="jobs" className="mt-4">
          {jobs.length === 0 ? (
            <p className="text-sm text-muted-foreground">No jobs.</p>
          ) : (
            <Card className="bg-card border-border overflow-hidden">
              <Table>
                <TableHeader>
                  <TableRow className="border-border hover:bg-transparent">
                    <TableHead>Type</TableHead>
                    <TableHead>Status</TableHead>
                    <TableHead className="hidden sm:table-cell">Attempts</TableHead>
                    <TableHead className="hidden md:table-cell">Created</TableHead>
                    <TableHead className="hidden lg:table-cell">Error</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {jobs.map((j) => {
                    const visibleError = sanitizeIssueText(j.last_error);
                    return (
                      <TableRow key={j.id} className="border-border">
                        <TableCell className="font-mono text-xs">{j.job_type.replace(/_/g, " ")}</TableCell>
                        <TableCell><StatusBadge status={j.status} /></TableCell>
                        <TableCell className="hidden sm:table-cell text-xs text-muted-foreground">{j.attempts}/{j.max_attempts}</TableCell>
                        <TableCell className="hidden md:table-cell text-xs text-muted-foreground">{formatDistanceToNow(new Date(j.created_at), { addSuffix: true })}</TableCell>
                        <TableCell className="hidden lg:table-cell text-xs truncate max-w-[200px]">
                          <span className={visibleError ? "text-destructive" : "text-muted-foreground"}>{visibleError ?? "—"}</span>
                        </TableCell>
                      </TableRow>
                    );
                  })}
                </TableBody>
              </Table>
            </Card>
          )}
        </TabsContent>

        <TabsContent value="activity" className="mt-4">
          <ScrollArea className="max-h-[400px]">
            {activity.length === 0 ? (
              <p className="text-sm text-muted-foreground">No activity.</p>
            ) : (
              <div className="space-y-0 border-l-2 border-border ml-3">
                {activity.map((a) => (
                  <div key={a.id} className="pl-5 pb-4 relative">
                    <div className="absolute -left-[5px] top-1.5 h-2 w-2 rounded-full bg-border" />
                    <div className="flex items-center gap-2">
                      <span className="text-sm text-foreground">{a.action.replace(/_/g, " ")}</span>
                      <Badge variant="outline" className="text-[10px]">{a.entity_type}</Badge>
                      <span className="text-xs text-muted-foreground">{formatDistanceToNow(new Date(a.created_at), { addSuffix: true })}</span>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </ScrollArea>
        </TabsContent>
      </Tabs>
    </div>
  );
}
