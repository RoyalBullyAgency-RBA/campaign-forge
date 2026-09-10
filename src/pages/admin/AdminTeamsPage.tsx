import { useState, useMemo } from "react";
import { useNavigate } from "react-router-dom";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/contexts/AuthContext";
import { PageHeader } from "@/components/shared/PageHeader";
import { LoadingState } from "@/components/shared/LoadingState";
import { EmptyState } from "@/components/shared/EmptyState";
import { ErrorState } from "@/components/shared/ErrorState";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent,
  AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Users, Search, ChevronRight, Loader2, LogIn, LogOut } from "lucide-react";
import { format } from "date-fns";
import { toast } from "sonner";
import { logActivity } from "@/lib/activity";



type SortOption = "newest" | "oldest" | "name";

type TeamRow = {
  id: string;
  name: string;
  owner_id: string;
  created_at: string;
};

export default function AdminTeamsPage() {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const { user, refreshProfile } = useAuth();
  const [search, setSearch] = useState("");
  const [sort, setSort] = useState<SortOption>("newest");
  const [leavingTeamId, setLeavingTeamId] = useState<string | null>(null);

  const { data: teams = [], isLoading, isError, refetch } = useQuery({
    queryKey: ["admin-teams"],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("teams")
        .select("id, name, owner_id, created_at")
        .order("created_at", { ascending: false });
      if (error) throw error;
      return (data ?? []) as TeamRow[];
    },
  });

  const ownerIds = useMemo(() => Array.from(new Set(teams.map((t) => t.owner_id))), [teams]);

  const { data: owners = [] } = useQuery({
    queryKey: ["admin-teams-owners", ownerIds.join(",")],
    enabled: ownerIds.length > 0,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("profiles")
        .select("id, full_name, email")
        .in("id", ownerIds);
      if (error) throw error;
      return data ?? [];
    },
  });
  const ownerMap = useMemo(
    () => Object.fromEntries(owners.map((o) => [o.id, o])),
    [owners],
  );

  const { data: members = [] } = useQuery({
    queryKey: ["admin-teams-members"],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("team_members")
        .select("team_id, user_id, status, join_source");
      if (error) throw error;
      return (data ?? []) as Array<{ team_id: string; user_id: string; status: string; join_source: string }>;
    },
  });

  const { data: campaignCounts = {} } = useQuery({
    queryKey: ["admin-teams-campaign-counts"],
    queryFn: async () => {
      const { data, error } = await supabase.from("campaigns").select("user_id");
      if (error) throw error;
      const counts: Record<string, number> = {};
      (data ?? []).forEach((r) => { counts[r.user_id] = (counts[r.user_id] ?? 0) + 1; });
      return counts;
    },
  });

  const { data: productCounts = {} } = useQuery({
    queryKey: ["admin-teams-product-counts"],
    queryFn: async () => {
      const { data, error } = await supabase.from("products").select("user_id");
      if (error) throw error;
      const counts: Record<string, number> = {};
      (data ?? []).forEach((r) => { counts[r.user_id] = (counts[r.user_id] ?? 0) + 1; });
      return counts;
    },
  });

  const joinMutation = useMutation({
    mutationFn: async (teamId: string) => {
      const { error } = await (supabase.rpc as any)("admin_join_team", { p_team_id: teamId });
      if (error) throw error;
      if (user) {
        await logActivity({
          actorUserId: user.id, entityType: "team", entityId: teamId, action: "admin_joined_team",
        });
      }
    },
    onSuccess: async () => {
      toast.success("Joined team");
      await refreshProfile();
      queryClient.invalidateQueries({ queryKey: ["admin-teams"] });
      queryClient.invalidateQueries({ queryKey: ["admin-teams-members"] });
      queryClient.invalidateQueries({ queryKey: ["team"] });
    },
    onError: (err: any) => toast.error(err.message ?? "Failed to join team"),
  });

  const leaveMutation = useMutation({
    mutationFn: async (teamId: string) => {
      const { error } = await (supabase.rpc as any)("admin_leave_team", { p_team_id: teamId });
      if (error) throw error;
      if (user) {
        await logActivity({
          actorUserId: user.id, entityType: "team", entityId: teamId, action: "admin_left_team",
        });
      }
    },
    onSuccess: async () => {
      toast.success("Left team");
      setLeavingTeamId(null);
      await refreshProfile();
      queryClient.invalidateQueries({ queryKey: ["admin-teams"] });
      queryClient.invalidateQueries({ queryKey: ["admin-teams-members"] });
      queryClient.invalidateQueries({ queryKey: ["team"] });
    },
    onError: (err: any) => toast.error(err.message ?? "Failed to leave team"),
  });

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    const list = teams.filter((t) => {
      if (!q) return true;
      const owner = ownerMap[t.owner_id];
      return (
        t.name.toLowerCase().includes(q) ||
        owner?.email?.toLowerCase().includes(q) ||
        owner?.full_name?.toLowerCase().includes(q)
      );
    });
    return [...list].sort((a, b) => {
      if (sort === "name") return a.name.localeCompare(b.name);
      if (sort === "oldest") return new Date(a.created_at).getTime() - new Date(b.created_at).getTime();
      return new Date(b.created_at).getTime() - new Date(a.created_at).getTime();
    });
  }, [teams, ownerMap, search, sort]);

  if (isLoading) return <LoadingState message="Loading teams..." />;
  if (isError) return <ErrorState onRetry={refetch} />;

  const isJoined = (teamId: string) =>
    members.some((m) => m.team_id === teamId && m.user_id === user?.id && m.status === "active");

  const memberCount = (teamId: string) =>
    members.filter((m) => m.team_id === teamId && m.status === "active" && m.join_source !== "admin_support").length;

  return (
    <div className="space-y-6">
      <PageHeader title="Teams" description="All teams across the platform" />

      <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
        <Card className="bg-card border-border">
          <CardContent className="p-4 flex items-center gap-3">
            <Users className="h-5 w-5 text-primary" />
            <div>
              <p className="text-2xl font-bold text-foreground">{teams.length}</p>
              <p className="text-xs text-muted-foreground">Total Teams</p>
            </div>
          </CardContent>
        </Card>
      </div>

      <div className="flex flex-col sm:flex-row gap-3">
        <div className="relative flex-1">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
          <Input
            placeholder="Search by team, owner name or email..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="pl-9 bg-card border-border"
          />
        </div>
        <Select value={sort} onValueChange={(v) => setSort(v as SortOption)}>
          <SelectTrigger className="w-full sm:w-44 bg-card border-border"><SelectValue /></SelectTrigger>
          <SelectContent>
            <SelectItem value="newest">Newest first</SelectItem>
            <SelectItem value="oldest">Oldest first</SelectItem>
            <SelectItem value="name">Name (A–Z)</SelectItem>
          </SelectContent>
        </Select>
      </div>

      {filtered.length === 0 ? (
        <EmptyState icon={Users} title="No teams found" description="No teams match the current filters." />
      ) : (
        <Card className="bg-card border-border overflow-hidden">
          <Table>
            <TableHeader>
              <TableRow className="border-border hover:bg-transparent">
                <TableHead>Team</TableHead>
                <TableHead>Owner</TableHead>
                <TableHead className="hidden md:table-cell">Members</TableHead>
                <TableHead className="hidden md:table-cell">Campaigns</TableHead>
                <TableHead className="hidden lg:table-cell">Products</TableHead>
                <TableHead className="hidden lg:table-cell">Created</TableHead>
                <TableHead>Status</TableHead>
                <TableHead className="w-48">Actions</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {filtered.map((t) => {
                const owner = ownerMap[t.owner_id];
                const joined = isJoined(t.id);
                return (
                  <TableRow key={t.id} className="border-border hover:bg-muted/50 cursor-pointer" onClick={() => navigate(`/admin/teams/${t.id}`)}>
                    <TableCell>
                      <p className="text-sm font-medium text-foreground">{t.name}</p>
                      <p className="text-[10px] text-muted-foreground font-mono">{t.id.slice(0, 8)}</p>
                    </TableCell>
                    <TableCell>
                      <p className="text-sm text-foreground">{owner?.full_name || "—"}</p>
                      <p className="text-xs text-muted-foreground">{owner?.email || t.owner_id.slice(0, 8)}</p>
                    </TableCell>
                    <TableCell className="hidden md:table-cell text-sm text-muted-foreground">{memberCount(t.id)}</TableCell>
                    <TableCell className="hidden md:table-cell text-sm text-muted-foreground">{campaignCounts[t.owner_id] ?? 0}</TableCell>
                    <TableCell className="hidden lg:table-cell text-sm text-muted-foreground">{productCounts[t.owner_id] ?? 0}</TableCell>
                    <TableCell className="hidden lg:table-cell text-xs text-muted-foreground">
                      {format(new Date(t.created_at), "MMM d, yyyy")}
                    </TableCell>
                    <TableCell>
                      <Badge variant={joined ? "default" : "outline"} className="text-xs">
                        {joined ? "Joined" : "Not joined"}
                      </Badge>
                    </TableCell>
                    <TableCell onClick={(e) => e.stopPropagation()}>
                      <div className="flex items-center gap-2">
                        {joined ? (
                          <Button
                            variant="outline"
                            size="sm"
                            className="text-xs gap-1.5 border-border"
                            onClick={() => setLeavingTeamId(t.id)}
                            disabled={leaveMutation.isPending}
                          >
                            <LogOut className="h-3.5 w-3.5" /> Leave
                          </Button>
                        ) : (
                          <Button
                            variant="outline"
                            size="sm"
                            className="text-xs gap-1.5 border-border"
                            onClick={() => joinMutation.mutate(t.id)}
                            disabled={joinMutation.isPending}
                          >
                            {joinMutation.isPending && joinMutation.variables === t.id
                              ? <Loader2 className="h-3.5 w-3.5 animate-spin" />
                              : <LogIn className="h-3.5 w-3.5" />}
                            Join
                          </Button>
                        )}
                        <Button variant="ghost" size="icon" onClick={() => navigate(`/admin/teams/${t.id}`)}>
                          <ChevronRight className="h-4 w-4 text-muted-foreground" />
                        </Button>
                      </div>
                    </TableCell>
                  </TableRow>
                );
              })}
            </TableBody>
          </Table>
        </Card>
      )}

      <AlertDialog open={!!leavingTeamId} onOpenChange={(open) => !open && setLeavingTeamId(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Leave this team?</AlertDialogTitle>
            <AlertDialogDescription>
              You'll lose admin support access to this team's workspace. The team and its members are not affected.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction
              onClick={() => leavingTeamId && leaveMutation.mutate(leavingTeamId)}
              disabled={leaveMutation.isPending}
            >
              {leaveMutation.isPending ? "Leaving..." : "Leave team"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
